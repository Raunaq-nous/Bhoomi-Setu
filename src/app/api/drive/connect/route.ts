import { NextResponse, type NextRequest } from "next/server";
import { challengeOf, cookieOptions, DRIVE_SCOPE, driveConfig, randomText, seal, STATE_COOKIE } from "@/server/drive-session";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = driveConfig();
  if (!config) return NextResponse.redirect(new URL("/land?drive=off", request.nextUrl.origin));
  const state = randomText();
  const verifier = randomText();
  const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  google.search = new URLSearchParams({
    client_id: config.id, redirect_uri: `${request.nextUrl.origin}/api/drive/callback`, response_type: "code", scope: DRIVE_SCOPE,
    // "consent" makes Google send the long-lived token each time, so a second device can connect too.
    access_type: "offline", prompt: "consent select_account", state, code_challenge: challengeOf(verifier), code_challenge_method: "S256",
  }).toString();
  const response = NextResponse.redirect(google);
  response.cookies.set(STATE_COOKIE, seal(JSON.stringify({ state, verifier }), config.secret), cookieOptions(request, 600));
  return response;
}
