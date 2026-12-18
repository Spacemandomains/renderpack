import { NextResponse } from "next/server";
import { SERVICES, serviceOrigin } from "@/lib/agent-config";

// x402 discovery fan-out (compatibility format used by x402scan,
// Agent402, and other catalogs): the paid resources this origin offers.
// Generated from lib/agent-config.ts.
export async function GET() {
  const origin = serviceOrigin();
  return NextResponse.json({
    version: 1,
    resources: SERVICES.map((svc) => `${origin}${svc.path}`),
  });
}
