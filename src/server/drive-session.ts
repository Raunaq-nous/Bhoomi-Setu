import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Signs a person in to their own Google Drive. Only the sign-in passes through the server. The land file, papers and
 * photos go straight between the browser and Google, and nothing about them is stored or logged here.
 */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const SESSION_COOKIE = "bhoomi-drive";
export const STATE_COOKIE = "bhoomi-drive-state";
/** Browsers cap a cookie at 400 days. Every use sets it again. */
export const SESSION_SECONDS = 400 * 24 * 60 * 60;

export function driveConfig(env: Record<string, string | undefined> = process.env) {
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

const keyFor = (secret: string) => createHash("sha256").update(`bhoomi-drive-session:${secret}`).digest();

/** The cookie holds the long-lived Google token encrypted, so a copied cookie jar alone does not reveal it. */
export function seal(value: string, secret: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(secret), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal(sealed: string | undefined, secret: string): string | null {
  if (!sealed) return null;
  try {
    const bytes = Buffer.from(sealed, "base64url");
    const cipher = createDecipheriv("aes-256-gcm", keyFor(secret), bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
  } catch { return null; }
}

export const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");
export const randomText = () => randomBytes(32).toString("base64url");
export const cookieOptions = (request: Request, maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: new URL(request.url).protocol === "https:", path: "/api/drive", maxAge });

/** Another site must not be able to use the person's connection. */
export function isOwnPage(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (site && site !== "same-origin") return false;
  if (origin) { try { return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host")); } catch { return false; } }
  return site === "same-origin";
}

export async function askGoogle(fields: Record<string, string>, load: typeof fetch = fetch) {
  const response = await load("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields), cache: "no-store" });
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
  return { ok: response.ok, body };
}
