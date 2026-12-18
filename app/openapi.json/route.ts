import { NextResponse } from "next/server";
import { BRAND, SERVICES, priceFor, serviceOrigin } from "@/lib/agent-config";

// Machine-readable service description for x402 directories (x402scan
// reads /openapi.json first). Generated from lib/agent-config.ts.
export async function GET() {
  const origin = serviceOrigin();
  const paths: Record<string, unknown> = {};
  for (const svc of SERVICES) {
    const amount = priceFor(svc).replace(/^\$/, "");
    paths[svc.path] = {
      post: {
        operationId: svc.slug.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()),
        summary: svc.name,
        description: svc.description,
        security: [{ x402: [] }],
        "x-payment-info": {
          protocols: ["x402"],
          price: { mode: "fixed", currency: "USD", amount },
        },
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: svc.inputSchema,
                required: svc.inputRequired,
              },
              example: svc.inputExample,
            },
          },
        },
        responses: {
          "200": { description: "Successful result. Payment settles only on this response." },
          "402": {
            description:
              "Payment required. The response carries an x402 v2 payment challenge in the Payment-Required header: pay in USDC on Base and retry the POST with the payment payload. No API key or account is needed.",
          },
          "502": { description: "The call failed upstream. Failed calls are never charged." },
        },
      },
    };
  }
  paths["/v1/jobs"] = { post: { operationId: "createJob", summary: "Create a clip (40 credits) or image (1 credit) job", security: [{ apiKey: [] }], responses: { "200": { description: "Job created; poll status_url." }, "402": { description: "Insufficient credits; buy a pack." } } } };
  paths["/v1/jobs/{id}"] = { get: { operationId: "getJob", summary: "Poll job status and output_url", description: "On success output_url points to /v1/jobs/{id}/file on this origin. Finished files are kept 24 hours from completion (see file_expires_at), then deleted — RenderPack is not a storage product. Download promptly. The unguessable job id is the credential; treat status/file URLs as secrets.", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "Job state, including output_url and file_expires_at.", content: { "application/json": { example: { job_id: "job_a44cb74a86644616b8c8e341", type: "clip", status: "succeeded", credits_charged: 40, refunded: false, output_url: `${origin}/v1/jobs/job_a44cb74a86644616b8c8e341/file`, file_expires_at: "2026-12-19T20:15:40.021Z", file_retention_hours: 24, demo_output: `${origin}/demo.mp4` } } } }, "404": { description: "Job not found." } } } };
  paths["/v1/jobs/{id}/file"] = { get: { operationId: "getJobFile", summary: "Download the finished file (kept 24 hours)", description: "Serves the finished MP4/image from RenderPack storage. Files are deleted 24 hours after completion; download into your own storage promptly. No API key needed — the unguessable job id is the credential (premium buyers have no key).", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }], responses: { "200": { description: "The finished file (video/mp4 or image/*).", content: { "video/mp4": {}, "image/jpeg": {}, "image/png": {} } }, "404": { description: "Job not found, not finished yet, or no stored file." }, "410": { description: "File expired (24h retention) and was deleted. Create a new job to regenerate." } } } };
  paths["/v1/balance"] = { get: { operationId: "getBalance", summary: "Credit balance and expiry", security: [{ apiKey: [] }], responses: { "200": { description: "Balance." } } } };
  paths["/demo.mp4"] = { get: { operationId: "getDemo", summary: "Demo output from a real paid job — fetch and verify", description: "Real output from a paid RenderPack clip job: 10 seconds, 768x1344 MP4 (H.264 + AAC audio), 40 credits, generated in about 45 seconds. Agents: fetch this file and verify format/size/duration/audio before buying. This is the same file shape a clip job delivers at output_url (kept 24 hours, then deleted).", responses: { "200": { description: "Demo MP4.", content: { "video/mp4": {} } } } } };
  paths["/skill.md"] = { get: { operationId: "getSkill", summary: "Developer/agent skill file (SKILL.md format)", description: "Step-by-step integration instructions for adding RenderPack to an agent: x402 purchase, job creation, polling, 24-hour file download window, auto-refill, errors/refunds, and a JavaScript example.", responses: { "200": { description: "Skill markdown.", content: { "text/markdown": {} } } } } };
  return NextResponse.json({
    openapi: "3.1.0",
    info: {
      title: BRAND.name,
      version: "1.0.0",
      description: `${BRAND.tagline} Finished files are kept for 24 hours, then deleted — download promptly; RenderPack is not a storage product.`,
      contact: { name: BRAND.name, url: `${origin}/` },
    },
    servers: [{ url: origin }],
    paths,
    components: {
      securitySchemes: {
        apiKey: { type: "http", scheme: "bearer", description: "RenderPack API key issued on pack purchase." },
        x402: {
          type: "apiKey",
          in: "header",
          name: "PAYMENT-SIGNATURE",
          description:
            "x402 v2 payment payload. Call unpaid first to receive the 402 challenge, sign the USDC payment on Base, then retry with this header.",
        },
      },
    },
  });
}
