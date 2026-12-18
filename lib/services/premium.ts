import { NextRequest, NextResponse } from "next/server";
import { ASPECT_RATIOS, createJob, jobView, paymentInfo, shapePrompt } from "../jobs";
import { logPayment } from "../payment-log";
import { readJson } from "../x402";

// POST /v1/premium/clip — one 10s 720p Seedance clip, $5 via x402.
// Separate endpoint (not a 200-credit redemption): cleaner for buyers,
// second Bazaar shelf item. Settles only on 2xx; a start failure is a
// 502 and the buyer is never charged.
export async function premiumHandler(request: NextRequest) {
  const parsed = await readJson(request);
  if ("error" in parsed) return parsed.error;
  const { prompt, aspect_ratio, template } = parsed.body as Record<string, unknown>;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return NextResponse.json(
      { error: "prompt is required (max 4000 chars)" },
      { status: 400 },
    );
  }
  const ratio =
    typeof aspect_ratio === "string" && ASPECT_RATIOS.includes(aspect_ratio)
      ? aspect_ratio
      : "9:16";
  const { payer } = paymentInfo(request);
  const result = await createJob({
    type: "premium",
    prompt: shapePrompt(template, prompt.trim()),
    aspectRatio: ratio,
    wallet: payer?.toLowerCase() ?? null,
  });
  if ("error" in result) return result.error;
  await logPayment(request, "renderpack/premium-clip", 5);
  return NextResponse.json(
    { ...jobView(result.job), poll_after_seconds: 20 },
    { status: 200 },
  );
}
