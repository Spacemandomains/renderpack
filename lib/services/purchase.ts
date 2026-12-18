import { NextRequest, NextResponse } from "next/server";
import { PACK, serviceOrigin } from "../agent-config";
import { creditPurchase } from "../db";
import { paymentInfo } from "../jobs";
import { logPayment } from "../payment-log";
import { fail } from "../x402";

// POST /v1/credits/purchase — $5 via x402, settles only on this 2xx.
// Idempotent on the payment authorization nonce: a retried request
// returns the same API key and balance, never double-credits.
export async function purchaseHandler(request: NextRequest) {
  const { payer, nonce } = paymentInfo(request);
  if (!payer || !nonce) {
    return fail("could not read payer wallet from payment; not charged");
  }
  try {
    const { account, apiKey, duplicate } = await creditPurchase(payer, nonce);
    if (!duplicate) await logPayment(request, "renderpack/credits-purchase", PACK.priceUsd);
    return NextResponse.json({
      api_key: apiKey,
      wallet: account.wallet,
      credits_added: duplicate ? 0 : PACK.credits,
      balance: account.balance,
      duplicate,
      expires_at: account.expires_at,
      pricing: {
        clip_10s: `${PACK.clipCredits} credits`,
        image: `${PACK.imageCredits} credit`,
        pack: `$${PACK.priceUsd} = ${PACK.credits} credits`,
      },
      next: {
        create_job: `POST ${serviceOrigin()}/v1/jobs`,
        headers: { Authorization: "Bearer <api_key>" },
        body_example: { type: "clip", prompt: "...", aspect_ratio: "9:16", template: "ugc" },
        balance: `GET ${serviceOrigin()}/v1/balance`,
      },
      terms:
        "Credits expire 12 months after purchase. Failed generations refund credits automatically. You receive finished output files for your own commercial use. Finished files are kept for 24 hours, then deleted — we are not a storage product, so download promptly (file_expires_at on each job).",
    });
  } catch (err) {
    return fail(`purchase could not be recorded; not charged (${String(err)})`);
  }
}
