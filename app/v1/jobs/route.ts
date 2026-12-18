import { NextRequest, NextResponse } from "next/server";
import { requireAccount } from "@/lib/auth";
import { ASPECT_RATIOS_BY_TYPE, createJob, jobView, shapePrompt } from "@/lib/jobs";
import { readJson } from "@/lib/x402";

// POST /v1/jobs — spend credits. type: "clip" (40 credits, 10s with
// audio) or "image" (1 credit). Credits are held at creation and
// refunded automatically if generation fails.
export async function POST(request: NextRequest) {
  const account = await requireAccount(request);
  if (!account) {
    return NextResponse.json(
      { error: "valid API key required (Authorization: Bearer rp_live_...)" },
      { status: 401 },
    );
  }
  const parsed = await readJson(request);
  if ("error" in parsed) return parsed.error;
  const { type, prompt, aspect_ratio, template } = parsed.body as Record<
    string,
    unknown
  >;
  if (type !== "clip" && type !== "image") {
    return NextResponse.json(
      { error: 'type must be "clip" (40 credits) or "image" (1 credit)' },
      { status: 400 },
    );
  }
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 4000) {
    return NextResponse.json(
      { error: "prompt is required (max 4000 chars)" },
      { status: 400 },
    );
  }
  const ratio =
    typeof aspect_ratio === "string" && ASPECT_RATIOS_BY_TYPE[type].includes(aspect_ratio)
      ? aspect_ratio
      : type === "clip"
        ? "9:16"
        : "1:1";
  const result = await createJob({
    type,
    prompt: shapePrompt(template, prompt.trim()),
    aspectRatio: ratio,
    wallet: account.wallet,
  });
  if ("error" in result) return result.error;
  return NextResponse.json(
    { ...jobView(result.job), balance: result.balance, poll_after_seconds: 15 },
    { status: 200 },
  );
}
