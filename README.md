# RenderPack

Prepaid video + image credits for AI agents, paid in USDC on Base via x402.
Duplicated from `Spacemandomains/x402-agent-template` on Dec 18, 2026.

**$5 pack = 200 credits.** A 10-second clip with audio costs 40 credits
(five clips per pack, $1/clip vs vAPI Kling $2.50 per 5s clip). An image
costs 1 credit (200 images per pack, $0.025/image vs BlockRun $0.041).
Premium: one 10-second 720p Seedance clip as its own $5 x402 endpoint —
cleaner than draining a whole balance for one render, and a second Bazaar
shelf item. Credits expire 12 months after purchase. Failed generations
refund credits automatically; premium failures are never charged (x402
settles only on 2xx).

## Endpoints
- `POST /v1/credits/purchase` — $5 x402. Returns `api_key` (tied to payer
  wallet) + balance. Idempotent on the payment nonce: retries never
  double-credit and re-issue the same key.
- `POST /v1/jobs` — Bearer api_key. `{"type":"clip"|"image","prompt":"...",
  "aspect_ratio":"9:16","template":"ugc"|"product"|"testimonial"|"raw"}`.
  Credits held at creation, refunded on failure.
- `GET /v1/jobs/<id>` — poll; `output_url` when succeeded.
- `GET /v1/balance` — Bearer api_key.
- `POST /v1/premium/clip` — $5 x402, one premium clip, poll status URL.
- Discovery: `/.well-known/x402`, `/openapi.json`, `/llms.txt`.

## Workflow framing
Customers buy a workflow — ad/UGC templates, credit packs, queueing,
delivery, failure refunds — and receive finished output files only.
They never access the underlying generation models or our account.

## Env vars (Vercel)
See `.env.example`. Production requires `PAY_TO_ADDRESS`,
`X402_NETWORK=eip155:8453`, `SERVICE_ORIGIN`, `REPLICATE_API_TOKEN`,
`DATABASE_URL` (Neon), `API_KEY_SECRET`, and `CDP_API_KEY_ID` /
`CDP_API_KEY_SECRET` for Bazaar cataloging (PayAI facilitator is the
fallback). Without `DATABASE_URL` balances are in-memory (dev only).

## Validate
`npm run build`, then `node scripts/validate.mjs <baseUrl>` — checks
homepage, OpenAPI, discovery, and that paid endpoints return a 402
challenge with a CDP-safe description length. Unpaid checks only.
