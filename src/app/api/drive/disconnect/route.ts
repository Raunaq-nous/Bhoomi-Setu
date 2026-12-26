import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, isOwnPage, SESSION_COOKIE } from "@/server/drive-session";

export const runtime = "nodejs";

/** Forgets the connection on this device only. Revoking it at Google would also cut off the person's other devices. */
export async function POST(request: NextRequest) {
  if (!isOwnPage(request)) return NextResponse.json({ state: "refused" }, { status: 403 });
  const response = NextResponse.json({ state: "signed-out" });
  response.cookies.set(SESSION_COOKIE, "", cookieOptions(request, 0));
  return response;
}
