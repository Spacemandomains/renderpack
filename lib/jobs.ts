import { NextRequest, NextResponse } from "next/server";
import { PACK, serviceOrigin } from "./agent-config";
import {
  cleanupExpiredFiles,
  FILE_RETENTION_HOURS,
  getJob,
  holdCredits,
  newJobId,
  refundCredits,
  saveJob,
  storeJobFile,
  updateJob,
  type Job,
} from "./db";
import { checkPrediction, startPrediction, type JobType } from "./replicate";

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
// Per-model ratios (verified Dec 18, 2026): image model rejects 21:9
// with 422; clip model accepts it. Unsupported ratios fall back to a
// default instead of failing the job.
export const ASPECT_RATIOS_BY_TYPE: Record<string, string[]> = {
  clip: ASPECT_RATIOS,
  premium: ASPECT_RATIOS,
  image: ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3"],
};

// Ad/UGC workflow templates: the buyer sends a plain prompt, we shape it
// into a generation-ready brief. This templating + queue + delivery +
// refund layer is the product customers buy.
const TEMPLATES: Record<string, (prompt: string) => string> = {
  ugc: (p) =>
    `Authentic user-generated content style, handheld phone camera, natural light, real person speaking to camera. ${p}`,
  product: (p) =>
    `Clean product advertisement, studio lighting, slow push-in, premium commercial look, no text overlays. ${p}`,
  testimonial: (p) =>
    `Customer testimonial, medium close-up, eye-level camera, warm natural background, sincere delivery. ${p}`,
  raw: (p) => p,
};

export function shapePrompt(template: unknown, prompt: string): string {
  const t = typeof template === "string" ? TEMPLATES[template] : undefined;
  return (t ?? TEMPLATES.ugc)(prompt);
}

export function creditsFor(type: JobType): number {
  return type === "clip" ? PACK.clipCredits : type === "image" ? PACK.imageCredits : 0;
}

export function jobView(job: Job) {
  // Stored files are served by RenderPack for 24 hours; the raw upstream
  // URL (expires ~1 hour) is only ever returned as a fallback if storing
  // the file failed, and then with an explicit warning.
  const stored = Boolean(job.file_expires_at);
  return {
    job_id: job.id,
    type: job.type,
    status: job.status,
    credits_charged: job.status === "failed" ? 0 : job.credits,
    refunded: job.refunded,
    output_url: stored
      ? `${serviceOrigin()}/v1/jobs/${job.id}/file`
      : job.output_url,
    file_expires_at: job.file_expires_at,
    file_retention_hours: FILE_RETENTION_HOURS,
    ...(job.status === "succeeded" && !stored && job.output_url
      ? {
          warning:
            "output_url is a temporary upstream link that expires within ~1 hour; download immediately.",
        }
      : {}),
    error: job.error,
    status_url: `${serviceOrigin()}/v1/jobs/${job.id}`,
    created_at: job.created_at,
  };
}

/**
 * Create a job. For credit jobs the hold is taken first and refunded if
 * the generation cannot start or later fails. Premium jobs are paid via
 * x402 by the route wrapper (settles only on 2xx), so a start failure
 * returns 502 and the buyer is never charged.
 */
export async function createJob(opts: {
  type: JobType;
  prompt: string;
  aspectRatio: string;
  wallet: string | null;
}): Promise<{ job: Job; balance: number | null } | { error: NextResponse }> {
  await cleanupExpiredFiles(); // opportunistic 24h-retention sweep
  const credits = creditsFor(opts.type);
  const id = newJobId();
  let balance: number | null = null;
  if (credits > 0) {
    if (!opts.wallet) {
      return { error: NextResponse.json({ error: "API key required" }, { status: 401 }) };
    }
    balance = await holdCredits(opts.wallet, credits, id);
    if (balance === null) {
      return {
        error: NextResponse.json(
          {
            error: "insufficient credits or credits expired",
            credits_needed: credits,
            buy: `POST ${serviceOrigin()}/v1/credits/purchase ($5 = ${PACK.credits} credits)`,
          },
          { status: 402 },
        ),
      };
    }
  }
  let predictionId: string;
  try {
    predictionId = await startPrediction(opts.type, opts.prompt, opts.aspectRatio);
  } catch (err) {
    if (credits > 0 && opts.wallet) await refundCredits(opts.wallet, credits, id);
    return {
      error: NextResponse.json(
        { error: "generation could not start; you were not charged", detail: String(err) },
        { status: 502 },
      ),
    };
  }
  const job: Job = {
    id,
    wallet: opts.wallet,
    type: opts.type,
    prompt: opts.prompt,
    aspect_ratio: opts.aspectRatio,
    status: "processing",
    credits,
    prediction_id: predictionId,
    output_url: null,
    error: null,
    refunded: false,
    created_at: new Date().toISOString(),
    file_content_type: null,
    file_expires_at: null,
  };
  await saveJob(job);
  return { job, balance };
}

/**
 * Download a finished file from the upstream URL and store it in Neon
 * (24h retention). Upstream URLs expire after ~1 hour, so this copy is
 * what buyers actually download. Throws on any failure; caller falls
 * back to the upstream URL. Premium and credit jobs share this path.
 */
async function downloadAndStore(job: Job, upstreamUrl: string): Promise<{
  contentType: string;
  expiresAt: string;
}> {
  const res = await fetch(upstreamUrl, {
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`file download failed (${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!bytes.length) throw new Error("file download was empty");
  if (bytes.length > 50 * 1024 * 1024) {
    throw new Error(`file too large to store (${bytes.length} bytes)`);
  }
  const headerType = (res.headers.get("content-type") ?? "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  const contentType =
    headerType.startsWith("video/") || headerType.startsWith("image/")
      ? headerType
      : job.type === "image"
        ? "image/jpeg"
        : "video/mp4";
  const expiresAt = await storeJobFile(job.id, bytes, contentType);
  return { contentType, expiresAt };
}

/** Poll upstream once and settle the job (refund on failure, exactly once). */
export async function refreshJob(job: Job): Promise<Job> {
  await cleanupExpiredFiles(); // opportunistic 24h-retention sweep
  if (job.status !== "processing" || !job.prediction_id) return job;
  let state;
  try {
    state = await checkPrediction(job.prediction_id);
  } catch {
    return job; // transient: stay processing, next poll retries
  }
  if (state.status === "processing") return job;
  if (state.status === "succeeded") {
    // Copy the file into Neon before marking success. If storing fails,
    // the job still succeeds with the upstream URL as a ~1h fallback —
    // never lose a paid job, never refund a succeeded one.
    let stored: { contentType: string; expiresAt: string } | null = null;
    if (state.outputUrl) {
      try {
        stored = await downloadAndStore(job, state.outputUrl);
      } catch (err) {
        console.error(
          `renderpack: storing finished file failed for ${job.id}; ` +
            `falling back to upstream URL`,
          err,
        );
      }
    }
    const fileUrl = `${serviceOrigin()}/v1/jobs/${job.id}/file`;
    await updateJob(job.id, {
      status: "succeeded",
      output_url: stored ? fileUrl : state.outputUrl,
    });
    return {
      ...job,
      status: "succeeded",
      output_url: stored ? fileUrl : state.outputUrl,
      file_content_type: stored?.contentType ?? null,
      file_expires_at: stored?.expiresAt ?? null,
    };
  }
  // Failed: refund held credits exactly once (guarded by refunded flag).
  const fresh = (await getJob(job.id)) ?? job;
  if (fresh.credits > 0 && fresh.wallet && !fresh.refunded) {
    await refundCredits(fresh.wallet, fresh.credits, fresh.id);
  }
  await updateJob(job.id, { status: "failed", error: state.error, refunded: true });
  return { ...job, status: "failed", error: state.error, refunded: true };
}

/** Payer wallet + authorization nonce from the x402 payment header. */
export function paymentInfo(request: NextRequest): {
  payer: string | null;
  nonce: string | null;
} {
  try {
    const header =
      request.headers.get("payment-signature") ??
      request.headers.get("x-payment");
    if (!header) return { payer: null, nonce: null };
    const decoded = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
    const auth = decoded?.payload?.authorization ?? decoded?.payload ?? {};
    return {
      payer: typeof auth.from === "string" ? auth.from : null,
      nonce: typeof auth.nonce === "string" ? auth.nonce : null,
    };
  } catch {
    return { payer: null, nonce: null };
  }
}
