import { NextRequest, NextResponse } from "next/server";
import { withX402, x402ResourceServer } from "@x402/next";
import { HTTPFacilitatorClient } from "@x402/core/server";
import type { Network } from "@x402/core/types";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import {
  bazaarResourceServerExtension,
  declareDiscoveryExtension,
} from "@x402/extensions/bazaar";
import { createFacilitatorConfig } from "@coinbase/x402";
import { getService, priceFor, type ServiceDef } from "./agent-config";

// ============================================================================
// PAYMENT FACTORY — you normally never edit this file.
//
// paidRoute(slug, handler) wraps any JSON handler with the x402 paywall:
//   - No PAY_TO_ADDRESS set  -> free mode (handler runs unpaid, for testing)
//   - PAY_TO_ADDRESS set     -> unpaid calls get HTTP 402 with payment
//                               instructions; paid calls run and settle
//                               ONLY on a 2xx success (return 502 from your
//                               handler on failure and the buyer is never
//                               charged — see the example services).
//   - Bazaar discovery extension is declared on every route, so Coinbase
//     Bazaar and Agentic Market can auto-index the service after its
//     first settled payment.
//
// Facilitator choice (automatic):
//   - CDP_API_KEY_ID + CDP_API_KEY_SECRET set -> Coinbase CDP facilitator
//     (required for Bazaar cataloging).
//   - Otherwise FACILITATOR_URL (default: public testnet facilitator;
//     for mainnet without CDP keys, PayAI's public facilitator works:
//     https://facilitator.payai.network).
// ============================================================================

const payTo = process.env.PAY_TO_ADDRESS as `0x${string}` | undefined;
const network = (process.env.X402_NETWORK ?? "eip155:84532") as Network;
const facilitatorUrl =
  process.env.FACILITATOR_URL ?? "https://x402.org/facilitator";

const useCdp = Boolean(
  process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET,
);
const facilitatorClient = useCdp
  ? new HTTPFacilitatorClient(createFacilitatorConfig())
  : new HTTPFacilitatorClient({ url: facilitatorUrl });

const resourceServer = new x402ResourceServer(facilitatorClient)
  .register(network, new ExactEvmScheme())
  .registerExtension(bazaarResourceServerExtension);

export type JsonHandler = (request: NextRequest) => Promise<NextResponse>;

/** Parse a JSON body or return a 400 response. Use inside your services. */
export async function readJson(
  request: NextRequest,
): Promise<{ body: Record<string, unknown> } | { error: NextResponse }> {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    return { body };
  } catch {
    return {
      error: NextResponse.json(
        { error: "Body must be JSON" },
        { status: 400 },
      ),
    };
  }
}

/** Failure response that is NEVER charged (402 paywall settles on 2xx only). */
export function fail(message: string): NextResponse {
  return NextResponse.json({ error: message }, { status: 502 });
}

function routesFor(svc: ServiceDef) {
  return {
    [svc.path]: {
      accepts: {
        scheme: "exact" as const,
        payTo: payTo as `0x${string}`,
        price: priceFor(svc),
        network,
      },
      description: svc.description,
      // Bazaar discovery: serviceName (<=32 chars) + search tags from day
      // one, or the catalog has nothing to match buyer queries against.
      serviceName: svc.serviceName,
      tags: svc.tags,
      mimeType: "application/json",
      extensions: declareDiscoveryExtension({
        input: svc.inputExample,
        inputSchema: {
          properties: svc.inputSchema,
          required: svc.inputRequired,
        },
        bodyType: "json" as const,
        output: { example: svc.outputExample },
      }),
    },
  };
}

/**
 * Turn a plain JSON handler into a paid endpoint for the given service slug.
 * Usage in app/api/<slug>/route.ts:
 *   export const { POST, GET } = paidRoute("my-service", myHandler);
 */
export function paidRoute(slug: string, handler: JsonHandler) {
  const svc = getService(slug);
  if (!payTo) return { POST: handler, GET: hint };
  const routes = routesFor(svc);
  return {
    POST: withX402(handler, routes, resourceServer),
    // Directory probers (x402scan, x402dash) often probe with GET/HEAD.
    // An unpaid GET returns the same 402 challenge; a paid GET reaches the
    // hint and is NOT charged (405 is not a success status).
    GET: withX402(hint, routes, resourceServer),
  };
}

async function hint(): Promise<NextResponse> {
  return NextResponse.json(
    {
      error:
        "Use POST. An unpaid POST returns the x402 payment challenge for this endpoint.",
    },
    { status: 405 },
  );
}
