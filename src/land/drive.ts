import { z } from "zod";

/** The few Google Drive calls the page needs. They run in the browser and only ever see files this app made. */
export type DriveFile = { id: string; name: string; md5: string; role: string; paperId?: string; base?: string };
export type Drive = {
  list: () => Promise<DriveFile[]>;
  read: (fileId: string) => Promise<Blob>;
  /** Writes over `fileId`, or makes a new file. */
  write: (file: { fileId?: string; name: string; role: string; paperId?: string; base?: string; body: Blob }) => Promise<DriveFile>;
  trash: (fileId: string) => Promise<void>;
  account: () => Promise<string>;
};

export class SignedOut extends Error {}
export type DriveState = "off" | "signed-out" | "connected";

let held: { token: string; until: number } | undefined;

export async function driveToken(load: typeof fetch = fetch): Promise<{ state: DriveState; token?: string }> {
  if (held && held.until > Date.now()) return { state: "connected", token: held.token };
  const response = await load("/api/drive/token", { method: "POST" });
  const body = (await response.json()) as { state: string; token?: string; seconds?: number };
  if (body.state === "connected" && body.token) { held = { token: body.token, until: Date.now() + ((body.seconds ?? 3600) - 120) * 1000 }; return { state: "connected", token: body.token }; }
  held = undefined;
  if (body.state === "off" || body.state === "signed-out") return { state: body.state };
  throw new Error("Google could not be reached");
}
export async function forgetDrive() { held = undefined; await fetch("/api/drive/disconnect", { method: "POST" }); }

const FIELDS = "id,name,md5Checksum,appProperties";
/** Files of a second or later database have roles of their own, so that a page still running the first version of this app never mistakes them for its own. */
const EXTRA = "base-";
const ROLES = ["land", "list", "paper"].flatMap((role) => [role, `${EXTRA}${role}`]);
const FOLDER = "application/vnd.google-apps.folder";
const FOLDER_NAME = "BhoomiSetu My Land";
/** Google takes small files with their details in one call. Larger ones need an upload address first. */
const SMALL = 5_000_000;
const fileSchema = z.object({ id: z.string(), name: z.string().default(""), md5Checksum: z.string().default(""), appProperties: z.record(z.string(), z.string()).default({}) })
  .transform((file): DriveFile => ({ id: file.id, name: file.name, md5: file.md5Checksum, role: file.appProperties.bhoomi ?? "", ...(file.appProperties.paper ? { paperId: file.appProperties.paper } : {}), ...(file.appProperties.base ? { base: file.appProperties.base } : {}) }));

export function openDrive(token: () => Promise<{ token?: string }> = driveToken, load: typeof fetch = fetch): Drive {
  const call = async (url: string, init: RequestInit = {}) => {
    const { token: key } = await token();
    if (!key) throw new SignedOut();
    const headers = new Headers(init.headers);
    headers.set("authorization", `Bearer ${key}`);
    const response = await load(url, { ...init, headers });
    if (response.status === 401) { held = undefined; throw new SignedOut(); }
    if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? `Google Drive answered ${response.status}`);
    return response;
  };
  const find = async (query: string) => {
    const found: DriveFile[] = [];
    let page = "";
    do {
      const search = new URLSearchParams({ q: `${query} and trashed=false`, spaces: "drive", orderBy: "createdTime", pageSize: "1000", fields: `nextPageToken,files(${FIELDS})`, ...(page ? { pageToken: page } : {}) });
      const body = (await (await call(`https://www.googleapis.com/drive/v3/files?${search}`)).json()) as { files?: unknown[]; nextPageToken?: string };
      found.push(...(body.files ?? []).map((file) => fileSchema.parse(file)));
      page = body.nextPageToken ?? "";
    } while (page);
    return found;
  };
  let folder: Promise<string> | undefined;
  const folderId = () => (folder ??= (async () => {
    const [known] = await find("appProperties has { key='bhoomi' and value='folder' }");
    if (known) return known.id;
    const made = await call("https://www.googleapis.com/drive/v3/files?fields=id", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER, appProperties: { bhoomi: "folder" } }) });
    return ((await made.json()) as { id: string }).id;
  })().catch((error) => { folder = undefined; throw error; }));

  return {
    list: async () => (await Promise.all(ROLES.map((role) => find(`appProperties has { key='bhoomi' and value='${role}' }`)))).flat(),
    read: async (fileId) => (await call(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`)).blob(),
    write: async ({ fileId, name, role, paperId, base, body }) => {
      const details = JSON.stringify(fileId ? { name } : { name, parents: [await folderId()], appProperties: { bhoomi: role, ...(paperId ? { paper: paperId } : {}), ...(base ? { base } : {}) } });
      const address = (kind: string) => `https://www.googleapis.com/upload/drive/v3/files${fileId ? `/${fileId}` : ""}?uploadType=${kind}&fields=${FIELDS}`;
      const method = fileId ? "PATCH" : "POST";
      const type = body.type || "application/octet-stream";
      if (body.size <= SMALL) {
        const edge = `part-${crypto.randomUUID()}`;
        const form = new Blob([`--${edge}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${details}\r\n--${edge}\r\ncontent-type: ${type}\r\n\r\n`, body, `\r\n--${edge}--`]);
        return fileSchema.parse(await (await call(address("multipart"), { method, headers: { "content-type": `multipart/related; boundary=${edge}` }, body: form })).json());
      }
      const start = await call(address("resumable"), { method, headers: { "content-type": "application/json; charset=UTF-8", "x-upload-content-type": type }, body: details });
      const target = start.headers.get("location");
      if (!target) throw new Error("Google Drive gave no upload address");
      return fileSchema.parse(await (await call(target, { method: "PUT", headers: { "content-type": type }, body })).json());
    },
    trash: async (fileId) => { await call(`https://www.googleapis.com/drive/v3/files/${fileId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ trashed: true }) }); },
    account: async () => ((await (await call("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)")).json()) as { user?: { emailAddress?: string } }).user?.emailAddress ?? "",
  };
}

/** The ids of the later databases that have a land file in this Drive. */
export const basesIn = (files: DriveFile[]) => [...new Set(files.flatMap((file) => (file.base && file.role === `${EXTRA}land` ? [file.base] : [])))];

/** One database's own part of the Drive. Without a base it is the first database. `files` saves listing them all again. */
export function partOfDrive(drive: Drive, base?: string, files?: DriveFile[]): Drive {
  return {
    ...drive,
    list: async () => (files ?? (await drive.list())).flatMap((file) => (file.base !== base ? [] : !base ? (file.role.startsWith(EXTRA) ? [] : [file]) : file.role.startsWith(EXTRA) ? [{ ...file, role: file.role.slice(EXTRA.length) }] : [])),
    write: (file) => drive.write(base ? { ...file, base, role: `${EXTRA}${file.role}`, name: file.role === "land" ? `${base}.landpack.json` : file.role === "list" ? `${base}-papers.json` : file.name } : file),
  };
}
