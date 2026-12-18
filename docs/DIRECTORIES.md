# Get discovered: directory submissions (mostly automatic)

Discovery is how agents find (and pay) you. Run this AFTER your service
is deployed and its first payment has settled through the Coinbase CDP
facilitator:

```bash
# .env.local needs SERVICE_ORIGIN=https://your-service.vercel.app
# and DIRECTORY_CONTACT_EMAIL=you@example.com
npm run submit
```

`scripts/submit-directories.mjs` reads your live `/.well-known/x402`
and `/openapi.json`, then works through the places agents actually
search:

**Auto-submitted (free APIs, no account):**
- **Agent402** — origin registered; crawler indexes every endpoint.
- **x402dash** — each endpoint registered + verified; liveness monitored.
- **402 Index** — each endpoint registered (human review follows;
  decisions go to your contact email).
- **agent-tools.cloud** — each endpoint auto-verified and listed
  (requires DIRECTORY_CONTACT_EMAIL).
- **x402-trust** — each endpoint queued; integrates within ~6 hours
  and gets trust-scored.

**Verified, not submitted (automatic by design):**
- **Coinbase Bazaar** — catalogs endpoints from their first settled CDP
  payment; the script scans the catalog and reports found / not-yet.
  **Agentic Market** mirrors the Bazaar, so this covers both.

**Guided (the script prints your exact links + data):**
- **x402scan** — the main community explorer; its register page takes
  30 seconds (origin in, done). No public API for the free flow.
- **PayAPI Market** — web form. Its verification canary only covers
  prices up to $0.10: pricier endpoints need a top-up of price x 1.2 in
  USDC before PayAPI will test them. The script flags the amount and
  NEVER pays it for you — that's your decision.
- **x402-list** — free from your own domain; *.vercel.app hosts pay a
  one-off $1 via its API. Also your decision.

Re-runs are safe: results are logged to `submissions.log.json`
(gitignored) and completed places are skipped. `--dry-run` prints every
payload without sending; `--only bazaar,agent402` runs a subset;
`--force` resubmits.
