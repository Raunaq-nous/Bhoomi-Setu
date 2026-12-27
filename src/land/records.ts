import type { LandCase, LandEvent, LandPack, LandParcel, ParcelStatus } from "@/land/pack";

/** Last day a partial date can mean, so "1982" counts as known by the end of 1982. */
export const endOfPartialDate = (date: string): string => {
  if (date.length === 4) return `${date}-12-31`;
  if (date.length === 7) return new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return date;
};

/** Dated events first, oldest to newest. Undated ones go last because their place in the order is not known. */
export const eventsForParcel = (events: LandEvent[], parcelId: string): LandEvent[] =>
  events
    .filter((event) => event.parcelIds.includes(parcelId))
    .sort((a, b) => (a.date && b.date ? endOfPartialDate(a.date).localeCompare(endOfPartialDate(b.date)) : a.date ? -1 : b.date ? 1 : 0));

/** What the papers say had happened by a given day. It reports papers and does not decide who owned the land. */
export function recordOn(events: LandEvent[], parcelId: string, day: string): { latest?: LandEvent; holder?: { name: string; event: LandEvent } } {
  const past = eventsForParcel(events, parcelId).filter((event) => event.date && endOfPartialDate(event.date) <= day);
  const holding = past.filter((event) => event.holderAfter).at(-1);
  return { latest: past.at(-1), holder: holding && { name: holding.holderAfter!, event: holding } };
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Compares what was declared with the recorded area of the whole plot. One dismil either way counts as the same. */
export function compareAreas(parcel: LandParcel): { recorded?: number; declared?: number; result: "over" | "full" | "part" | "none" } {
  const recordedAreas = parcel.areas.filter((item) => item.kind === "recorded");
  const declaredAreas = parcel.areas.filter((item) => item.kind === "declared");
  const recorded = recordedAreas.length ? recordedAreas[0].dismil : undefined;
  const declared = declaredAreas.length ? sum(declaredAreas.map((item) => item.dismil)) : undefined;
  if (recorded === undefined || declared === undefined) return { recorded, declared, result: "none" };
  if (declared - recorded > 1) return { recorded, declared, result: "over" };
  return { recorded, declared, result: recorded - declared <= 1 ? "full" : "part" };
}

const DAY = 86_400_000;
export const CHECK_EVERY_DAYS = 30;

/** An open case is due when its next date has passed without a later check, or nobody has looked for a month. */
export function caseIsDue(item: LandCase, today: string): boolean {
  if (item.closed) return false;
  const lastCheck = item.checks.map((check) => endOfPartialDate(check.date)).sort().at(-1);
  if (!lastCheck) return true;
  const nextDate = item.checks.at(-1)?.nextDate ?? item.nextDate;
  if (nextDate && nextDate <= today && lastCheck < nextDate) return true;
  return Date.parse(today) - Date.parse(lastCheck) > CHECK_EVERY_DAYS * DAY;
}

export type ParcelFilter = { search: string; placeId: string; status: ParcelStatus | "" };

/** Land that may still be held comes before land that only appears in old records. */
const LIST_ORDER: ParcelStatus[] = ["held", "part-sold", "unclear", "sold", "record-only", "neighbour"];

export function filterParcels(pack: LandPack, { search, placeId, status }: ParcelFilter): LandParcel[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const places = new Map(pack.places.map((place) => [place.id, `${place.name} ${place.nameHi ?? ""}`]));
  return pack.parcels.filter((parcel) => {
    if (placeId && parcel.placeId !== placeId) return false;
    if (status && parcel.status !== status) return false;
    const haystack = [parcel.plot, ...parcel.oldPlots, ...(parcel.oldOnMaps ?? []).map((item) => item.plot), parcel.khata, parcel.localName, parcel.recordedHolder?.name, ...(parcel.register ?? []).map((entry) => entry.holder), ...parcel.notes.map((note) => note.text), ...parcel.declaredBy, places.get(parcel.placeId)].join(" ").toLowerCase();
    return words.every((word) => haystack.includes(word));
  }).sort((a, b) => LIST_ORDER.indexOf(a.status) - LIST_ORDER.indexOf(b.status));
}
