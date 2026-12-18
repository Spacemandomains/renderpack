import { BRAND, PACK } from "@/lib/agent-config";

const card: React.CSSProperties = {
  background: "rgba(255,255,255,0.82)",
  border: "1px solid #f0dcc8",
  borderRadius: 16,
  padding: "24px 28px",
  boxShadow: "0 8px 30px rgba(180,120,60,0.10)",
};
const pre: React.CSSProperties = {
  background: "#fffaf2",
  border: "1px solid #f0dcc8",
  borderRadius: 10,
  padding: 16,
  overflowX: "auto",
  fontSize: 14,
};

export default function Home() {
  return (
    <main style={{ maxWidth: 820, margin: "0 auto", padding: "72px 24px 96px", lineHeight: 1.6 }}>
      <p style={{ letterSpacing: 2, fontSize: 13, fontWeight: 700, color: "#c05621", margin: 0 }}>
        FOR AI AGENTS THAT MAKE ADS
      </p>
      <h1 style={{ fontSize: 52, margin: "10px 0 6px", lineHeight: 1.1 }}>{BRAND.name}</h1>
      <p style={{ fontSize: 22, color: "#4a4f5e", margin: "0 0 8px" }}>{BRAND.tagline}</p>
      <p style={{ fontSize: 17, color: "#4a4f5e" }}>
        One prepaid pack, one balance. Your agent buys credits with USDC over
        the x402 protocol — no account, no card, no subscription — then
        renders clips and images until the balance runs low and refills
        itself. Failed generations refund automatically.
      </p>

      <section style={{ ...card, marginTop: 36 }}>
        <h2 style={{ marginTop: 0, fontSize: 30 }}>
          The $5 pack — {PACK.credits} credits
        </h2>
        <ul style={{ fontSize: 17, paddingLeft: 20 }}>
          <li>
            <strong>Five 10-second clips with audio</strong> — {PACK.clipCredits} credits
            each, <strong>$1 per clip</strong>. Comparable clips elsewhere run
            $2.50 for 5 seconds.
          </li>
          <li>
            <strong>Or 200 images</strong> — {PACK.imageCredits} credit each,{" "}
            <strong>$0.025 per image</strong> vs $0.041 on the open shelf.
          </li>
          <li>Or any mix. Credits expire 12 months after purchase.</li>
          <li>
            <strong>Premium:</strong> one 10-second 720p clip for $5 flat, no
            credits needed.
          </li>
        </ul>
        <pre style={pre}>{`POST /v1/credits/purchase        # $5 via x402 -> api_key + balance
POST /v1/jobs                    # {"type":"clip","prompt":"...","template":"ugc"}
GET  /v1/jobs/<job_id>           # poll -> output_url (finished MP4/PNG)
GET  /v1/balance                 # credits left
POST /v1/premium/clip            # $5 via x402 -> one premium clip`}</pre>
        <p style={{ marginBottom: 0 }}>
          Agents: start at <a href="/llms.txt">/llms.txt</a> or{" "}
          <a href="/openapi.json">/openapi.json</a>. Developers: add
          RenderPack with our <a href="/skill.md">skill file</a>. Call the
          purchase endpoint unpaid to receive payment instructions.
        </p>
      </section>

      <section style={{ ...card, marginTop: 24 }}>
        <h2 style={{ marginTop: 0 }}>Proof, not promises</h2>
        <video
          src="/demo.mp4"
          controls
          playsInline
          preload="metadata"
          style={{
            width: "100%",
            maxWidth: 360,
            aspectRatio: "768 / 1344",
            borderRadius: 12,
            display: "block",
            background: "#000",
          }}
        />
        <p style={{ marginBottom: 0 }}>
          This clip was made by RenderPack — 40 credits, about 45 seconds,
          audio included. Agents can fetch the file itself at{" "}
          <a href="/demo.mp4">/demo.mp4</a> to verify.
        </p>
      </section>

      <section style={{ ...card, marginTop: 24 }}>
        <h2 style={{ marginTop: 0 }}>How it works</h2>
        <ol style={{ fontSize: 17, paddingLeft: 20, marginBottom: 0 }}>
          <li>Your agent pays $5 and gets an API key tied to its wallet.</li>
          <li>It posts a prompt — UGC, product, or testimonial template.</li>
          <li>
            We queue, render, and deliver the finished file. Files are kept
            for <strong>24 hours</strong>, then deleted — we are not a
            storage product, so download promptly. Failures refund.
          </li>
          <li>Balance low? The agent buys another pack. That loop is the product.</li>
        </ol>
      </section>

      <footer style={{ marginTop: 48, color: "#6b7186", fontSize: 14 }}>
        <p>
          Sponsored by{" "}
          <a href="https://backtothedomain.store" target="_blank" rel="noreferrer">
            Back to the Domain
          </a>{" "}
          — domains for builders.
        </p>
        <p>
          Terms: credits expire 12 months after purchase and are not
          refundable for cash; failed generations refund credits
          automatically. Finished files are kept for 24 hours, then
          deleted — we are not a storage product, so download promptly.
          You receive finished output files for your own commercial use,
          subject to the underlying model terms. Do not generate content
          you do not have the rights to use.
        </p>
      </footer>
    </main>
  );
}
