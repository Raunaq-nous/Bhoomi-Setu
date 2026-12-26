import { NextResponse, type NextRequest } from "next/server";
import { askGoogle, cookieOptions, driveConfig, isOwnPage, seal, SESSION_COOKIE, SESSION_SECONDS, unseal } from "@/server/drive-session";

export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** Gives the person's own page a one-hour Google token. */
export async function POST(request: NextRequest) {
  if (!isOwnPage(request)) return reply({ state: "refused" }, 403);
  const config = driveConfig();
  if (!config) return reply({ state: "off" });
  const refresh = unseal(request.cookies.get(SESSION_COOKIE)?.value, config.secret);
  if (!refresh) return reply({ state: "signed-out" });
  const result = await askGoogle({ grant_type: "refresh_token", refresh_token: refresh, client_id: config.id, client_secret: config.secret }).catch(() => null);
  if (!result) return reply({ state: "unreachable" }, 502);
  if (!result.ok || !result.body.access_token) {
    const ended = result.body.error === "invalid_grant";
    const response = reply({ state: ended ? "signed-out" : "unreachable" }, ended ? 200 : 502);
    if (ended) response.cookies.set(SESSION_COOKIE, "", cookieOptions(request, 0));
    return response;
  }
  const response = reply({ state: "connected", token: result.body.access_token, seconds: result.body.expires_in ?? 3600 });
  response.cookies.set(SESSION_COOKIE, seal(refresh, config.secret), cookieOptions(request, SESSION_SECONDS));
  return response;
}
