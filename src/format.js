// Turn Blockchain IQ JSON into short chat text for an agent reply.
const pct = (v) => (typeof v === "number" ? `${v > 0 ? "+" : ""}${v.toFixed(1)}%` : "n/a");
const usd = (v) => (typeof v === "number" ? `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 10 ? 4 : 2 })}` : "n/a");

export function formatBrief(data) {
  const lines = [];
  if (data?.asOf) lines.push(`Market brief (as of ${data.asOf}):`);
  for (const c of data?.coins ?? []) {
    lines.push(`- ${String(c.symbol || c.coinId).toUpperCase()} ${usd(c.price)} (24h ${pct(c.change24h)}, 7d ${pct(c.change7d)}, 30d ${pct(c.change30d)})`);
  }
  const ev = data?.events ?? [];
  if (ev.length) {
    lines.push("Next 48h:");
    for (const e of ev.slice(0, 8)) lines.push(`- ${e.date}${e.time ? " " + e.time : ""} ${e.title}${e.importance ? ` [${e.importance}/3]` : ""}`);
  }
  for (const f of data?.flags ?? []) lines.push(`! ${f}`);
  return lines.join("\n") || JSON.stringify(data).slice(0, 1500);
}

export function formatEventRisk(data) {
  const events = Array.isArray(data) ? data : data?.events ?? [];
  if (!events.length) return "No scheduled events in the window.";
  const lines = [`Event risk, next ${data?.days ?? 7} days (${events.length} events):`];
  for (const e of events.slice(0, 15)) {
    lines.push(`- ${e.date}${e.time ? " " + e.time : ""} ${e.title}${e.importance ? ` [${e.importance}/3]` : ""}${e.source ? ` (${e.source})` : ""}`);
  }
  return lines.join("\n");
}

export function settlementLine(s) {
  if (!s) return "";
  const tx = s.transaction || s.txHash;
  return tx ? `\nPaid via x402 on Base. Settlement tx: https://basescan.org/tx/${tx}` : "";
}
