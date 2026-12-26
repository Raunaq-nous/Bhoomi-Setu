/** Reads the ZIP files that Google Drive makes for a folder, and writes one to carry papers to another device. Runs in the browser. */

export type ZipEntry = { path: string; name: string; size: number; read: () => Promise<Blob> };

const LIMIT = 0xffffffff;
const view = async (blob: Blob, from: number, to: number) => new DataView(await blob.slice(from, to).arrayBuffer());

export async function readZip(file: Blob): Promise<ZipEntry[]> {
  const tailStart = Math.max(0, file.size - 65_557);
  const tail = await view(file, tailStart, file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("not a zip file");
  let count = tail.getUint16(end + 10, true);
  let size = tail.getUint32(end + 12, true);
  let offset = tail.getUint32(end + 16, true);
  // ZIP64: large archives keep the real numbers in a second record.
  if ((count === 0xffff || size === LIMIT || offset === LIMIT) && tailStart + end >= 20) {
    const locator = await view(file, tailStart + end - 20, tailStart + end);
    if (locator.getUint32(0, true) === 0x07064b50) {
      const at = Number(locator.getBigUint64(8, true));
      const record = await view(file, at, at + 56);
      count = Number(record.getBigUint64(32, true));
      size = Number(record.getBigUint64(40, true));
      offset = Number(record.getBigUint64(48, true));
    }
  }
  const directory = await view(file, offset, offset + size);
  const entries: ZipEntry[] = [];
  let at = 0;
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > directory.byteLength || directory.getUint32(at, true) !== 0x02014b50) throw new Error("damaged zip file");
    const flags = directory.getUint16(at + 8, true);
    const method = directory.getUint16(at + 10, true);
    let packed = directory.getUint32(at + 20, true);
    let full = directory.getUint32(at + 24, true);
    const nameLength = directory.getUint16(at + 28, true);
    const extraLength = directory.getUint16(at + 30, true);
    const commentLength = directory.getUint16(at + 32, true);
    let start = directory.getUint32(at + 42, true);
    const path = new TextDecoder().decode(new Uint8Array(directory.buffer, at + 46, nameLength));
    let extra = at + 46 + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const length = directory.getUint16(extra + 2, true);
      if (directory.getUint16(extra, true) === 1) {
        let field = extra + 4;
        const next = () => { const value = Number(directory.getBigUint64(field, true)); field += 8; return value; };
        if (full === LIMIT) full = next();
        if (packed === LIMIT) packed = next();
        if (start === LIMIT) start = next();
      }
      extra += 4 + length;
    }
    at = extraEnd + commentLength;
    if (path.endsWith("/")) continue;
    entries.push({
      path, name: path.split("/").at(-1)!, size: full,
      read: async () => {
        if (flags & 1) throw new Error("locked with a password");
        const local = await view(file, start, start + 30);
        const from = start + 30 + local.getUint16(26, true) + local.getUint16(28, true);
        const body = file.slice(from, from + packed);
        const blob = method === 0 ? body : method === 8 ? await new Response(body.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob() : null;
        if (!blob || blob.size !== full) throw new Error("damaged entry");
        return blob;
      },
    });
  }
  return entries;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => { let crc = value; for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1; return crc >>> 0; });
export const crc32 = (bytes: Uint8Array) => { let crc = LIMIT; for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]; return (crc ^ LIMIT) >>> 0; };

/** Stores files as they are: scans and PDFs are already compressed. */
export async function writeZip(files: { path: string; blob: Blob }[]): Promise<Blob> {
  const parts: BlobPart[] = [];
  const directory: BlobPart[] = [];
  let offset = 0;
  let directorySize = 0;
  for (const { path, blob } of files) {
    const name = new TextEncoder().encode(path);
    const crc = crc32(new Uint8Array(await blob.arrayBuffer()));
    const common = (header: DataView, at: number) => {
      header.setUint16(at, 20, true);
      header.setUint16(at + 2, 0x0800, true); // names are UTF-8
      header.setUint16(at + 8, 0x21, true); // 1 January 1980, the earliest date a ZIP can hold
      header.setUint32(at + 10, crc, true);
      header.setUint32(at + 14, blob.size, true);
      header.setUint32(at + 18, blob.size, true);
      header.setUint16(at + 22, name.length, true);
    };
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    common(local, 4);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    common(central, 6);
    central.setUint32(42, offset, true);
    parts.push(local.buffer as ArrayBuffer, name, blob);
    directory.push(central.buffer as ArrayBuffer, name);
    offset += 30 + name.length + blob.size;
    directorySize += 46 + name.length;
  }
  if (offset > LIMIT || files.length > 0xfffe) throw new Error("too large for one zip file");
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...directory, end.buffer as ArrayBuffer], { type: "application/zip" });
}
