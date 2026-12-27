import { z } from "zod";

/**
 * A land pack is one private JSON file holding a family's land papers in structured form.
 * It is opened in the browser and kept on that device. It is never sent to a server.
 * Every area, boundary, event and case has to name the paper it came from.
 */

const text = z.string().trim().min(1);
const sourceIds = z.array(text).min(1, "Every fact needs at least one source");
/** A year, a month or a full day. Old papers often give only the year. */
export const partialDate = z.string().regex(/^\d{4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$/, "Use YYYY, YYYY-MM or YYYY-MM-DD");
const longitude = z.number().min(-180).max(180);
const latitude = z.number().min(-90).max(90);
export const positionSchema = z.tuple([longitude, latitude]);
export type Position = z.infer<typeof positionSchema>;

const httpsUrl = z.string().regex(/^https:\/\//, "Links must start with https://");

export const parcelStatuses = ["held", "part-sold", "sold", "unclear", "record-only", "neighbour"] as const;
export const areaKinds = ["recorded", "declared", "partition", "deed", "rent-roll", "family"] as const;
/** cadastral: the 1890s survey with old plot numbers. revisional: the later survey with the numbers in use now. */
export const surveyKinds = ["cadastral", "revisional"] as const;
export const eventKinds = ["purchase", "sale", "gift", "partition", "mutation", "survey", "case", "tax", "loan", "other"] as const;

const areaSchema = z.object({
  kind: z.enum(areaKinds),
  label: text,
  dismil: z.number().positive(),
  original: text.optional(),
  note: text.optional(),
  sourceIds,
});

const boundarySchema = z.object({
  label: text.optional(),
  north: text.optional(),
  south: text.optional(),
  east: text.optional(),
  west: text.optional(),
  sourceIds,
});

const parcelSchema = z.object({
  id: text,
  placeId: text,
  plot: text,
  khata: text.optional(),
  oldPlots: z.array(text).default([]),
  /** Old numbers under this plot when the two official maps are laid over each other, with the share of the plot on each. Worked out, not read from a paper. */
  oldOnMaps: z.array(z.object({ plot: text, percent: z.number().int().min(1).max(100) })).optional(),
  localName: text.optional(),
  status: z.enum(parcelStatuses),
  recordedHolder: z.object({ name: text, sourceIds }).optional(),
  declaredBy: z.array(text).default([]),
  /** What a person read in the government register for this plot, newest last. The register asks for a code, so nothing here is fetched by the app. */
  register: z.array(z.object({ date: partialDate, holder: text, jamabandi: text.optional(), dismil: z.number().positive().optional(), note: text.optional() })).optional(),
  areas: z.array(areaSchema).default([]),
  boundaries: z.array(boundarySchema).default([]),
  pin: z.object({ position: positionSchema, note: text.optional(), sourceIds }).optional(),
  notes: z.array(z.object({ text, sourceIds })).default([]),
});

const eventSchema = z.object({
  id: text,
  date: partialDate.optional(),
  kind: z.enum(eventKinds),
  title: text,
  detail: text.optional(),
  /** Who the paper names as holder once this event has happened. */
  holderAfter: text.optional(),
  parcelIds: z.array(text).default([]),
  sourceIds,
});

const caseCheckSchema = z.object({ date: partialDate, result: text, nextDate: partialDate.optional() });

const caseSchema = z.object({
  id: text,
  title: text,
  kind: z.enum(["court", "revenue", "information-request", "loan", "other"]),
  forum: text,
  number: text.optional(),
  parties: text.optional(),
  about: text,
  lastKnown: z.object({ date: partialDate.optional(), text, sourceIds }),
  nextDate: partialDate.optional(),
  /** online: a public site should carry it. paper: only an office holds it. unknown: not established. */
  whereRecorded: z.enum(["online", "paper", "unknown"]),
  closed: z.boolean().default(false),
  lookups: z.array(z.object({ label: text, url: httpsUrl.optional(), steps: z.array(text).min(1) })).default([]),
  parcelIds: z.array(text).default([]),
  checks: z.array(caseCheckSchema).default([]),
});

const findingSchema = z.object({
  id: text,
  priority: z.enum(["first", "next", "small"]),
  title: text,
  detail: text,
  action: text,
  parcelIds: z.array(text).default([]),
  sourceIds,
  settled: z.object({ date: partialDate, note: text }).optional(),
});

const shapeSchema = z.object({
  id: text,
  parcelId: text.optional(),
  name: text,
  /** Corners in order, without repeating the first one at the end. */
  corners: z.array(positionSchema).min(3),
  method: z.enum(["drawn", "walked", "imported"]),
  /** Set when the outline was traced from a survey sheet: it shows the whole surveyed plot, not the holder's share. */
  survey: z.object({ note: text, map: z.enum(surveyKinds).optional(), sourceIds }).optional(),
  savedAt: text,
});

/** An official survey sheet as lines and printed plot numbers, already placed on the ground. */
const sheetSchema = z.object({
  id: text,
  placeId: text,
  survey: z.enum(surveyKinds),
  title: text,
  origin: positionSchema,
  /** Each line is x, y and then steps, in millionths of a degree from the origin. */
  lines: z.array(z.array(z.number().int()).min(4)),
  labels: z.array(z.tuple([z.number().int(), z.number().int(), text])),
  /** On a later sheet: the parts of its lines that the first survey does not have, so the boundaries added when plots were divided. */
  added: z.array(z.array(z.number().int()).min(4)).optional(),
  sourceIds,
});

const ring = z.array(positionSchema).min(3);
/** One plot of the first survey and what the later survey made of the same ground. The pieces are cut out of the old plot, so the land stays the same. */
const divisionSchema = z.object({
  placeId: text,
  old: text,
  dismil: z.number().positive(),
  ring,
  pieces: z.array(z.object({
    /** Missing where the printed number could not be read. */
    plot: text.optional(),
    /** Share of the old plot. */
    percent: z.number().int().min(1).max(100),
    dismil: z.number().positive(),
    /** Share of the new plot that lies in this old plot. */
    inside: z.number().int().min(1).max(100).optional(),
    ring,
  })).min(1),
  sourceIds,
});
/** A named set of land to show together, such as one person's share in a partition. Each line of the paper is one item. */
const highlightSchema = z.object({
  id: text,
  title: text,
  detail: text.optional(),
  /** Land of other people around the family's plots. Shown only when chosen, and never counted with the family's land. */
  around: z.boolean().optional(),
  sourceIds,
  items: z.array(z.object({
    parcelId: text,
    label: text,
    dismil: z.number().positive().optional(),
    note: text.optional(),
    /** Plot numbers and outlines on the first survey and on the later one. An outline is the whole plot. */
    oldPlots: z.array(text).default([]),
    nowPlots: z.array(text).default([]),
    old: z.array(ring).default([]),
    now: z.array(ring).default([]),
    /** What was compared for this line, one step at a time, each with the paper or page it rests on. */
    checks: z.array(z.object({ step: text, found: text, result: z.enum(["agrees", "differs", "note"]), sourceIds })).optional(),
    sourceIds,
  })).min(1),
});

export const landPackSchema = z
  .object({
    format: z.literal("bhoomisetu-land-pack"),
    version: z.literal(1),
    /** Set on a file that is a database of its own. It opens next to the others and does not replace them. */
    database: z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/).optional(),
    title: text,
    invented: z.boolean().default(false),
    preparedOn: partialDate,
    katthaDismil: z.number().positive(),
    about: z.array(text).default([]),
    /** Where the map starts and distances are counted from, such as the family house. chosen: set by the person in the app. */
    home: z.object({ name: text, position: positionSchema, note: text.optional(), chosen: z.boolean().optional() }).optional(),
    places: z.array(z.object({ id: text, name: text, nameHi: text.optional(), detail: text.optional(), centre: positionSchema.optional() })).min(1),
    sources: z.array(
      z.object({
        id: text,
        title: text,
        kind: text,
        date: partialDate.optional(),
        url: httpsUrl.optional(),
        /** The original files' names and sizes, so that the page can recognise the paper when it is added. */
        files: z.array(z.object({ name: text, size: z.number().int().positive().optional() })).default([]),
        reading: z.enum(["read", "partly-read", "not-read", "duplicate", "unusable"]),
        note: text.optional(),
        /** Words read from the paper by machine, so that it can be searched. */
        text: text.optional(),
        /** The whole document this page was taken from. */
        partOf: text.optional(),
        /** A web page: when it was opened and what was taken from it. Its files are the copies saved that day. */
        web: z.object({ address: httpsUrl, openedOn: partialDate, took: text }).optional(),
      }),
    ),
    parcels: z.array(parcelSchema),
    events: z.array(eventSchema).default([]),
    cases: z.array(caseSchema).default([]),
    findings: z.array(findingSchema).default([]),
    shapes: z.array(shapeSchema).default([]),
    sheets: z.array(sheetSchema).default([]),
    highlights: z.array(highlightSchema).default([]),
    divisions: z.array(divisionSchema).optional(),
    /** How the file was put together: what each step used, what was done with it and what came out. */
    method: z.array(z.object({ title: text, did: text, result: text, sourceIds })).optional(),
  })
  .superRefine((pack, context) => {
    const report = (message: string) => context.addIssue({ code: "custom", message });
    const unique = (label: string, ids: string[]) => {
      const seen = new Set<string>();
      for (const id of ids) {
        if (seen.has(id)) report(`${label} "${id}" appears twice`);
        seen.add(id);
      }
      return seen;
    };
    const sources = unique("Source", pack.sources.map((item) => item.id));
    const places = unique("Place", pack.places.map((item) => item.id));
    const parcels = unique("Plot", pack.parcels.map((item) => item.id));
    unique("Event", pack.events.map((item) => item.id));
    unique("Case", pack.cases.map((item) => item.id));
    unique("Finding", pack.findings.map((item) => item.id));
    unique("Shape", pack.shapes.map((item) => item.id));
    unique("Highlight", pack.highlights.map((item) => item.id));
    unique("Sheet", pack.sheets.map((item) => item.id));
    const needSources = (owner: string, ids: string[]) => ids.forEach((id) => { if (!sources.has(id)) report(`${owner} names a source that is not listed: "${id}"`); });
    const needParcels = (owner: string, ids: string[]) => ids.forEach((id) => { if (!parcels.has(id)) report(`${owner} names a plot that is not listed: "${id}"`); });
    for (const parcel of pack.parcels) {
      if (!places.has(parcel.placeId)) report(`Plot "${parcel.id}" names a place that is not listed: "${parcel.placeId}"`);
      const facts = [...parcel.areas, ...parcel.boundaries, ...parcel.notes, ...(parcel.pin ? [parcel.pin] : []), ...(parcel.recordedHolder ? [parcel.recordedHolder] : [])];
      facts.forEach((fact) => needSources(`Plot "${parcel.id}"`, fact.sourceIds));
    }
    for (const event of pack.events) { needSources(`Event "${event.id}"`, event.sourceIds); needParcels(`Event "${event.id}"`, event.parcelIds); }
    for (const item of pack.cases) { needSources(`Case "${item.id}"`, item.lastKnown.sourceIds); needParcels(`Case "${item.id}"`, item.parcelIds); }
    for (const finding of pack.findings) { needSources(`Finding "${finding.id}"`, finding.sourceIds); needParcels(`Finding "${finding.id}"`, finding.parcelIds); }
    for (const shape of pack.shapes) if (shape.survey) needSources(`Shape "${shape.id}"`, shape.survey.sourceIds);
    for (const group of pack.highlights) {
      needSources(`Highlight "${group.id}"`, [...group.sourceIds, ...group.items.flatMap((item) => [...item.sourceIds, ...(item.checks ?? []).flatMap((check) => check.sourceIds)])]);
      needParcels(`Highlight "${group.id}"`, group.items.map((item) => item.parcelId));
    }
    for (const step of pack.method ?? []) needSources(`Step "${step.title}"`, step.sourceIds);
    for (const source of pack.sources) if (source.partOf) needSources(`Source "${source.id}"`, [source.partOf]);
    for (const item of pack.divisions ?? []) { needSources(`Division of "${item.old}"`, item.sourceIds); if (!places.has(item.placeId)) report(`Division of "${item.old}" names a place that is not listed: "${item.placeId}"`); }
    for (const sheet of pack.sheets) { needSources(`Sheet "${sheet.id}"`, sheet.sourceIds); if (!places.has(sheet.placeId)) report(`Sheet "${sheet.id}" names a place that is not listed: "${sheet.placeId}"`); }
    for (const shape of pack.shapes) if (shape.parcelId) needParcels(`Shape "${shape.id}"`, [shape.parcelId]);
  });

export type LandPack = z.infer<typeof landPackSchema>;
export type LandParcel = LandPack["parcels"][number];
export type LandEvent = LandPack["events"][number];
export type LandCase = LandPack["cases"][number];
export type LandFinding = LandPack["findings"][number];
export type LandShape = LandPack["shapes"][number];
export type LandSource = LandPack["sources"][number];
export type Highlight = LandPack["highlights"][number];
export type HighlightItem = Highlight["items"][number];
export type Division = NonNullable<LandPack["divisions"]>[number];
export type SurveySheet = LandPack["sheets"][number];
export type SurveyKind = SurveySheet["survey"];
export type ParcelStatus = LandParcel["status"];

/** Aadhaar numbers have 12 digits and never start with 0 or 1. A two-letter code in front marks an office reference number, not an Aadhaar number. */
const looksLikeAadhaar = /(?<![\d.]|\b[A-Z]{2})[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}(?!\d)/;

/** Ids this app makes for shapes and notes. A few are all digits in the last part. */
const madeIds = /\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi;

export const containsAadhaar = (value: unknown): boolean => {
  if (typeof value === "string") return !value.startsWith("https://") && looksLikeAadhaar.test(value.replace(madeIds, ""));
  if (Array.isArray(value)) return value.some(containsAadhaar);
  if (value && typeof value === "object") return Object.values(value).some(containsAadhaar);
  return false;
};

export type PackResult = { ok: true; pack: LandPack } | { ok: false; reason: "not-json" | "aadhaar" | "invalid"; problems: string[] };

export function readLandPack(contents: string): PackResult {
  let value: unknown;
  try {
    value = JSON.parse(contents);
  } catch {
    return { ok: false, reason: "not-json", problems: [] };
  }
  if (containsAadhaar(value)) return { ok: false, reason: "aadhaar", problems: [] };
  const parsed = landPackSchema.safeParse(value);
  if (parsed.success) return { ok: true, pack: parsed.data };
  return { ok: false, reason: "invalid", problems: parsed.error.issues.slice(0, 5).map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message)) };
}
