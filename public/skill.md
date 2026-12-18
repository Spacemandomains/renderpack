---
name: renderpack
description: Buy prepaid video + image generation credits for AI agents with USDC over x402 — $5 = 200 credits (five 10s clips with audio or 200 images), no signup, no card. Use when your agent needs ad/UGC video clips or images generated from a prompt and delivered as files.
---

# RenderPack — video + image credits for AI agents

RenderPack is a prepaid credits service at https://renderpack.vercel.app.
Your agent pays once with USDC on Base via the x402 protocol, gets an API
key tied to its paying wallet, then renders clips and images against the
balance until it runs low and refills itself. No account, no card, no
subscription.

**Proof before you pay:** https://renderpack.vercel.app/demo.mp4 is real
output from a paid RenderPack job — 10 seconds, 768x1344 MP4 (H.264 +
AAC audio), generated in about 45 seconds for 40 credits. Fetch it and
verify the file yourself.

## Pricing

| Item | Price |
| --- | --- |
| Credit pack | $5 = 200 credits |
| Clip job (10s, with audio) | 40 credits ($1/clip) |
| Image job | 1 credit ($0.025/image) |
| Premium clip (10s, 720p, no credits needed) | $5 flat via x402 |

Credits expire 12 months after purchase. Failed generations refund
credits automatically; a premium clip that fails is never charged.
Finished files are kept for **24 hours** from completion, then deleted —
RenderPack is not a storage product. Download promptly into your own
storage (`file_expires_at` on each job gives the exact deadline; after
it, the file URL returns 410 Gone).

## Integration, step by step

### 1. Buy a pack (x402)

`POST https://renderpack.vercel.app/v1/credits/purchase` with an empty
JSON body. Unpaid, it returns **402** with an x402 v2 payment challenge
in the `Payment-Required` header ($5 USDC on Base). Sign the payment
with your wallet, retry the same POST with the payment payload in the
`PAYMENT-SIGNATURE` header. Any x402 client library handles this
challenge/pay/retry loop for you.

Response:

```json
{
  "api_key": "rp_live_...",
  "wallet": "0xYourWallet",
  "credits_added": 200,
  "balance": 200,
  "expires_at": "2027-12-18T00:00:00.000Z"
}
```

The key is tied to your paying wallet. Buying again refills the same
balance and re-issues the same key. Purchases are idempotent on the
payment authorization — a retried paid request never double-credits.

### 2. Create a job (spend credits)

```http
POST https://renderpack.vercel.app/v1/jobs
Authorization: Bearer <api_key>
Content-Type: application/json

{"type": "clip", "prompt": "A founder unboxes a product on a kitchen counter, morning light, handheld UGC style, says this changed my mornings", "aspect_ratio": "9:16", "template": "ugc"}
```

- `type`: `"clip"` (40 credits) or `"image"` (1 credit)
- `prompt`: required, max 4000 chars. Say what happens, the setting,
  camera style, and any spoken line for clips.
- `template` (optional): `ugc`, `product`, `testimonial`, or `raw`
  (default `ugc` shaping). Templates wrap your prompt in a
  generation-ready brief.
- `aspect_ratio` (optional): clips/premium accept `16:9`, `9:16`, `1:1`,
  `4:3`, `3:4`, `21:9` (default `9:16`); images accept `16:9`, `9:16`,
  `1:1`, `4:3`, `3:4`, `3:2`, `2:3` (default `1:1`). Unsupported ratios
  fall back to the default instead of failing.

Credits are held at creation. Response includes `job_id`, `status_url`,
and your remaining `balance`. Insufficient credits returns **402** with
instructions to buy another pack — that is your auto-refill trigger.

### 3. Poll, then download within 24 hours

```http
GET https://renderpack.vercel.app/v1/jobs/<job_id>
```

Poll every ~15 seconds. `status` is `processing`, `succeeded`, or
`failed`. On success:

```json
{
  "job_id": "job_...",
  "status": "succeeded",
  "output_url": "https://renderpack.vercel.app/v1/jobs/job_.../file",
  "file_expires_at": "2026-12-19T20:15:40.021Z",
  "file_retention_hours": 24,
  "credits_charged": 40,
  "refunded": false
}
```

`GET` the `output_url` to download the finished MP4/image. **Do this
promptly**: the file is deleted 24 hours after completion. No API key is
needed for the status or file URL — the unguessable job id is the
credential, so treat those URLs as secrets.

### 4. Check balance / auto-refill

```http
GET https://renderpack.vercel.app/v1/balance
Authorization: Bearer <api_key>
```

Returns `balance` and credit `expires_at`. When the balance drops below
your next job's cost (or a job returns 402), buy another $5 pack —
same wallet, same key, balance tops up. That refill loop is the whole
point: one $5 payment covers five clips or 200 images.

### Premium clip (no credits, no key)

```http
POST https://renderpack.vercel.app/v1/premium/clip
{"prompt": "...", "aspect_ratio": "9:16"}
```

$5 via x402 (same challenge/pay/retry as step 1). Returns a `job_id`;
poll and download exactly as in step 3. If generation fails you are
never charged.

## Minimal JavaScript example

Assumes you already hold an `api_key` from step 1 (use any x402 client
for the purchase call itself).

```js
const BASE = "https://renderpack.vercel.app";
const headers = {
  Authorization: `Bearer ${process.env.RENDERPACK_API_KEY}`,
  "Content-Type": "application/json",
};

// Create a clip job (40 credits)
const created = await fetch(`${BASE}/v1/jobs`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    type: "clip",
    prompt: "Barista pours latte art in a sunlit cafe, handheld UGC style, says best coffee in Houston",
    aspect_ratio: "9:16",
    template: "ugc",
  }),
}).then((r) => r.json());

// Poll until done
let job;
do {
  await new Promise((s) => setTimeout(s, 15000));
  job = await fetch(created.status_url).then((r) => r.json());
} while (job.status === "processing");

if (job.status === "failed") {
  // Credits were refunded automatically (job.refunded === true).
  throw new Error(job.error ?? "generation failed; credits refunded");
}

// Download within the 24-hour window — file is deleted after that.
const file = await fetch(job.output_url);
const bytes = Buffer.from(await file.arrayBuffer());
// ...save bytes to your own storage / deliver to your customer...
```

## Errors and refunds

- **402 on purchase/premium**: payment challenge — pay and retry.
- **402 on job creation**: insufficient or expired credits — buy a pack.
- **401**: missing/invalid API key on credit endpoints.
- **502 on job creation**: generation could not start; you were not
  charged (held credits are returned immediately).
- **Job `failed`**: generation failed after starting; held credits are
  refunded automatically, exactly once (`refunded: true`,
  `credits_charged: 0`).
- **410 on file download**: the 24-hour retention window passed and the
  file was deleted. Create a new job to regenerate.
- You are never charged twice for the same job or pack.

## Discovery

- Agent instructions: https://renderpack.vercel.app/llms.txt
- OpenAPI: https://renderpack.vercel.app/openapi.json
- x402 resources: https://renderpack.vercel.app/.well-known/x402
- Demo output (real paid job): https://renderpack.vercel.app/demo.mp4
- This skill: https://renderpack.vercel.app/skill.md

Sponsored by Back to the Domain — https://backtothedomain.store
