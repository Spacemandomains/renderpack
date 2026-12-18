// ============================================================================
// DIRECTORY AUTO-SUBMIT — get a deployed service discovered in one command.
//
//   npm run submit                submit everywhere (idempotent, logged)
//   npm run submit -- --dry-run   print what would be sent, send nothing
//   npm run submit -- --only bazaar,agent402
//   npm run submit -- --origin https://your-service.vercel.app
//
// Run AFTER: (1) the service is deployed at a public https origin, and
// (2) its first payment has settled through the Coinbase CDP facilitator
// (the Bazaar catalogs from that settlement; several directories mirror
// or check for it).
//
// What it does, per place:
//   AUTO-SUBMIT (free APIs, no account):
//     - Agent402         POST /api/index/register {origin}
//     - x402dash         POST /v1/register {url} per endpoint
//     - 402 Index        POST /api/v1/register per endpoint (pending review)
//     - agent-tools.cloud POST /api/v1/submit per endpoint (needs
//                        DIRECTORY_CONTACT_EMAIL)
//     - x402-trust       POST /submit form (queued; integrates in ~6h)
//   VERIFY (automatic by design — nothing to submit):
//     - Coinbase Bazaar  scans the CDP discovery catalog for your
//                        endpoints and reports found / not-yet. Agentic
//                        Market mirrors the Bazaar, so this covers both.
//   GUIDED (printed with exact links + your data filled in):
//     - x402scan         web register form (30 seconds, free)
//     - PayAPI Market    web form; NOTE its verification canary only
//                        covers prices up to $0.10 — pricier endpoints
//                        need a manual top-up (price x 1.2). This script
//                        NEVER sends payments.
//
// Results are appended to submissions.log.json (gitignored) and already-
// submitted places are skipped on re-runs (use --force to resubmit).
// ============================================================================

import { readFileSync, writeFileSync, existsSync } from "node:fs";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const force = args.includes("--force");
const onlyArg = args.find((a) => a.startsWith("--only="))?.split("=")[1]
  ?? (args.includes("--only") ? args[args.indexOf("--only") + 1] : null);
const only = onlyArg ? onlyArg.split(",").map((s) => s.trim()) : null;
const originArg = args.find((a) => a.startsWith("--origin="))?.split("=")[1]
  ?? (args.includes("--origin") ? args[args.indexOf("--origin") + 1] : null);

const ORIGIN = (originArg ?? process.env.SERVICE_ORIGIN ?? "").replace(/\/$/, "");
const CONTACT = process.env.DIRECTORY_CONTACT_EMAIL ?? "";
const LOG_PATH = new URL("../submissions.log.json", import.meta.url);

if (!ORIGIN || ORIGIN.includes("localhost")) {
  console.error("Set SERVICE_ORIGIN (or pass --origin) to your public https origin first — directories must be able to probe it.");
  process.exit(1);
}

const log = existsSync(LOG_PATH) ? JSON.parse(readFileSync(LOG_PATH, "utf8")) : {};
const saveLog = () => { if (!dryRun) writeFileSync(LOG_PATH, JSON.stringify(log, null, 2)); };
const already = (key) => !force && (log[key]?.status === "submitted" || log[key]?.status === "listed");
const record = (key, status, detail) => { log[key] = { status, detail, at: new Date().toISOString() }; saveLog(); };

const results = [];
const report = (place, status, detail = "") => {
  results.push({ place, status, detail });
  console.log(`${status.padEnd(9)} ${place}${detail ? ` — ${detail}` : ""}`);
};
const wanted = (place) => !only || only.includes(place);

async function fetchJson(url, opts = {}, timeoutMs = 30_000) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
  const text = await res.text();
  try { return { status: res.status, json: JSON.parse(text), text }; }
  catch { return { status: res.status, json: null, text }; }
}
const postJson = (url, body) => fetchJson(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// --- Discover this service's endpoints, prices, and copy -------------------
const wellKnown = await fetchJson(`${ORIGIN}/.well-known/x402`);
const resources = wellKnown.json?.resources ?? [];
if (!resources.length) {
  console.error(`No resources found at ${ORIGIN}/.well-known/x402 — is the service deployed?`);
  process.exit(1);
}
const spec = (await fetchJson(`${ORIGIN}/openapi.json`)).json;
const serviceName = spec?.info?.title ?? "x402 Service";
const serviceDesc = spec?.info?.description ?? "";
const endpointInfo = resources.map((url) => {
  const path = new URL(url).pathname;
  const op = spec?.paths?.[path]?.post ?? {};
  return {
    url,
    path,
    name: op.summary ?? serviceName,
    description: op.description ?? serviceDesc,
    priceUsd: Number(op["x-payment-info"]?.price?.amount ?? 0),
    example: op.requestBody?.content?.["application/json"]?.example ?? {},
  };
});
console.log(`Service: ${serviceName} @ ${ORIGIN}`);
console.log(`Endpoints: ${endpointInfo.map((e) => `${e.path} ($${e.priceUsd})`).join(", ")}\n`);

// --- Coinbase Bazaar (verify only — indexing is automatic) -----------------
if (wanted("bazaar")) {
  const found = new Set();
  try {
    for (let offset = 0; offset < 45_000 && found.size < resources.length; offset += 1000) {
      const page = await fetchJson(`https://api.cdp.coinbase.com/platform/v2/x402/discovery/resources?limit=1000&offset=${offset}`, {}, 60_000);
      const items = page.json?.items ?? [];
      if (!items.length) break;
      for (const it of items) if (resources.includes(it.resource)) found.add(it.resource);
      if (items.length < 1000) break;
    }
    if (found.size === resources.length) report("bazaar", "LISTED", "all endpoints in the Coinbase Bazaar catalog (Agentic Market mirrors it)");
    else if (found.size) report("bazaar", "PARTIAL", `${found.size}/${resources.length} endpoints cataloged so far`);
    else report("bazaar", "NOT-YET", "no settled CDP payment seen yet — make one paid call per endpoint, then re-run");
  } catch { report("bazaar", "ERROR", "catalog check failed (network)"); }
}

// --- Agent402 ---------------------------------------------------------------
if (wanted("agent402")) {
  const key = "agent402";
  if (already(key)) report("Agent402", "SKIP", "already submitted (see submissions.log.json)");
  else if (dryRun) report("Agent402", "DRY-RUN", `POST agent402.tools/api/index/register {origin: "${ORIGIN}"}`);
  else {
    const r = await postJson("https://agent402.tools/api/index/register", { origin: ORIGIN });
    if (r.json?.listed) { record(key, "listed", JSON.stringify(r.json.seller ?? {})); report("Agent402", "LISTED", `tools: ${r.json.seller?.toolCount ?? "?"}, routable: ${r.json.seller?.routable}`); }
    else report("Agent402", "ERROR", `HTTP ${r.status}: ${r.text.slice(0, 200)}`);
  }
}

// --- x402dash (per endpoint) -------------------------------------------------
if (wanted("x402dash")) {
  for (const ep of endpointInfo) {
    const key = `x402dash:${ep.path}`;
    if (already(key)) { report("x402dash", "SKIP", `${ep.path} already registered`); continue; }
    if (dryRun) { report("x402dash", "DRY-RUN", `POST api.x402dash.com/v1/register {url: "${ep.url}"}`); continue; }
    const r = await postJson("https://api.x402dash.com/v1/register", { url: ep.url });
    if (r.status === 409) { record(key, "submitted", r.json?.endpoint_id ?? ""); report("x402dash", "LISTED", `${ep.path} already registered`); }
    else if (r.json?.verified || r.json?.status === "registered") { record(key, "submitted", r.json.endpoint_id ?? ""); report("x402dash", "LISTED", `${ep.path} verified + registered`); }
    else report("x402dash", "ERROR", `${ep.path} HTTP ${r.status}: ${r.text.slice(0, 200)}`);
  }
}

// --- 402 Index (per endpoint, human review after) ----------------------------
if (wanted("402index")) {
  for (const ep of endpointInfo) {
    const key = `402index:${ep.path}`;
    if (already(key)) { report("402 Index", "SKIP", `${ep.path} already registered`); continue; }
    const payload = {
      url: ep.url, name: ep.name, protocol: "x402", http_method: "POST",
      price_usd: ep.priceUsd, payment_asset: "USDC", payment_network: "Base",
      description: ep.description, provider: serviceName,
      probe_body: JSON.stringify(ep.example),
    };
    if (dryRun) { report("402 Index", "DRY-RUN", `${ep.path} payload ready`); continue; }
    const r = await postJson("https://402index.io/api/v1/register", payload);
    if (r.status === 201) { record(key, "submitted", r.json?.service?.id ?? ""); report("402 Index", "PENDING", `${ep.path} registered, awaiting review`); }
    else report("402 Index", "ERROR", `${ep.path} HTTP ${r.status}: ${r.text.slice(0, 200)}`);
  }
}

// --- agent-tools.cloud (per endpoint, needs contact email) -------------------
if (wanted("agent-tools")) {
  if (!CONTACT) report("agent-tools", "SKIP", "set DIRECTORY_CONTACT_EMAIL to enable");
  else for (const ep of endpointInfo) {
    const key = `agent-tools:${ep.path}`;
    if (already(key)) { report("agent-tools", "SKIP", `${ep.path} already listed`); continue; }
    const payload = { url: ep.url, name: ep.name, description: ep.description, type: "x402", contact: CONTACT };
    if (dryRun) { report("agent-tools", "DRY-RUN", `${ep.path} payload ready`); continue; }
    const r = await postJson("https://agent-tools.cloud/api/v1/submit", payload);
    if (r.json?.status === "listed") { record(key, "listed", `submission ${r.json.submission_id}`); report("agent-tools", "LISTED", `${ep.path} submission ${r.json.submission_id}`); }
    else report("agent-tools", "ERROR", `${ep.path} HTTP ${r.status}: ${r.text.slice(0, 200)}`);
  }
}

// --- x402-trust (form POST, queued) -------------------------------------------
if (wanted("x402-trust")) {
  for (const ep of endpointInfo) {
    const key = `x402-trust:${ep.path}`;
    if (already(key)) { report("x402-trust", "SKIP", `${ep.path} already queued`); continue; }
    if (dryRun) { report("x402-trust", "DRY-RUN", `POST x402-trust.com/submit {resource: "${ep.url}"}`); continue; }
    const form = new URLSearchParams({ resource: ep.url, serviceName, description: ep.description, facilitatorUrl: "" });
    const r = await fetchJson("https://x402-trust.com/submit", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form.toString(),
    });
    if (r.status >= 200 && r.status < 400) { record(key, "submitted", "queued"); report("x402-trust", "QUEUED", `${ep.path} — integrates within ~6h`); }
    else report("x402-trust", "ERROR", `${ep.path} HTTP ${r.status}`);
  }
}

// --- Guided steps -------------------------------------------------------------
console.log("\nGuided (free, ~1 minute each — no API exists for these):");
console.log(`  x402scan:  https://www.x402scan.com/resources/register  → enter origin: ${ORIGIN}`);
const pricey = endpointInfo.filter((e) => e.priceUsd > 0.10);
console.log(`  PayAPI:    https://payapi.market/list  → submit each endpoint with its example request.`);
if (pricey.length) {
  for (const e of pricey) {
    console.log(`             NOTE ${e.path} costs $${e.priceUsd.toFixed(2)} (> $0.10 canary cap): PayAPI will ask for a $${(e.priceUsd * 1.2).toFixed(2)} USDC top-up before testing it. Your decision — this script never pays.`);
  }
}
console.log(`  x402-list: https://x402-list.com/submit → free from your own domain; *.vercel.app hosts pay a one-off $1 via its API. Your decision.`);

const failed = results.filter((r) => r.status === "ERROR").length;
console.log(`\nDone: ${results.filter((r) => ["LISTED", "PENDING", "QUEUED"].includes(r.status)).length} ok, ${failed} errors.`);
process.exit(failed ? 1 : 0);
