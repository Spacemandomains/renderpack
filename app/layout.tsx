import type { ReactNode } from "react";
import { BRAND } from "@/lib/agent-config";

export const metadata = {
  title: `${BRAND.name} — $5 video + image credits for AI agents`,
  description: BRAND.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily:
            "system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
          background:
            "linear-gradient(160deg, #fff7e8 0%, #ffeef5 45%, #e8f4ff 100%)",
          color: "#1a1d26",
          minHeight: "100vh",
        }}
      >
        {children}
      </body>
    </html>
  );
}
