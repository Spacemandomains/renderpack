# RenderPack deploy runbook (Dec 18, 2026)

Built and verified locally. Remaining steps need Wilfred's signed-in
Chrome because: GitHub App cannot create repositories (403), and the
Vercel connector has the known team-scope 403.

## 1. Create the GitHub repo (Chrome, github.com/new)
- Owner: Spacemandomains, name: `renderpack`, public, NO README/gitignore.
- Then from this VM: `cd ~/workspace/renderpack && GIT_SSH_COMMAND="ssh -F /home/hatch/.ssh/config" git push -u origin main`
  (commit 3499d18 already made with GitHub-matched author).

## 2. Create the Vercel project (Chrome, vercel.com/new)
- Import `Spacemandomains/renderpack`. Project name: `renderpack`
  (gives the clean no-dash alias renderpack.vercel.app — probed 404,
  appears unclaimed, confirm at creation).
- Framework: Next.js (auto-detected).

## 3. Env vars (Production; add before/with first deploy, then redeploy)
- PAY_TO_ADDRESS=0xea8B7221507d1A0549e1ab96000a54401A7fDaC1
- X402_NETWORK=eip155:8453
- SERVICE_ORIGIN=https://renderpack.vercel.app
- SERVICE_NAME=RenderPack
- FACILITATOR_URL=https://facilitator.payai.network (fallback)
- REPLICATE_API_TOKEN — create at replicate.com/account/api-tokens
  (account spacemandomains, $1 credit on file), paste in Vercel only.
- DATABASE_URL — Neon Postgres connection string. Create a Neon DB
  (Vercel Storage tab -> Neon, or neon.tech) and paste. Tables
  auto-create on first request. Without it balances are in-memory.
- API_KEY_SECRET — any long random string, paste in Vercel only.
- CDP_API_KEY_ID / CDP_API_KEY_SECRET — Wilfred pastes (not copyable
  between Vercel projects); needed for Bazaar cataloging. PayAI
  fallback settles meanwhile.

## 4. Verify live (unpaid only)
- `node scripts/validate.mjs https://renderpack.vercel.app` -> 7/7.
- Unpaid POST /v1/credits/purchase and /v1/premium/clip -> 402,
  amount 5000000, network eip155:8453, payTo above.
- Landing page renders light, sponsor credit present.

## 5. Paid test (needs Wilfred's explicit go + cap)
- FirstCall bootstrap: one $5 pack purchase (own money, report
  separately), then one clip job (~$0.20 Replicate cost) and one
  image job end to end, poll to output_url. Hard cap $5.25 total.
- Do NOT enable Replicate auto-reload yet ($15 min reload vs $8.76
  USDC card balance would decline).

## 6. Then
- Bazaar listing indexes after first CDP-settled payment.
- Pitch $5 packs to FirstCall list / Selling Agent rooms as Template
  proof. Kill gate: no outside pack sale in first week -> park.
- Terms-confirmation email to Replicate: only on Wilfred's separate go.
