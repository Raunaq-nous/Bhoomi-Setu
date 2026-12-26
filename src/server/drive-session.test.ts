import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as callback } from "@/app/api/drive/callback/route";
import { GET as connect } from "@/app/api/drive/connect/route";
import { POST as token } from "@/app/api/drive/token/route";
import { challengeOf, DRIVE_SCOPE, seal, SESSION_COOKIE, STATE_COOKIE, unseal } from "@/server/drive-session";

const site = "https://land.example";
const own = { "sec-fetch-site": "same-origin", origin: site, host: "land.example" };
const google = (body: object, status = 200) => { const load = vi.fn<typeof fetch>(async () => new Response(JSON.stringify(body), { status })); vi.stubGlobal("fetch", load); return load; };
beforeEach(() => { vi.stubEnv("GOOGLE_CLIENT_ID", "client"); vi.stubEnv("GOOGLE_CLIENT_SECRET", "secret"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("signing in to Google Drive", () => {
  it("opens only what was sealed with the same secret and not altered", () => {
    const sealed = seal("refresh", "secret");
    expect(sealed).not.toContain("refresh");
    expect(unseal(sealed, "secret")).toBe("refresh");
    expect(unseal(sealed, "other")).toBeNull();
    expect(unseal(`${sealed.slice(0, -2)}AA`, "secret")).toBeNull();
    expect(unseal("junk", "secret")).toBeNull();
  });
  it("asks for its own files only, and finishes with a hidden cookie", async () => {
    const started = await connect(new NextRequest(`${site}/api/drive/connect`));
    const address = new URL(started.headers.get("location")!);
    expect(address.host).toBe("accounts.google.com");
    expect(address.searchParams.get("scope")).toBe(DRIVE_SCOPE);
    expect(address.searchParams.get("redirect_uri")).toBe(`${site}/api/drive/callback`);
    const state = started.cookies.get(STATE_COOKIE)!.value;
    const load = google({ refresh_token: "refresh", access_token: "access", scope: DRIVE_SCOPE });
    const done = await callback(new NextRequest(`${site}/api/drive/callback?code=c&state=${address.searchParams.get("state")}`, { headers: { cookie: `${STATE_COOKIE}=${state}` } }));
    expect(done.headers.get("location")).toBe(`${site}/land?drive=connected`);
    const cookie = done.cookies.get(SESSION_COOKIE)!;
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax" });
    expect(unseal(cookie.value, "secret")).toBe("refresh");
    const sent = new URLSearchParams(String(load.mock.calls[0][1]!.body));
    expect(challengeOf(sent.get("code_verifier")!)).toBe(address.searchParams.get("code_challenge"));
  });
  it("refuses an answer it did not ask for, and one without the Drive permission", async () => {
    const load = google({ refresh_token: "refresh", scope: "openid" });
    const kept = seal(JSON.stringify({ state: "right", verifier: "v" }), "secret");
    const answer = async (state: string) => (await callback(new NextRequest(`${site}/api/drive/callback?code=c&state=${state}`, { headers: { cookie: `${STATE_COOKIE}=${kept}` } }))).headers.get("location");
    expect(await answer("wrong")).toBe(`${site}/land?drive=failed`);
    expect(load).not.toHaveBeenCalled();
    expect(await answer("right")).toBe(`${site}/land?drive=denied`);
  });
  it("gives a token to its own page only", async () => {
    const cookie = `${SESSION_COOKIE}=${seal("refresh", "secret")}`;
    const ask = (headers: Record<string, string>) => token(new NextRequest(`${site}/api/drive/token`, { method: "POST", headers }));
    const load = google({ access_token: "access", expires_in: 3599 });
    expect((await ask({ cookie, "sec-fetch-site": "cross-site", origin: "https://bad.example", host: "land.example" })).status).toBe(403);
    expect((await ask({ cookie, host: "land.example" })).status).toBe(403);
    expect(load).not.toHaveBeenCalled();
    const given = await ask({ cookie, ...own });
    expect(await given.json()).toEqual({ state: "connected", token: "access", seconds: 3599 });
    expect(given.headers.get("cache-control")).toBe("no-store");
    expect(await (await ask(own)).json()).toEqual({ state: "signed-out" });
  });
  it("keeps the sign-in when Google is down and drops it when Google has ended it", async () => {
    const cookie = `${SESSION_COOKIE}=${seal("refresh", "secret")}`;
    const ask = () => token(new NextRequest(`${site}/api/drive/token`, { method: "POST", headers: { cookie, ...own } }));
    google({}, 500);
    const down = await ask();
    expect(down.status).toBe(502); expect(down.cookies.get(SESSION_COOKIE)).toBeUndefined();
    google({ error: "invalid_grant" }, 400);
    const ended = await ask();
    expect(await ended.json()).toEqual({ state: "signed-out" }); expect(ended.cookies.get(SESSION_COOKIE)?.value).toBe("");
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect(await (await ask()).json()).toEqual({ state: "off" });
  });
});
