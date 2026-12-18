import { NextRequest } from "next/server";
import { accountForKey, type Account } from "./db";

export async function requireAccount(
  request: NextRequest,
): Promise<Account | null> {
  const header = request.headers.get("authorization") ?? "";
  const key = header.replace(/^Bearer\s+/i, "").trim();
  if (!key) return null;
  return accountForKey(key);
}
