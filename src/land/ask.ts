import type { LandDocument } from "@/land/documents";
import type { LandPack, LandParcel, Position, SurveyKind, SurveySheet } from "@/land/pack";

/**
 * Search over everything in the land file. It runs on the device and only returns lines that are in the file,
 * each with the papers it came from.
 */
export type Fact = { id: string; kind: "plot" | "event" | "case" | "finding" | "paper" | "own-paper" | "photo"; title: string; text: string; date?: string; parcelIds: string[]; sourceIds: string[]; documentId?: string };
export type Spot = { number: string; survey: SurveyKind; position: Position; sheet: SurveySheet };
export type Answer = { numbers: string[]; parcels: LandParcel[]; exact: boolean; facts: Fact[]; spots: Spot[] };

/** Devanagari digits become ordinary ones, and accents are dropped, so that both scripts and spellings meet. */
export const fold = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
const wordsIn = (value: string): string[] => fold(value).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Words that ask for the same thing in English, Hindi and Hindi in Latin letters. */
const families = [
  ["tax", "receipt", "rasid", "raseed", "lagan", "rent", "रसीद", "लगान"],
  ["case", "suit", "court", "mukadma", "complaint", "petition", "केस", "मुकदमा", "मामला", "वाद"],
  ["sold", "sale", "sell", "buyer", "becha", "bika", "bikri", "deed", "kewala", "बेचा", "बिक्री", "बिका", "केवाला"],
  ["partition", "batwara", "bantwara", "share", "बंटवारा", "बँटवारा", "हिस्सा"],
  ["mutation", "dakhil", "kharij", "दाखिल", "खारिज"],
  ["jamabandi", "roll", "जमाबंदी"],
  ["khatiyan", "khatian", "khatayan", "खतियान"],
  ["map", "sheet", "survey", "naksha", "cadastral", "revised", "revisional", "नक्शा", "सर्वे"],
  ["gps", "point", "location", "pin", "जगह"],
  ["missing", "gap", "untraced", "untold", "undeclared", "declared", "form", "prapatra", "छूटा", "प्रपत्र", "फॉर्म"],
].map((family) => family.map(fold));
const skip = new Set("a an and any are as at about all by can did do does every for from give has have how i in is it its land me my mine much many of on or our plot plots please show tell that the their there these this to us was we what when where which who whose with khata kheshra khesra number no old new details detail kya hai ka ki ke ko me mein aur kaun kitna kitni kahan है का की के को में और क्या कौन कहाँ कितना कितनी प्लॉट खेसरा खाता ज़मीन जमीन".split(" ").map(fold));

const join = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" ");

export function factsOf(pack: LandPack, documents: LandDocument[] = []): Fact[] {
  const place = new Map(pack.places.map((item) => [item.id, item.name]));
  const facts: Fact[] = [];
  for (const parcel of pack.parcels) {
    const title = `${place.get(parcel.placeId)}, plot ${parcel.plot}`;
    const base = { kind: "plot" as const, title, parcelIds: [parcel.id] };
    if (parcel.recordedHolder) facts.push({ ...base, id: `${parcel.id}/holder`, text: `Recorded holder: ${parcel.recordedHolder.name}.${parcel.khata ? ` Khata ${parcel.khata}.` : ""}`, sourceIds: parcel.recordedHolder.sourceIds });
    parcel.areas.forEach((item, index) => facts.push({ ...base, id: `${parcel.id}/area${index}`, text: join([`${{ recorded: "Khatiyan", declared: "Declared", partition: "Partition", deed: "Deed, sold", "rent-roll": "Jamabandi", family: "Family sheet" }[item.kind]}: ${item.dismil} dismil. ${item.label}.`, item.original && `(${item.original})`, item.note]), sourceIds: item.sourceIds }));
    parcel.boundaries.forEach((item, index) => facts.push({ ...base, id: `${parcel.id}/boundary${index}`, text: join(["Neighbours.", item.north && `North: ${item.north}.`, item.south && `South: ${item.south}.`, item.east && `East: ${item.east}.`, item.west && `West: ${item.west}.`]), sourceIds: item.sourceIds }));
    parcel.notes.forEach((item, index) => facts.push({ ...base, id: `${parcel.id}/note${index}`, text: item.text, sourceIds: item.sourceIds }));
    if (parcel.pin?.note) facts.push({ ...base, id: `${parcel.id}/pin`, text: `Place on the map: ${parcel.pin.note}`, sourceIds: parcel.pin.sourceIds });
  }
  for (const item of pack.events) facts.push({ id: item.id, kind: "event", title: item.title, text: join([item.detail, item.holderAfter && `Holder named: ${item.holderAfter}.`]), date: item.date, parcelIds: item.parcelIds, sourceIds: item.sourceIds });
  for (const item of pack.cases) facts.push({ id: item.id, kind: "case", title: item.title, text: join([item.about, item.number && `Number ${item.number}.`, item.forum && `${item.forum}.`, item.parties && `${item.parties}.`, `Last known: ${item.lastKnown.text}`, ...item.checks.map((check) => `Checked ${check.date}: ${check.result}`)]), date: item.lastKnown.date, parcelIds: item.parcelIds, sourceIds: item.lastKnown.sourceIds });
  for (const item of pack.findings) facts.push({ id: item.id, kind: "finding", title: item.title, text: join([item.detail, item.action, item.settled && `Settled ${item.settled.date}: ${item.settled.note}`]), parcelIds: item.parcelIds, sourceIds: item.sourceIds });
  for (const item of pack.sources) if (item.reading !== "duplicate") facts.push({ id: `paper/${item.id}`, kind: "paper", title: item.title, text: join([item.kind, item.note, item.text]), date: item.date, parcelIds: [], sourceIds: [item.id] });
  for (const item of documents) if (!item.sourceIds.length) facts.push({ id: `own/${item.id}`, kind: item.photo ? "photo" : "own-paper", title: item.name, text: item.photo?.note ?? item.text ?? "", date: item.photo?.takenOn ?? item.addedOn, parcelIds: item.parcelIds, sourceIds: [], documentId: item.id });
  return facts;
}

const at = (sheet: SurveySheet, [x, y]: [number, number, string]): Position => [sheet.origin[0] + x / 1e6, sheet.origin[1] + y / 1e6];

/** Where a plot number is printed on the official sheets. Two-figure numbers are shortened on the sheets, so they cannot be looked up. */
export const spotsFor = (pack: LandPack, number: string, survey?: SurveyKind, placeId?: string): Spot[] => (/^\d{3,}$/.test(number)
  ? pack.sheets.filter((sheet) => (!survey || sheet.survey === survey) && (!placeId || sheet.placeId === placeId)).flatMap((sheet) => sheet.labels.filter((label) => label[2] === number).map((label) => ({ number, survey: sheet.survey, position: at(sheet, label), sheet })))
  : []);

const numbersOf = (parcel: LandParcel): Set<string> => new Set(parcel.plot.match(/\d+/g) ?? []);
const oldNumbersOf = (parcel: LandParcel): Set<string> => new Set(parcel.oldPlots.flatMap((plot) => plot.match(/\d+/g) ?? []));

/** The plot's own numbers on one survey: old numbers on the first survey, present numbers on the later one. */
export const parcelSpots = (pack: LandPack, parcel: LandParcel, survey: SurveyKind) => [...(survey === "cadastral" ? oldNumbersOf(parcel) : parcel.plot.startsWith("Old") ? [] : numbersOf(parcel))].flatMap((number) => spotsFor(pack, number, survey, parcel.placeId));

const cut = (text: string, terms: string[], room = 420) => {
  if (text.length <= room) return text;
  const folded = text.toLowerCase();
  const first = Math.max(0, Math.min(...terms.map((term) => folded.indexOf(term)).filter((index) => index >= 0), Infinity));
  const from = Number.isFinite(first) ? Math.max(0, first - 120) : 0;
  return `${from ? "…" : ""}${text.slice(from, from + room).trim()}…`;
};

export function ask(pack: LandPack, facts: Fact[], question: string, most = 30): Answer {
  const words = wordsIn(question);
  const placed = pack.places.filter((place) => wordsIn(`${place.name} ${place.nameHi ?? ""}`).some((word) => word.length > 3 && words.includes(word)));
  const inPlace = (parcel: LandParcel) => !placed.length || placed.some((place) => place.id === parcel.placeId);
  const numbers = [...new Set(words.filter((word) => /^\d+$/.test(word)))];
  const khataNumbers = [...fold(question).matchAll(/(?:khata|खाता)\s*(?:no\.?|number)?\s*(\d+)/g)].map((match) => match[1]);
  const plotNumbers = numbers.filter((number) => !khataNumbers.includes(number));
  const byNumber = pack.parcels.filter((parcel) => inPlace(parcel) && plotNumbers.some((number) => numbersOf(parcel).has(number) || oldNumbersOf(parcel).has(number)));
  const byKhata = pack.parcels.filter((parcel) => inPlace(parcel) && parcel.khata && khataNumbers.includes(parcel.khata));
  const placeWords = new Set(placed.flatMap((place) => wordsIn(`${place.name} ${place.nameHi ?? ""}`)));
  const terms = words.filter((word) => !skip.has(word) && !placeWords.has(word) && !/^\d+$/.test(word));

  const chosen = new Set([...byNumber, ...byKhata].map((parcel) => parcel.id));
  const local = new Set(pack.parcels.filter(inPlace).map((parcel) => parcel.id));
  const prepared = facts.map((fact) => ({ fact, title: new Set(wordsIn(fact.title)), body: new Set(wordsIn(fact.text)) }));
  const wanted = terms.map((term) => families.find((family) => family.includes(term)) ?? [term]);
  const has = (set: Set<string>, options: string[]) => options.some((option) => set.has(option) || (option.length > 3 && [...set].some((word) => word.startsWith(option))));
  const rarity = wanted.map((options) => { const found = prepared.filter((item) => has(item.title, options) || has(item.body, options)).length; return found ? Math.log(1 + prepared.length / found) : 0; });

  const scored = prepared.flatMap(({ fact, title, body }) => {
    if (placed.length && fact.parcelIds.length && !fact.parcelIds.some((id) => local.has(id))) return [];
    let score = 0;
    let met = 0;
    wanted.forEach((options, index) => { const weight = has(title, options) ? 2 : has(body, options) ? 1 : 0; if (weight) { met += 1; score += weight * rarity[index]; } });
    const onPlot = fact.parcelIds.some((id) => chosen.has(id));
    if (numbers.length) {
      const printed = numbers.some((number) => title.has(number) || body.has(number));
      if (!onPlot && !printed) return [];
      score += onPlot ? 6 : printed ? 2 : 0;
      if (fact.kind === "finding" || fact.kind === "case") score += 2;
    } else if (!met) {
      return [];
    }
    if (wanted.length) score *= 0.4 + 0.6 * (met / wanted.length);
    if (fact.kind === "paper") score *= 0.6;
    if (fact.kind === "finding" || fact.kind === "case" || fact.kind === "event") score *= 1.25;
    return [{ fact, score }];
  }).sort((a, b) => b.score - a.score).slice(0, most);

  const related = new Set(scored.slice(0, 12).flatMap(({ fact }) => (fact.parcelIds.length <= 6 ? fact.parcelIds : [])));
  const parcels = chosen.size ? [...byNumber, ...byKhata.filter((parcel) => !byNumber.includes(parcel))] : pack.parcels.filter((parcel) => related.has(parcel.id));
  return {
    numbers: plotNumbers, exact: chosen.size > 0, parcels,
    facts: scored.map(({ fact }) => ({ ...fact, text: cut(fact.text, [...numbers, ...wanted.flat()]) })),
    spots: plotNumbers.flatMap((number) => spotsFor(pack, number)).filter((spot) => !placed.length || placed.some((place) => place.id === spot.sheet.placeId)),
  };
}

/** Adds something a person told, with that person as the source. */
export function addTold(pack: LandPack, parcelId: string, note: string, teller: string, day: string): LandPack {
  const title = `Told by ${teller.trim()}`;
  const same = pack.sources.find((source) => source.kind === TOLD && source.title === title && source.date === day);
  const id = same?.id ?? `told-${crypto.randomUUID()}`;
  return {
    ...pack,
    sources: same ? pack.sources : [...pack.sources, { id, title, kind: TOLD, date: day, files: [], reading: "read" }],
    parcels: pack.parcels.map((parcel) => (parcel.id === parcelId ? { ...parcel, notes: [...parcel.notes, { text: note.trim(), sourceIds: [id] }] } : parcel)),
  };
}
const TOLD = "Told by a person";

/** Brings what the person added on this device into a newer land file. */
export function carryOver(old: LandPack, next: LandPack): LandPack {
  const parcels = new Set(next.parcels.map((parcel) => parcel.id));
  const everTold = old.sources.filter((source) => source.kind === TOLD);
  const toldIds = new Set(everTold.map((source) => source.id));
  const told = everTold.filter((source) => !next.sources.some((other) => other.id === source.id));
  const shapes = old.shapes.filter((shape) => !shape.survey && !next.shapes.some((other) => other.id === shape.id)).map((shape) => { const { parcelId, ...rest } = shape; return parcelId && parcels.has(parcelId) ? shape : rest; });
  return {
    ...next,
    home: old.home?.chosen ? old.home : next.home ?? old.home,
    sources: [...next.sources, ...told],
    shapes: [...next.shapes, ...shapes],
    parcels: next.parcels.map((parcel) => {
      const before = old.parcels.find((other) => other.id === parcel.id);
      const register = [...(parcel.register ?? []), ...(before?.register ?? []).filter((entry) => !parcel.register?.some((known) => JSON.stringify(known) === JSON.stringify(entry)))].sort((a, b) => a.date.localeCompare(b.date));
      const notes = before?.notes.filter((note) => note.sourceIds.some((id) => toldIds.has(id)) && !parcel.notes.some((known) => known.text === note.text && known.sourceIds.join() === note.sourceIds.join())) ?? [];
      return notes.length || register.length ? { ...parcel, notes: [...parcel.notes, ...notes], ...(register.length ? { register } : {}) } : parcel;
    }),
    cases: next.cases.map((item) => {
      const checks = old.cases.find((other) => other.id === item.id)?.checks.filter((check) => !item.checks.some((known) => known.date === check.date && known.result === check.result)) ?? [];
      return checks.length ? { ...item, checks: [...item.checks, ...checks].sort((a, b) => a.date.localeCompare(b.date)) } : item;
    }),
    findings: next.findings.map((item) => ({ ...item, settled: item.settled ?? old.findings.find((other) => other.id === item.id)?.settled })),
  };
}
