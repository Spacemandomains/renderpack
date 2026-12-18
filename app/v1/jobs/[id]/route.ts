import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/db";
import { jobView, refreshJob } from "@/lib/jobs";

// GET /v1/jobs/<id> — poll for the finished file. Job ids are
// unguessable; no key needed so status URLs can be shared with the
// buyer's own pipeline. Failed jobs show refunded: true.
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const job = await getJob(id);
  if (!job) {
    return NextResponse.json({ error: "job not found" }, { status: 404 });
  }
  const fresh = await refreshJob(job);
  return NextResponse.json({
    ...jobView(fresh),
    ...(fresh.status === "processing" ? { poll_after_seconds: 15 } : {}),
  });
}
