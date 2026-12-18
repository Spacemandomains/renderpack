// RenderPack — prepaid video + image credits for AI agents.
// Duplicated from Spacemandomains/x402-agent-template (Dec 18, 2026).
//
// One $5 pack = 200 credits. A 10s clip costs 40 credits (five clips per
// pack, $1/clip vs vAPI Kling $2.50 per 5s clip); an image costs 1 credit
// (200 images per pack, $0.025/image vs BlockRun $0.041/image).
// Premium: one 10s Seedance 720p clip as its own $5 x402 endpoint —
// cleaner than draining a whole 200-credit balance for one render, and it
// gives Bazaar a second shelf item. Credits expire 12 months after purchase.

export interface ServiceDef {
  slug: string;
  /** Full URL path of the paid endpoint */
  path: string;
  name: string;
  /** <=440 chars (CDP verify limit). Formula: what + price math + how. */
  description: string;
  /** Bazaar serviceName, max 32 printable-ASCII chars */
  serviceName: string;
  /** Bazaar search tags: max 5, each max 32 chars */
  tags: string[];
  priceEnv: string;
  defaultPrice: string;
  inputExample: Record<string, unknown>;
  inputSchema: Record<string, { type: string; description: string }>;
  inputRequired: string[];
  outputExample: Record<string, unknown>;
}

export const PACK = {
  priceUsd: 5,
  credits: 200,
  clipCredits: 40,
  imageCredits: 1,
  expiryMonths: 12,
};

export const SERVICES: ServiceDef[] = [
  {
    slug: "credits-purchase",
    path: "/v1/credits/purchase",
    name: "RenderPack Credits — $5 pack",
    description:
      "Prepaid video and image generation credits for AI agents. $5 buys 200 credits: five 10-second clips with audio (40 credits each) or 200 images (1 credit each), any mix. POST to buy, get an API key tied to your wallet, then create jobs and poll for finished files. Failed generations refund credits automatically. Credits expire 12 months after purchase.",
    serviceName: "RenderPack Video Image Credits",
    tags: ["video generation", "image generation", "ai video credits", "ugc clips", "ad creative"],
    priceEnv: "PRICE_CREDITS_PURCHASE",
    defaultPrice: "$5.00",
    inputExample: {},
    inputSchema: {},
    inputRequired: [],
    outputExample: {
      api_key: "rp_live_...",
      wallet: "0xYourWallet",
      credits_added: 200,
      balance: 200,
      expires_at: "2027-12-18T00:00:00.000Z",
      next: "POST /v1/jobs with Authorization: Bearer <api_key>",
    },
  },
  {
    slug: "premium-clip",
    path: "/v1/premium/clip",
    name: "RenderPack Premium Clip — $5",
    description:
      "One premium 10-second 720p video clip with native audio for ads and UGC, generated from your prompt. $5 flat via x402, no account or API key needed. Returns a job id immediately; poll the status URL for the finished MP4. If generation fails you are never charged. For volume, the $5 credits pack gives five standard clips or 200 images.",
    serviceName: "RenderPack Premium Video Clip",
    tags: ["video generation", "premium video clip", "seedance video", "ugc clips", "ad creative"],
    priceEnv: "PRICE_PREMIUM_CLIP",
    defaultPrice: "$5.00",
    inputExample: {
      prompt: "A founder unboxes a product on a kitchen counter, morning light, handheld UGC style, says this changed my mornings",
      aspect_ratio: "9:16",
    },
    inputSchema: {
      prompt: { type: "string", description: "What happens in the clip: subject, action, setting, camera, any spoken line." },
      aspect_ratio: { type: "string", description: "16:9, 9:16, 1:1, 4:3, 3:4 or 21:9. Default 9:16." },
    },
    inputRequired: ["prompt"],
    outputExample: {
      job_id: "job_...",
      status: "processing",
      status_url: "https://renderpack.vercel.app/v1/jobs/job_...",
      poll_after_seconds: 20,
    },
  },
];

export function getService(slug: string): ServiceDef {
  const svc = SERVICES.find((s) => s.slug === slug);
  if (!svc) throw new Error(`Unknown service slug in agent-config: ${slug}`);
  return svc;
}

export function priceFor(svc: ServiceDef): string {
  return process.env[svc.priceEnv] ?? svc.defaultPrice;
}

export function serviceOrigin(): string {
  return (process.env.SERVICE_ORIGIN ?? "https://renderpack.vercel.app").replace(/\/$/, "");
}

export const BRAND = {
  name: process.env.SERVICE_NAME ?? "RenderPack",
  tagline:
    process.env.SERVICE_TAGLINE ??
    "Prepaid video + image credits for AI agents. $5 = five 10-second clips or 200 images.",
};
