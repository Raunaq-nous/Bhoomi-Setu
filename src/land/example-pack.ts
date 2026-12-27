import { landPackSchema, type LandPack } from "@/land/pack";

/** Invented throughout. The pins sit on an empty salt flat so that no real field is shown as somebody's plot. */
export const examplePack: LandPack = landPackSchema.parse({
  format: "bhoomisetu-land-pack",
  version: 1,
  title: "Invented example: the Demo family's land",
  invented: true,
  preparedOn: "2026-01-15",
  katthaDismil: 3.125,
  about: ["Three invented papers from an invented village, to show how the page works."],
  home: { name: "Demo house", position: [69.7995, 23.9478] },
  places: [{ id: "namakpur", name: "Namakpur (invented)", nameHi: "नमकपुर (बनावटी)", detail: "Demo circle", centre: [69.8, 23.95] }],
  sources: [
    { id: "khatiyan", title: "Demo khatiyan, khata DEMO-12", kind: "Khatiyan", date: "2020", reading: "read" },
    { id: "partition", title: "Demo partition paper, two sisters", kind: "Partition paper", date: "1991-04-02", reading: "read" },
    { id: "form", title: "Demo self-declaration form", kind: "Survey form", date: "2025-03-10", reading: "read" },
    { id: "deed", title: "Demo sale deed", kind: "Sale deed", date: "2008-11-20", reading: "read" },
    { id: "summons", title: "Demo court notice", kind: "Court paper", date: "2025-06-01", reading: "partly-read", note: "The second page is missing." },
    { id: "old-map", title: "Demo village survey map", kind: "Survey map", reading: "not-read" },
    { id: "map-site", title: "Demo map site", kind: "Web page", reading: "read", web: { address: "https://example.com/", openedOn: "2026-01-15", took: "The printed number of plot 102." }, note: "An invented entry. A real one holds a picture of the page as it was that day." },
  ],
  method: [
    { title: "Read the papers", did: "The three lines of the partition paper were copied out.", result: "Three old plots with their shares.", sourceIds: ["partition"] },
    { title: "Laid the two maps together", did: "Each old plot was compared with the later survey.", result: "Old 145 became 102 and 103. Old 51 is on neither sheet.", sourceIds: ["old-map", "map-site"] },
  ],
  parcels: [
    {
      id: "demo-101", placeId: "namakpur", plot: "101", khata: "DEMO-12", oldPlots: ["44"], localName: "By the demo pond", status: "held",
      recordedHolder: { name: "Demo Asha", sourceIds: ["khatiyan"] }, declaredBy: ["Demo Asha"],
      areas: [
        { kind: "recorded", label: "Khatiyan", dismil: 40, original: "0 acre 40 dismil", sourceIds: ["khatiyan"] },
        { kind: "partition", label: "Asha's share", dismil: 37.5, original: "0-12-0", sourceIds: ["partition"] },
        { kind: "declared", label: "Demo form", dismil: 44, sourceIds: ["form"] },
      ],
      boundaries: [{ north: "Demo Road", south: "Demo Meera", east: "Pond", west: "Demo Kiran", sourceIds: ["form"] }],
      pin: { position: [69.8, 23.95], sourceIds: ["form"] },
      notes: [],
    },
    {
      id: "demo-102", placeId: "namakpur", plot: "102", khata: "DEMO-12", oldPlots: ["145"], status: "part-sold",
      recordedHolder: { name: "Demo Asha and Demo Meera", sourceIds: ["khatiyan"] }, declaredBy: ["Demo Meera"],
      areas: [
        { kind: "recorded", label: "Khatiyan", dismil: 60, sourceIds: ["khatiyan"] },
        { kind: "deed", label: "Sold in 2008", dismil: 25, sourceIds: ["deed"] },
        { kind: "declared", label: "Demo form", dismil: 35, sourceIds: ["form"] },
      ],
      boundaries: [], pin: { position: [69.8012, 23.9508], sourceIds: ["form"] },
      notes: [{ text: "The deed does not say which side of the plot was sold.", sourceIds: ["deed"] }],
    },
    { id: "demo-old-51", placeId: "namakpur", plot: "Old 51", oldPlots: ["51"], status: "unclear", areas: [{ kind: "partition", label: "Meera's share", dismil: 9.4, original: "0-3-0", sourceIds: ["partition"] }] },
  ],
  events: [
    { id: "e1", date: "1991-04-02", kind: "partition", title: "Partition between two sisters", holderAfter: "Demo Asha", parcelIds: ["demo-101"], sourceIds: ["partition"] },
    { id: "e2", date: "1991-04-02", kind: "partition", title: "Partition between two sisters", holderAfter: "Demo Meera", parcelIds: ["demo-102", "demo-old-51"], sourceIds: ["partition"] },
    { id: "e3", date: "2008-11-20", kind: "sale", title: "25 dismil sold", detail: "Sold to Demo Buyer.", holderAfter: "Demo Meera, and Demo Buyer for 25 dismil", parcelIds: ["demo-102"], sourceIds: ["deed"] },
  ],
  cases: [
    {
      id: "c1", title: "Demo suit about the 2008 sale", kind: "court", forum: "Demo civil court", number: "DEMO 1/2025", parties: "Demo Kiran and Demo Meera", about: "Whether plot 102 could be sold.",
      lastKnown: { date: "2025-06-01", text: "Notice received. Reply due.", sourceIds: ["summons"] }, nextDate: "2025-07-10", whereRecorded: "online",
      lookups: [{ label: "eCourts", url: "https://services.ecourts.gov.in/", steps: ["Choose Case Status, then Case Number.", "This demo number will not be found, because the case is invented."] }],
      parcelIds: ["demo-102"],
    },
  ],
  findings: [
    { id: "f1", priority: "first", title: "Plot 101 is declared at 44 dismil and recorded at 40", detail: "The form is 4 dismil over the khatiyan.", action: "Measure the plot, then correct the form or ask for the record to be checked.", parcelIds: ["demo-101"], sourceIds: ["khatiyan", "form"] },
  ],
  sheets: [
    { id: "cs", placeId: "namakpur", survey: "cadastral", title: "Demo first survey sheet", origin: [69.799, 23.949], lines: [[0, 600, 3000, 0], [0, 1200, 3000, 0], [0, 2200, 3000, 0], [600, 0, 0, 2600], [1500, 0, 0, 2600], [2700, 0, 0, 2600]], labels: [[1000, 900, "44"], [2100, 1700, "145"], [1000, 1700, "151"]], sourceIds: ["old-map"] },
    { id: "rs", placeId: "namakpur", survey: "revisional", title: "Demo later survey sheet", origin: [69.799, 23.949], lines: [[0, 700, 3000, 0], [0, 1200, 3000, 0], [0, 2200, 3000, 0], [700, 0, 0, 2600], [1300, 0, 0, 2600], [2700, 0, 0, 2600]], labels: [[1000, 950, "101"], [2000, 1700, "102"]], sourceIds: ["old-map"] },
  ],
  divisions: [
    { placeId: "namakpur", old: "145", dismil: 335.07, ring: [[69.8005, 23.9502], [69.8017, 23.9502], [69.8017, 23.9512], [69.8005, 23.9512]], sourceIds: ["old-map"], pieces: [
      { plot: "102", percent: 60, dismil: 201.04, inside: 100, ring: [[69.8005, 23.9502], [69.80122, 23.9502], [69.80122, 23.9512], [69.8005, 23.9512]] },
      { plot: "103", percent: 40, dismil: 134.03, inside: 100, ring: [[69.80122, 23.9502], [69.8017, 23.9502], [69.8017, 23.9512], [69.80122, 23.9512]] },
    ] },
  ],
  highlights: [
    {
      id: "asha", title: "Demo Asha and Demo Meera, partition of 1991", detail: "Three lines of the invented partition paper.", sourceIds: ["partition"],
      items: [
        { parcelId: "demo-101", label: "Old 44", dismil: 37.5, oldPlots: ["44"], nowPlots: ["101"], old: [[[69.7996, 23.9496], [69.8005, 23.9496], [69.8005, 23.9502], [69.7996, 23.9502]]], now: [[[69.7997, 23.9497], [69.8003, 23.9497], [69.8003, 23.9502], [69.7997, 23.9502]]], sourceIds: ["partition"] },
        { parcelId: "demo-102", label: "Old 145", dismil: 60, checks: [{ step: "The number on the map", found: "The demo map site also says 102.", result: "agrees", sourceIds: ["map-site"] }, { step: "The self-declaration form", found: "The form gives 35 dismil, not 60.", result: "differs", sourceIds: ["form"] }], oldPlots: ["145"], nowPlots: ["102"], old: [[[69.8005, 23.9502], [69.8017, 23.9502], [69.8017, 23.9512], [69.8005, 23.9512]]], now: [[[69.8003, 23.9502], [69.8017, 23.9502], [69.8017, 23.9512], [69.8003, 23.9512]]], sourceIds: ["partition"] },
        { parcelId: "demo-old-51", label: "Old 51", dismil: 9.4, oldPlots: ["51"], note: "This number is on neither demo sheet.", sourceIds: ["partition"] },
      ],
    },
  ],
  shapes: [{ id: "s1", parcelId: "demo-101", name: "Namakpur 101", corners: [[69.7998, 23.9498], [69.8002, 23.9498], [69.8002, 23.9502], [69.7998, 23.9502]], method: "drawn", savedAt: "2026-01-15" }],
});
