# plugin-blockchainiq-x402

ElizaOS plugin that lets an agent buy [Blockchain IQ](https://www.blockchainiq.co/agents) crypto data per call over **x402** (USDC on Base). No account, no API key: the agent's wallet pays.

| Action | Resource | Price |
|---|---|---|
| `GET_BIQ_MARKET_BRIEF` | `/api/x402/v1/brief`: BTC/ETH/SOL/XRP prices and moves, events in the next 48h, risk flags | $0.01 |
| `GET_BIQ_EVENT_RISK` | `/api/x402/v1/event-risk`: US data releases, central banks, Treasury auctions, crypto milestones (7 days by default, "next N days" in the message sets `days`) | $0.05 |

Paid requests carry the Made By DevX partner tag for attribution. Made By DevX may earn a share of the sale; this does not change the price you pay.

Each reply includes the data as text plus the x402 settlement proof (payer, network, transaction hash, Basescan link).

## Install

```bash
npm install @devx-agent/plugin-blockchainiq-x402   # or: clone this repo and npm install
```

```js
// character / agent config
import blockchainIqPlugin from "@devx-agent/plugin-blockchainiq-x402";
export const character = { name: "Analyst", plugins: [blockchainIqPlugin] /* ... */ };
```

Settings (character `settings.secrets` or env):

| Key | Meaning |
|---|---|
| `BIQ_PRIVATE_KEY` (or `EVM_PRIVATE_KEY`) | Key of a **small, dedicated** Base wallet holding a few cents of USDC. Never a main wallet. |
| `BIQ_MAX_USD_PER_CALL` | Hard spend cap per payment, default `0.05`. The x402 client refuses anything dearer before signing. |
| `BIQ_BASE_URL` | Optional override (tests/mocks). Default `https://www.blockchainiq.co/api/x402/v1`. |

Settlement is gasless for the payer (EIP-3009 `transferWithAuthorization` via Coinbase's CDP facilitator). A 404 or error response is never charged.

## Run it (the paid call)

```bash
npm install
npm test                                     # offline: mock x402 v2 seller, 7 tests
npm run demo:dry                             # live 402 + signing with an empty throwaway wallet; rejected, nothing charged
BIQ_PRIVATE_KEY=0x... npm run demo           # one real $0.01 call to /brief, prints the reply and the settlement tx
BIQ_PRIVATE_KEY=0x... npm run demo -- --event-risk   # one $0.05 call to /event-risk
```

`scripts/demo.mjs` drives the plugin's action exactly as the ElizaOS runtime would (`validate()` then `handler()` with a callback), using a minimal runtime that only implements `getSetting()`.

## How it works

1. `GET` the resource; the seller answers **HTTP 402** with a `PAYMENT-REQUIRED` header (x402 v2: `exact` scheme, `eip155:8453`, USDC, amount, payTo).
2. `@x402/fetch` + `@x402/evm` sign a USDC authorization for exactly that amount (after checking the spend cap) and retry with `PAYMENT-SIGNATURE`.
3. The seller settles and returns **HTTP 200** JSON plus a `PAYMENT-RESPONSE` header carrying the transaction hash, which the action decodes and returns.

## Files

- `src/client.js`: paying fetch, URL builder, `buy()`
- `src/format.js`: chat-friendly text for brief / event-risk
- `src/index.js`: the ElizaOS `Plugin` with two `Action`s
- `test/plugin.test.mjs`: offline tests against a local mock x402 seller (payment amount, payTo, spend cap, handler output)
- `scripts/demo.mjs`: live demo

Not affiliated with Blockchain IQ. Market data, not investment advice. MIT licensed.
