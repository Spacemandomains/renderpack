import { PACK, serviceOrigin } from "@/lib/agent-config";

// /llms.txt — plain-text instructions for AI agents.
export async function GET() {
  const origin = serviceOrigin();
  const text = `# RenderPack — prepaid video + image credits for AI agents

$${PACK.priceUsd} buys ${PACK.credits} credits, paid in USDC on Base via x402.
A 10-second clip with audio costs ${PACK.clipCredits} credits (five clips per pack, $1/clip).
An image costs ${PACK.imageCredits} credit (200 images per pack, $0.025/image). Mix freely.
Premium: one 10-second 720p clip for $5 flat, no credits needed.
Failed generations refund credits automatically. Credits expire 12 months after purchase.

## Buy credits
POST ${origin}/v1/credits/purchase
Call unpaid to receive the x402 payment challenge, pay, retry with the
payment header. Response contains your api_key and balance. The key is
tied to your paying wallet; buying again refills the same balance.

## Create a job (spend credits)
POST ${origin}/v1/jobs
Authorization: Bearer <api_key>
{"type": "clip", "prompt": "...", "aspect_ratio": "9:16", "template": "ugc"}
type is "clip" (${PACK.clipCredits} credits) or "image" (${PACK.imageCredits} credit).
template is optional: ugc, product, testimonial, raw.
Returns job_id and status_url.

## Poll for the finished file
GET ${origin}/v1/jobs/<job_id>
status: processing | succeeded (output_url is the finished MP4/PNG) | failed (credits refunded).

## Balance
GET ${origin}/v1/balance with Authorization: Bearer <api_key>

## Premium clip (no credits)
POST ${origin}/v1/premium/clip  {"prompt": "...", "aspect_ratio": "9:16"}
$5 via x402. Returns job_id; poll the status URL. Never charged on failure.

## Discovery
OpenAPI: ${origin}/openapi.json
x402 resources: ${origin}/.well-known/x402

Sponsored by Back to the Domain — https://backtothedomain.store
`;
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}
