import { NextRequest, NextResponse } from "next/server";
import { PACK, serviceOrigin } from "@/lib/agent-config";
import { requireAccount } from "@/lib/auth";

// GET /v1/balance — credits left and expiry for your API key.
export async function GET(request: NextRequest) {
  const account = await requireAccount(request);
  if (!account) {
    return NextResponse.json(
      { error: "valid API key required (Authorization: Bearer rp_live_...)" },
      { status: 401 },
    );
  }
  return NextResponse.json({
    wallet: account.wallet,
    balance: account.balance,
    expires_at: account.expires_at,
    pricing: {
      clip_10s: `${PACK.clipCredits} credits`,
      image: `${PACK.imageCredits} credit`,
    },
    refill: `POST ${serviceOrigin()}/v1/credits/purchase ($${PACK.priceUsd} = ${PACK.credits} credits)`,
  });
}
