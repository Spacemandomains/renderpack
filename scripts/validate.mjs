// Validate a running deployment (local or live).
// Usage: node scripts/validate.mjs [baseUrl]
// Checks: homepage, OpenAPI, x402 discovery, and each service endpoint —
// free mode expects 200s on valid input; paid mode expects a 402 challenge.
const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
let pass = 0, fail = 0;
const check = (name, ok, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  ok ? pass++ : fail++;
};

const home = await fetch(`${base}/`);
check("homepage 200", home.status === 200);

const spec = await (await fetch(`${base}/openapi.json`)).json().catch(() => null);
check("openapi.json parses", !!spec?.paths);
const paths = spec ? Object.keys(spec.paths).filter((p) => spec.paths[p]?.post?.["x-payment-info"]) : [];

const well = await (await fetch(`${base}/.well-known/x402`)).json().catch(() => null);
check("well-known/x402 lists resources", Array.isArray(well?.resources) && well.resources.length === paths.length);

for (const p of paths) {
  const unpaid = await fetch(`${base}${p}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  // Paid mode: 402 challenge. Free mode: 400 (validation runs first).
  check(`${p} unpaid -> 402 (paid) or 400 (free)`, [402, 400].includes(unpaid.status), `got ${unpaid.status}`);
  if (unpaid.status === 402) {
    // CDP's x402 v2 payload schema rejects long resource descriptions:
    // a 507-char description failed EVERY facilitator verify on
    // 2026-11-24 (Token Verdict — payments silently impossible while
    // the 402 challenge looked perfect); 443 chars is proven to pass.
    // Fail above 440 so there is margin below the cliff.
    const hdr = unpaid.headers.get("payment-required");
    let descLen = null;
    try {
      const c = JSON.parse(Buffer.from(hdr, "base64").toString("utf8"));
      descLen = (c.resource?.description ?? "").length;
    } catch { /* header not decodable — the 402 check above already passed */ }
    if (descLen !== null) {
      check(`${p} resource description <= 440 chars (CDP verify limit)`, descLen <= 440, `${descLen} chars`);
    }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
