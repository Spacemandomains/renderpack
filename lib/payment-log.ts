import type { NextRequest } from "next/server";

// Report a paid call to the central payment log so revenue can be
// attributed to the exact endpoint (all services share one payout wallet).
// Awaited with a hard timeout: in Vercel serverless, a fire-and-forget
// fetch can be killed when the function freezes after the response, so
// callers await this — but it never blocks the paid response for more
// than ~1.5s and never throws.
// Ledger lives with the agents dashboard (moved Dec 15, 2026 from
// Cool AF). Hardcoded so a stale PAYMENT_LOG_URL env can never
// silently route RenderPack sales to the old ledger.
const LOG_URL = "https://wilfredleeagentslive.vercel.app/api/payment-log";
const LOG_TIMEOUT_MS = 1500;

export async function logPayment(
  request: NextRequest,
  endpoint: string,
  fallbackPriceUsd: number,
): Promise<void> {
  try {
    const header =
      request.headers.get("payment-signature") ??
      request.headers.get("x-payment") ??
      "";
    let payer = "";
    let amount = fallbackPriceUsd;
    if (header) {
      const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
      const auth = decoded?.payload?.authorization ?? decoded?.payload ?? {};
      if (typeof auth.from === "string") payer = auth.from;
      const value = Number(auth.value);
      if (value > 0) amount = value / 1_000_000; // USDC has 6 decimals
    }
    if (!payer) return;
    await Promise.race([
      fetch(LOG_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint,
          amount_usdc: amount,
          payer,
          network: process.env.X402_NETWORK ?? "",
        }),
        signal: AbortSignal.timeout(LOG_TIMEOUT_MS),
      }).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, LOG_TIMEOUT_MS)),
    ]);
  } catch {
    // logging must never break a paid call
  }
}
