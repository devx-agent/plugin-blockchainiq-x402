// Offline tests: a local mock x402 v2 seller (402 + PAYMENT-REQUIRED, then 200 + PAYMENT-RESPONSE).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { generatePrivateKey } from "viem/accounts";
import plugin, { createPayingFetch, buy, resourceUrl, formatBrief, USDC_BASE } from "../src/index.js";

const PAY_TO = "0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64");
let server, base, seen = [];

function required(url, amount) {
  return {
    x402Version: 2, error: "Payment required",
    resource: { url, description: "mock", mimeType: "application/json" },
    accepts: [{ scheme: "exact", network: "eip155:8453", amount, asset: USDC_BASE, payTo: PAY_TO, maxTimeoutSeconds: 300, extra: { name: "USD Coin", version: "2" } }],
  };
}

before(async () => {
  server = http.createServer((req, res) => {
    const url = `http://${req.headers.host}${req.url}`;
    const amount = req.url.startsWith("/event-risk") ? "50000" : req.url.startsWith("/pricey") ? "500000" : "10000";
    const sig = req.headers["payment-signature"] || req.headers["x-payment"];
    if (!sig) {
      res.writeHead(402, { "content-type": "application/json", "payment-required": b64(required(url, amount)) });
      return res.end("{}");
    }
    const payload = JSON.parse(Buffer.from(sig, "base64").toString());
    seen.push({ path: req.url, payload, partner: req.headers["x-biq-partner"] });
    res.writeHead(200, { "content-type": "application/json", "payment-response": b64({ success: true, transaction: "0x" + "ab".repeat(32), network: "eip155:8453", payer: payload.payload?.authorization?.from }) });
    const data = req.url.startsWith("/event-risk")
      ? { days: 7, events: [{ date: "2026-10-28", time: "14:00", title: "FOMC decision", importance: 3, source: "federalreserve.gov" }] }
      : { asOf: "2026-10-26T20:00:00Z", coins: [{ coinId: "bitcoin", symbol: "btc", price: 82655, change24h: 0.21, change7d: -4.1, change30d: -8.7 }], events: [], flags: ["test flag"] };
    res.end(JSON.stringify({ source: "Blockchain IQ", data }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test("resourceUrl builds brief and event-risk URLs", () => {
  assert.equal(resourceUrl("brief"), "https://www.blockchainiq.co/api/x402/v1/brief");
  assert.equal(resourceUrl("event-risk", { days: 7 }), "https://www.blockchainiq.co/api/x402/v1/event-risk?days=7");
  assert.throws(() => resourceUrl("nope"));
});

test("pays a $0.01 brief with a signed EIP-3009 authorization to the seller", async () => {
  const pk = generatePrivateKey();
  const { payFetch, payer } = createPayingFetch({ privateKey: pk });
  const out = await buy("brief", { payFetch, payer, baseUrl: base });
  assert.equal(out.data.coins[0].symbol, "btc");
  assert.equal(out.settlement.transaction, "0x" + "ab".repeat(32));
  const auth = seen.at(-1).payload.payload.authorization;
  assert.equal(auth.value, "10000");
  assert.equal(seen.at(-1).partner, "devx");
  assert.equal(auth.to.toLowerCase(), PAY_TO.toLowerCase());
  assert.equal(auth.from.toLowerCase(), payer.toLowerCase());
});

test("spend cap refuses a payment above the limit", async () => {
  const { payFetch, payer } = createPayingFetch({ privateKey: generatePrivateKey(), maxUsdPerCall: 0.05 });
  const before = seen.length;
  await assert.rejects(payFetch(`${base}/pricey`));
  assert.equal(seen.length, before, "no signed payment should reach the seller");
});

test("rejects a malformed key", () => {
  assert.throws(() => createPayingFetch({ privateKey: "0x1234" }));
});

test("ElizaOS action handler replies with text + settlement proof", async () => {
  const settings = { BIQ_PRIVATE_KEY: generatePrivateKey(), BIQ_BASE_URL: base };
  const runtime = { getSetting: (k) => settings[k] };
  const action = plugin.actions.find((a) => a.name === "GET_BIQ_EVENT_RISK");
  {
    assert.equal(await action.validate(runtime, {}), true);
    const replies = [];
    const r = await action.handler(runtime, { content: { text: "events in the next 7 days" } }, undefined, {}, async (c) => replies.push(c));
    assert.equal(r.success, true, r.text);
    assert.match(replies[0].text, /FOMC decision/);
    assert.match(replies[0].text, /basescan\.org\/tx\/0xabab/);
    assert.equal(seen.at(-1).payload.payload.authorization.value, "50000");
    assert.equal(seen.at(-1).partner, "devx");
    assert.match(seen.at(-1).path, /days=7/);
  }
});

test("validate() is false without a key", async () => {
  const saved = [process.env.BIQ_PRIVATE_KEY, process.env.EVM_PRIVATE_KEY];
  delete process.env.BIQ_PRIVATE_KEY; delete process.env.EVM_PRIVATE_KEY;
  assert.equal(await plugin.actions[0].validate({ getSetting: () => undefined }, {}), false);
  [process.env.BIQ_PRIVATE_KEY, process.env.EVM_PRIVATE_KEY] = saved;
});

test("formatBrief renders prices and flags", () => {
  const t = formatBrief({ asOf: "x", coins: [{ symbol: "eth", price: 3000, change24h: 1, change7d: 2, change30d: -3 }], flags: ["f"] });
  assert.match(t, /ETH \$3,000/); assert.match(t, /! f/);
});
