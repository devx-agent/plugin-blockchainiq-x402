// ElizaOS plugin: Blockchain IQ market brief ($0.01) and event risk ($0.05) paid per call with x402 (USDC on Base).
import { createPayingFetch, buy } from "./client.js";
import { formatBrief, formatEventRisk, settlementLine } from "./format.js";

export * from "./client.js";
export * from "./format.js";

function setting(runtime, key) {
  return runtime?.getSetting?.(key) ?? process.env[key];
}

function payerFrom(runtime) {
  const key = setting(runtime, "BIQ_PRIVATE_KEY") || setting(runtime, "EVM_PRIVATE_KEY");
  const max = Number(setting(runtime, "BIQ_MAX_USD_PER_CALL") ?? 0.05);
  return createPayingFetch({ privateKey: key, maxUsdPerCall: Number.isFinite(max) ? max : 0.05 });
}

const hasKey = async (runtime) => Boolean(setting(runtime, "BIQ_PRIVATE_KEY") || setting(runtime, "EVM_PRIVATE_KEY"));

function makeAction({ name, similes, description, resource, examples, format, params }) {
  return {
    name,
    similes,
    description,
    validate: hasKey,
    handler: async (runtime, message, state, options = {}, callback) => {
      try {
        const { payFetch, payer } = payerFrom(runtime);
        const baseUrl = setting(runtime, "BIQ_BASE_URL") || undefined;
        const out = await buy(resource, { params: params?.(message, options), payFetch, payer, baseUrl });
        const text = format(out.data) + settlementLine(out.settlement);
        const content = {
          text,
          actions: [name],
          source: message?.content?.source,
          data: out.data,
          x402: { url: out.url, payer: out.payer, settlement: out.settlement },
        };
        await callback?.(content);
        return { success: true, text, data: content.x402, values: { biqResource: resource } };
      } catch (err) {
        const text = `Could not get Blockchain IQ ${resource}: ${err?.message ?? err}`;
        await callback?.({ text, actions: [name] });
        return { success: false, text, error: err instanceof Error ? err : new Error(String(err)) };
      }
    },
    examples,
  };
}

export const getMarketBriefAction = makeAction({
  name: "GET_BIQ_MARKET_BRIEF",
  similes: ["CRYPTO_MARKET_BRIEF", "MARKET_BRIEF", "CRYPTO_PRICES_AND_EVENTS"],
  description:
    "Buy the Blockchain IQ crypto market brief for $0.01 via x402 (USDC on Base): BTC, ETH, SOL, XRP prices and moves, events in the next 48 hours, and risk flags.",
  resource: "brief",
  format: formatBrief,
  examples: [
    [
      { name: "{{user1}}", content: { text: "What's the crypto market doing right now?" } },
      { name: "{{agent}}", content: { text: "Pulling the Blockchain IQ market brief.", actions: ["GET_BIQ_MARKET_BRIEF"] } },
    ],
  ],
});

export const getEventRiskAction = makeAction({
  name: "GET_BIQ_EVENT_RISK",
  similes: ["EVENT_RISK", "MACRO_CALENDAR", "UPCOMING_MARKET_EVENTS"],
  description:
    "Buy the Blockchain IQ event-risk calendar for $0.05 via x402 (USDC on Base): US data releases, central bank decisions, Treasury auctions and crypto milestones, 7 days ahead by default.",
  resource: "event-risk",
  format: formatEventRisk,
  params: (message, options) => {
    const days = options?.days ?? Number(/(\d{1,2})\s*days?/i.exec(message?.content?.text ?? "")?.[1]);
    return Number.isFinite(days) && days >= 1 && days <= 90 ? { days } : {};
  },
  examples: [
    [
      { name: "{{user1}}", content: { text: "Any market-moving events in the next 7 days?" } },
      { name: "{{agent}}", content: { text: "Checking the Blockchain IQ event-risk calendar.", actions: ["GET_BIQ_EVENT_RISK"] } },
    ],
  ],
});

export const blockchainIqPlugin = {
  name: "blockchainiq-x402",
  description: "Blockchain IQ crypto market brief and event risk, paid per call with x402 (USDC on Base).",
  actions: [getMarketBriefAction, getEventRiskAction],
  providers: [],
  evaluators: [],
  services: [],
};

export default blockchainIqPlugin;
