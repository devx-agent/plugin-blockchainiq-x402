#!/usr/bin/env node
// Run the plugin's action the way an ElizaOS agent would, and print the settlement proof.
//   BIQ_PRIVATE_KEY=0x... npm run demo            -> one real $0.01 call to /brief
//   BIQ_PRIVATE_KEY=0x... npm run demo -- --event-risk   -> one $0.05 call to /event-risk
//   npm run demo:dry                               -> throwaway empty wallet: proves the 402 + signing path, nothing is charged
import { generatePrivateKey } from "viem/accounts";
import plugin from "../src/index.js";

const dry = process.argv.includes("--dry-run");
const which = process.argv.includes("--event-risk") ? "GET_BIQ_EVENT_RISK" : "GET_BIQ_MARKET_BRIEF";
const settings = { BIQ_MAX_USD_PER_CALL: process.env.BIQ_MAX_USD_PER_CALL ?? "0.05" };
settings.BIQ_PRIVATE_KEY = dry ? generatePrivateKey() : process.env.BIQ_PRIVATE_KEY || process.env.EVM_PRIVATE_KEY;
if (!settings.BIQ_PRIVATE_KEY) {
  console.error("Set BIQ_PRIVATE_KEY to a small dedicated Base wallet holding USDC (or use --dry-run).");
  process.exit(2);
}

// Minimal stand-in for an ElizaOS IAgentRuntime: actions only use getSetting().
const runtime = { agentId: "demo-agent", getSetting: (k) => settings[k] };
const action = plugin.actions.find((a) => a.name === which);
const message = { content: { text: which === "GET_BIQ_EVENT_RISK" ? "events in the next 7 days" : "market brief", source: "demo" } };

if (!(await action.validate(runtime, message))) throw new Error("validate() returned false");
const result = await action.handler(runtime, message, undefined, {}, async (c) => {
  console.log("--- agent reply ---\n" + c.text);
  if (c.x402) console.log("--- x402 proof ---\n" + JSON.stringify(c.x402, null, 2));
  return [];
});
if (dry) {
  console.log("\n[dry-run] expected outcome: payment rejected for a zero-balance throwaway wallet (no charge).");
  console.log("[dry-run] handler success =", result.success);
  process.exit(0);
}
process.exit(result.success ? 0 : 1);
