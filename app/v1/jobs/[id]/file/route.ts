import { NextRequest, NextResponse } from "next/server";
import { getJob, getJobFile } from "@/lib/db";

// GET /v1/jobs/<id>/file — download the finished MP4/image.
//
// Auth: the unguessable job id (96 bits of randomness) is the credential,
// same trust model as the status URL. Bearer-key auth was rejected
// because premium-clip buyers pay via x402 and have no API key; requiring
// one would break their delivery. Anyone holding the job id can fetch
// the file for 24 hours — treat status/file URLs as secrets.
//
// Retention: files are kept 24 hours from completion, then deleted.
// We are not a storage product; download promptly. Expired = 410 Gone.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) {
    return NextResponse.json({ error: "job not found" }, { status: 404 });
  }
  const file = await getJobFile(id);
  if (file.state === "expired") {
    return NextResponse.json(
      {
        error:
          "file expired and was deleted. RenderPack keeps finished files " +
          "for 24 hours only — we are not a storage product. " +
          "Create a new job to regenerate it.",
        file_expires_at: file.expiresAt,
      },
      { status: 410 },
    );
  }
  if (file.state === "missing") {
    return NextResponse.json(
      {
        error:
          job.status === "succeeded"
            ? "no stored file for this job; use output_url from the status URL (temporary upstream link, expires within ~1 hour)"
            : `job is ${job.status}; poll the status URL until it succeeds`,
        status: job.status,
      },
      { status: 404 },
    );
  }
  const ext =
    file.contentType === "video/mp4"
      ? "mp4"
      : file.contentType === "image/png"
        ? "png"
        : file.contentType === "image/jpeg"
          ? "jpg"
          : file.contentType === "image/webp"
            ? "webp"
            : "bin";
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.bytes.length),
      "Content-Disposition": `inline; filename="renderpack-${id}.${ext}"`,
      "Cache-Control": "private, max-age=3600",
      "X-File-Expires-At": file.expiresAt,
    },
  });
}
