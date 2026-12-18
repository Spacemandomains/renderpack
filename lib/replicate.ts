// Generation backend. Customers receive finished output files only —
// never access to the underlying models or this account. The workflow
// (templates, queue, delivery, failure refunds) is the product.
//
// Models (prices verified on model pages Dec 18, 2026):
//   clip    minimax/h3-lite      10s 768P, $0.02/sec  -> $0.20 cost, 40 credits
//   image   prunaai/p-image-2    1MP quality          -> ~$0.004-0.008, 1 credit
//   premium bytedance/seedance-2.5 10s 720p, $0.2312/sec -> $2.31 cost, $5 flat

const API = "https://api.replicate.com/v1";

export function replicateConfigured(): boolean {
  return Boolean(process.env.REPLICATE_API_TOKEN);
}

export type JobType = "clip" | "image" | "premium";

function modelInput(type: JobType, prompt: string, aspectRatio: string) {
  switch (type) {
    case "clip":
      return {
        model: "minimax/h3-lite",
        input: { prompt, duration: 10, resolution: "768P", ratio: aspectRatio },
      };
    case "premium":
      return {
        model: "bytedance/seedance-2.5",
        input: { prompt, duration: 10, resolution: "720p", aspect_ratio: aspectRatio },
      };
    case "image":
      return {
        model: "prunaai/p-image-2",
        input: { prompt, mode: "quality", aspect_ratio: aspectRatio, megapixels: 1 },
      };
  }
}

/** Start an async prediction. Returns prediction id, or throws. */
export async function startPrediction(
  type: JobType,
  prompt: string,
  aspectRatio: string,
): Promise<string> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error("generation backend not configured");
  const { model, input } = modelInput(type, prompt, aspectRatio);
  const res = await fetch(`${API}/models/${model}/predictions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ input }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    throw new Error(`generation start failed (${res.status})`);
  }
  const data = (await res.json()) as { id?: string };
  if (!data.id) throw new Error("generation start returned no id");
  return data.id;
}

export interface PredictionState {
  status: "processing" | "succeeded" | "failed";
  outputUrl: string | null;
  error: string | null;
}

export async function checkPrediction(id: string): Promise<PredictionState> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error("generation backend not configured");
  const res = await fetch(`${API}/predictions/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`generation status failed (${res.status})`);
  const data = (await res.json()) as {
    status?: string;
    output?: unknown;
    error?: string | null;
  };
  if (data.status === "succeeded") {
    const out = data.output;
    const url =
      typeof out === "string"
        ? out
        : Array.isArray(out) && typeof out[0] === "string"
          ? out[0]
          : null;
    return url
      ? { status: "succeeded", outputUrl: url, error: null }
      : { status: "failed", outputUrl: null, error: "generation produced no file" };
  }
  if (data.status === "failed" || data.status === "canceled") {
    return {
      status: "failed",
      outputUrl: null,
      error: data.error ?? "generation failed",
    };
  }
  return { status: "processing", outputUrl: null, error: null };
}
