import { NextResponse, type NextRequest } from "next/server";
import { askGoogle, cookieOptions, DRIVE_SCOPE, driveConfig, seal, SESSION_COOKIE, SESSION_SECONDS, STATE_COOKIE, unseal } from "@/server/drive-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const back = (result: string) => {
    const response = NextResponse.redirect(new URL(`/land?drive=${result}`, request.nextUrl.origin));
    response.cookies.set(STATE_COOKIE, "", cookieOptions(request, 0));
    return response;
  };
  const config = driveConfig();
  if (!config) return back("off");
  const kept = unseal(request.cookies.get(STATE_COOKIE)?.value, config.secret);
  const { state, verifier } = kept ? (JSON.parse(kept) as { state: string; verifier: string }) : { state: "", verifier: "" };
  const code = request.nextUrl.searchParams.get("code");
  if (!code || !state || request.nextUrl.searchParams.get("state") !== state) return back("failed");
  const { ok, body } = await askGoogle({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: config.id, client_secret: config.secret, redirect_uri: `${request.nextUrl.origin}/api/drive/callback` }).catch(() => ({ ok: false, body: {} as Awaited<ReturnType<typeof askGoogle>>["body"] }));
  if (!ok || !body.refresh_token) return back("failed");
  // Google lets a person untick a permission on its own page.
  if (!body.scope?.split(" ").includes(DRIVE_SCOPE)) return back("denied");
  const response = back("connected");
  response.cookies.set(SESSION_COOKIE, seal(body.refresh_token, config.secret), cookieOptions(request, SESSION_SECONDS));
  return response;
}
