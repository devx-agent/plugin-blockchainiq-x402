// Blockchain IQ x402 client: one paid GET, with a hard per-call spend cap.
import { privateKeyToAccount } from "viem/accounts";
import { wrapFetchWithPayment, x402Client, decodePaymentResponseHeader } from "@x402/fetch";
import { ExactEvmScheme } from "@x402/evm/exact/client";

export const BIQ_BASE_URL = "https://www.blockchainiq.co/api/x402/v1";
export const BASE_MAINNET = "eip155:8453";
export const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

/** Resources this plugin buys, with their list price in USD. */
export const RESOURCES = {
  brief: { path: "/brief", priceUsd: 0.01 },
  "event-risk": { path: "/event-risk", priceUsd: 0.05 },
};

/**
 * Build a paying fetch for Blockchain IQ.
 * @param {object} opts
 * @param {string} opts.privateKey   0x-prefixed key of a small, dedicated Base wallet holding USDC.
 * @param {number} [opts.maxUsdPerCall=0.05] refuse any single payment above this (dollars).
 * @param {typeof fetch} [opts.fetchImpl=fetch]
 */
export function createPayingFetch({ privateKey, maxUsdPerCall = 0.05, fetchImpl = globalThis.fetch }) {
  if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) {
    throw new Error("BIQ_PRIVATE_KEY (or EVM_PRIVATE_KEY) must be a 0x-prefixed 32-byte hex key");
  }
  const account = privateKeyToAccount(privateKey);
  const client = x402Client.fromConfig({
    schemes: [{ network: BASE_MAINNET, client: new ExactEvmScheme(account) }],
    spendControls: { maxAmountPerPayment: maxUsdPerCall },
  });
  return { payFetch: wrapFetchWithPayment(fetchImpl, client), payer: account.address };
}

/** Build the request URL for a resource. */
export function resourceUrl(name, params = {}, baseUrl = BIQ_BASE_URL) {
  const r = RESOURCES[name];
  if (!r) throw new Error(`unknown resource: ${name}`);
  const u = new URL(baseUrl + r.path);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
  return u.toString();
}

/**
 * Pay for and fetch one resource.
 * @returns {Promise<{data:any, settlement:{transaction?:string,payer?:string,network?:string,success?:boolean}|null, url:string, payer:string}>}
 */
export async function buy(name, { params, payFetch, payer, baseUrl } = {}) {
  const url = resourceUrl(name, params, baseUrl);
  const res = await payFetch(url, {
    method: "GET",
    headers: { accept: "application/json", "x-biq-partner": "devx" },
  });
  const header = res.headers.get("payment-response");
  const settlement = header ? decodePaymentResponseHeader(header) : null;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const pr = res.headers.get("payment-required");
    if (pr) {
      let reason = "";
      try { reason = JSON.parse(Buffer.from(pr, "base64").toString()).error ?? ""; } catch {}
      throw new Error(`Blockchain IQ ${name}: payment not accepted (HTTP 402${reason ? ": " + reason : ""}). Check the wallet holds USDC on Base.`);
    }
    throw new Error(`Blockchain IQ ${name} failed: HTTP ${res.status} ${body.slice(0, 300)}`);
  }
  const json = await res.json();
  return { data: json.data ?? json, settlement, url, payer };
}
