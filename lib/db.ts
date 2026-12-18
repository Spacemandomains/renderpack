import { createHash, createHmac, randomUUID } from "crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { PACK } from "./agent-config";

// ============================================================================
// CREDITS LEDGER — Neon Postgres (same pattern as verdictx-console).
//
// Accounts are keyed to the payer wallet. The API key is derived
// deterministically (HMAC of wallet under API_KEY_SECRET) so a repeat
// purchase re-issues the same key; only its SHA-256 hash is stored.
// Purchases are idempotent on the x402 authorization nonce: a retried
// paid request returns the same key/balance and never double-credits.
// Jobs hold credits at creation (atomic balance check) and refund
// automatically on generation failure — net effect: deduct on success,
// never charged twice, never overspend.
// If DATABASE_URL is unset, an in-memory store is used (dev only —
// balances would not survive a restart; production must set DATABASE_URL).
// ============================================================================

export interface Account {
  wallet: string;
  balance: number;
  expires_at: string;
}

export interface Job {
  id: string;
  wallet: string | null;
  type: "clip" | "image" | "premium";
  prompt: string;
  aspect_ratio: string;
  status: "processing" | "succeeded" | "failed";
  credits: number;
  prediction_id: string | null;
  output_url: string | null;
  error: string | null;
  refunded: boolean;
  created_at: string;
}

type Sql = NeonQueryFunction<false, false>;
let sqlPromise: Promise<Sql | null> | null = null;

async function getSql(): Promise<Sql | null> {
  if (!process.env.DATABASE_URL) return null;
  if (!sqlPromise) {
    sqlPromise = (async () => {
      const sql = neon(process.env.DATABASE_URL as string);
      await sql`CREATE TABLE IF NOT EXISTS renderpack_accounts (
        wallet TEXT PRIMARY KEY,
        api_key_hash TEXT NOT NULL UNIQUE,
        balance INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS renderpack_purchases (
        nonce TEXT PRIMARY KEY,
        wallet TEXT NOT NULL,
        credits INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS renderpack_jobs (
        id TEXT PRIMARY KEY,
        wallet TEXT NULL,
        type TEXT NOT NULL,
        prompt TEXT NOT NULL,
        aspect_ratio TEXT NOT NULL DEFAULT '9:16',
        status TEXT NOT NULL DEFAULT 'processing',
        credits INTEGER NOT NULL DEFAULT 0,
        prediction_id TEXT NULL,
        output_url TEXT NULL,
        error TEXT NULL,
        refunded BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      await sql`CREATE TABLE IF NOT EXISTS renderpack_ledger (
        id BIGSERIAL PRIMARY KEY,
        wallet TEXT NOT NULL,
        delta INTEGER NOT NULL,
        reason TEXT NOT NULL,
        ref TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now())`;
      return sql;
    })().catch((err) => {
      sqlPromise = null;
      throw err;
    });
  }
  return sqlPromise;
}

export function dbConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

// ---- API keys -------------------------------------------------------------
export function apiKeyFor(wallet: string): string {
  const secret = process.env.API_KEY_SECRET ?? "renderpack-dev-secret-change-me";
  const mac = createHmac("sha256", secret)
    .update(wallet.toLowerCase())
    .digest("hex")
    .slice(0, 40);
  return `rp_live_${mac}`;
}
function keyHash(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

// ---- In-memory fallback (dev only) ---------------------------------------
const memAccounts = new Map<string, Account & { hash: string }>();
const memPurchases = new Set<string>();
const memJobs = new Map<string, Job>();

function expiryFromNow(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + PACK.expiryMonths);
  return d.toISOString();
}

/** Credit a pack purchase. Idempotent on nonce. Returns account + key. */
export async function creditPurchase(
  walletRaw: string,
  nonce: string,
): Promise<{ account: Account; apiKey: string; duplicate: boolean }> {
  const wallet = walletRaw.toLowerCase();
  const apiKey = apiKeyFor(wallet);
  const hash = keyHash(apiKey);
  const expires = expiryFromNow();
  const sql = await getSql();
  if (!sql) {
    if (memPurchases.has(nonce)) {
      const a = memAccounts.get(wallet)!;
      return { account: a, apiKey, duplicate: true };
    }
    memPurchases.add(nonce);
    const existing = memAccounts.get(wallet);
    const account = {
      wallet,
      hash,
      balance: (existing?.balance ?? 0) + PACK.credits,
      expires_at: expires,
    };
    memAccounts.set(wallet, account);
    return { account, apiKey, duplicate: false };
  }
  const inserted = (await sql`
    INSERT INTO renderpack_purchases (nonce, wallet, credits)
    VALUES (${nonce}, ${wallet}, ${PACK.credits})
    ON CONFLICT (nonce) DO NOTHING RETURNING nonce`) as unknown[];
  if (!inserted.length) {
    const rows = (await sql`
      SELECT wallet, balance, expires_at FROM renderpack_accounts
      WHERE wallet = ${wallet}`) as Array<Record<string, unknown>>;
    const r = rows[0];
    return {
      account: {
        wallet,
        balance: Number(r?.balance ?? 0),
        expires_at: new Date(r?.expires_at as string).toISOString(),
      },
      apiKey,
      duplicate: true,
    };
  }
  const rows = (await sql`
    INSERT INTO renderpack_accounts (wallet, api_key_hash, balance, expires_at)
    VALUES (${wallet}, ${hash}, ${PACK.credits}, ${expires})
    ON CONFLICT (wallet) DO UPDATE
      SET balance = renderpack_accounts.balance + ${PACK.credits},
          expires_at = ${expires}
    RETURNING wallet, balance, expires_at`) as Array<Record<string, unknown>>;
  await sql`INSERT INTO renderpack_ledger (wallet, delta, reason, ref)
    VALUES (${wallet}, ${PACK.credits}, 'pack_purchase', ${nonce})`;
  const r = rows[0];
  return {
    account: {
      wallet,
      balance: Number(r.balance),
      expires_at: new Date(r.expires_at as string).toISOString(),
    },
    apiKey,
    duplicate: false,
  };
}

export async function accountForKey(apiKey: string): Promise<Account | null> {
  const hash = keyHash(apiKey);
  const sql = await getSql();
  if (!sql) {
    for (const a of memAccounts.values()) if (a.hash === hash) return a;
    return null;
  }
  const rows = (await sql`
    SELECT wallet, balance, expires_at FROM renderpack_accounts
    WHERE api_key_hash = ${hash}`) as Array<Record<string, unknown>>;
  if (!rows.length) return null;
  const r = rows[0];
  return {
    wallet: String(r.wallet),
    balance: Number(r.balance),
    expires_at: new Date(r.expires_at as string).toISOString(),
  };
}

/** Atomically hold credits. Returns new balance, or null if insufficient/expired. */
export async function holdCredits(
  wallet: string,
  amount: number,
  ref: string,
): Promise<number | null> {
  const sql = await getSql();
  if (!sql) {
    const a = memAccounts.get(wallet);
    if (!a || a.balance < amount || Date.parse(a.expires_at) < Date.now())
      return null;
    a.balance -= amount;
    return a.balance;
  }
  const rows = (await sql`
    UPDATE renderpack_accounts SET balance = balance - ${amount}
    WHERE wallet = ${wallet} AND balance >= ${amount} AND expires_at > now()
    RETURNING balance`) as Array<Record<string, unknown>>;
  if (!rows.length) return null;
  await sql`INSERT INTO renderpack_ledger (wallet, delta, reason, ref)
    VALUES (${wallet}, ${-amount}, 'job_hold', ${ref})`;
  return Number(rows[0].balance);
}

export async function refundCredits(
  wallet: string,
  amount: number,
  ref: string,
): Promise<void> {
  if (amount <= 0) return;
  const sql = await getSql();
  if (!sql) {
    const a = memAccounts.get(wallet);
    if (a) a.balance += amount;
    return;
  }
  await sql`UPDATE renderpack_accounts SET balance = balance + ${amount}
    WHERE wallet = ${wallet}`;
  await sql`INSERT INTO renderpack_ledger (wallet, delta, reason, ref)
    VALUES (${wallet}, ${amount}, 'job_refund', ${ref})`;
}

// ---- Jobs -----------------------------------------------------------------
export function newJobId(): string {
  return `job_${randomUUID().replace(/-/g, "").slice(0, 24)}`;
}

export async function saveJob(job: Job): Promise<void> {
  const sql = await getSql();
  if (!sql) {
    memJobs.set(job.id, job);
    return;
  }
  await sql`
    INSERT INTO renderpack_jobs
      (id, wallet, type, prompt, aspect_ratio, status, credits, prediction_id)
    VALUES (${job.id}, ${job.wallet}, ${job.type}, ${job.prompt},
            ${job.aspect_ratio}, ${job.status}, ${job.credits}, ${job.prediction_id})
    ON CONFLICT (id) DO NOTHING`;
}

export async function getJob(id: string): Promise<Job | null> {
  const sql = await getSql();
  if (!sql) return memJobs.get(id) ?? null;
  const rows = (await sql`
    SELECT * FROM renderpack_jobs WHERE id = ${id}`) as Array<
    Record<string, unknown>
  >;
  if (!rows.length) return null;
  return rowToJob(rows[0]);
}

export async function updateJob(
  id: string,
  patch: Partial<Pick<Job, "status" | "output_url" | "error" | "refunded" | "prediction_id">>,
): Promise<void> {
  const sql = await getSql();
  if (!sql) {
    const j = memJobs.get(id);
    if (j) Object.assign(j, patch);
    return;
  }
  await sql`
    UPDATE renderpack_jobs SET
      status = COALESCE(${patch.status ?? null}, status),
      output_url = COALESCE(${patch.output_url ?? null}, output_url),
      error = COALESCE(${patch.error ?? null}, error),
      prediction_id = COALESCE(${patch.prediction_id ?? null}, prediction_id),
      refunded = ${patch.refunded ?? false} OR refunded,
      updated_at = now()
    WHERE id = ${id}`;
}

function rowToJob(r: Record<string, unknown>): Job {
  return {
    id: String(r.id),
    wallet: (r.wallet as string | null) ?? null,
    type: r.type as Job["type"],
    prompt: String(r.prompt),
    aspect_ratio: String(r.aspect_ratio),
    status: r.status as Job["status"],
    credits: Number(r.credits),
    prediction_id: (r.prediction_id as string | null) ?? null,
    output_url: (r.output_url as string | null) ?? null,
    error: (r.error as string | null) ?? null,
    refunded: Boolean(r.refunded),
    created_at: new Date(r.created_at as string).toISOString(),
  };
}
