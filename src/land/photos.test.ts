import { describe, expect, it } from "vitest";
import { bundleDocuments, sortFiles, type LandDocument, type NewDocument } from "@/land/documents";
import { examplePack } from "@/land/example-pack";
import { photosOf, plotAt, readPhotoDetails } from "@/land/photos";
import type { Position } from "@/land/pack";

/** The start of a camera file: some picture bytes, then the details block in either byte order. */
function camera(little: boolean, [longitude, latitude]: Position, day = "2026:01:14 16:05:09") {
  const view = new DataView(new ArrayBuffer(400));
  const start = 40;
  [0xff, 0xd8, 0x45, 0x00].forEach((value, index) => view.setUint8(index, value));
  [..."Exif\0\0"].forEach((letter, index) => view.setUint8(start - 6 + index, letter.charCodeAt(0)));
  const short = (at: number, value: number) => view.setUint16(start + at, value, little);
  const long = (at: number, value: number) => view.setUint32(start + at, value, little);
  const letters = (at: number, value: string) => [...value].forEach((letter, index) => view.setUint8(start + at + index, letter.charCodeAt(0)));
  const tag = (at: number, id: number, type: number, count: number, value: number | string) => { short(at, id); short(at + 2, type); long(at + 4, count); if (typeof value === "string") letters(at + 8, value); else long(at + 8, value); };
  short(0, little ? 0x4949 : 0x4d4d); short(2, 42); long(4, 8);
  short(8, 2); tag(10, 0x8769, 4, 1, 50); tag(22, 0x8825, 4, 1, 80);
  short(50, 1); tag(52, 0x9003, 2, 20, 150); letters(150, `${day}\0`);
  short(80, 4); tag(82, 1, 2, 2, latitude < 0 ? "S\0" : "N\0"); tag(94, 2, 5, 3, 180); tag(106, 3, 2, 2, longitude < 0 ? "W\0" : "E\0"); tag(118, 4, 5, 3, 210);
  [[180, latitude], [210, longitude]].forEach(([at, value]) => {
    const whole = Math.floor(Math.abs(value)); const minutes = (Math.abs(value) - whole) * 60;
    [[whole, 1], [Math.floor(minutes), 1], [Math.round((minutes % 1) * 60 * 10000), 10000]].forEach(([top, bottom], index) => { long(at + index * 8, top); long(at + index * 8 + 4, bottom); });
  });
  return view.buffer;
}

describe("site photos", () => {
  it("reads place and time in both byte orders and all quarters of the globe", () => {
    for (const little of [true, false]) for (const place of [[69.8, 23.9499], [-69.8, -23.9499]] as Position[]) {
      const found = readPhotoDetails(camera(little, place));
      expect(found.takenOn).toBe("2026-01-14 16:05");
      expect(found.position![0]).toBeCloseTo(place[0], 6);
      expect(found.position![1]).toBeCloseTo(place[1], 6);
    }
  });
  it("treats zeros, missing and damaged details as unknown", () => {
    expect(readPhotoDetails(camera(true, [0, 0], "0000:00:00 00:00:00"))).toEqual({});
    expect(readPhotoDetails(new Uint8Array([0xff, 0xd8, 0xff]).buffer)).toEqual({});
    expect(readPhotoDetails(camera(true, [69.8, 23.9]).slice(0, 90))).toEqual({});
  });
  it("names the plot only when the photo is inside an outline", () => {
    expect(plotAt(examplePack, [69.8, 23.9499])).toBe("demo-101");
    expect(plotAt(examplePack, [69.801, 23.9507])).toBe("demo-102");
    expect(plotAt(examplePack, [69.9, 23.9])).toBeUndefined();
  });
  it("orders by day taken and comes back from a ZIP with its place", async () => {
    const photo = (id: string, takenOn?: string): LandDocument => ({ id, name: `${id}.jpg`, type: "image/jpeg", size: 3, addedOn: "2026-02-01", sourceIds: [], parcelIds: ["demo-101"], photo: { takenOn, position: [69.8, 23.9499], placedBy: "hand", note: "East side" } });
    const all = [photo("old", "2024-05-01 10:00"), photo("new", "2026-03-01 10:00"), photo("undated")];
    expect(photosOf(all, "demo-101").map((item) => item.id)).toEqual(["new", "undated", "old"]);
    expect(photosOf(all, "demo-102")).toEqual([]);
    const zip = new File([await bundleDocuments(all, async () => new Blob(["abc"]), examplePack)], "all.zip");
    const kept: NewDocument[] = [];
    await sortFiles([zip], examplePack, [], "2026-04-01", undefined, async (item) => { kept.push(item); });
    expect(kept.map((item) => item.entry)).toEqual(all);
  });
});
