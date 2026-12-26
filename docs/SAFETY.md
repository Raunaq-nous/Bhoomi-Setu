# Bhoomi Setu Safety, Privacy, and Prototype Boundaries

## Hard boundaries

This repository is an independent hackathon prototype and ships with synthetic/mock data only. One page, My Land (`/land`), can open a person's own land file in their own browser; see below. The repository, server and database must not:

- access, scrape, crawl, reverse-engineer, or automate government websites or undocumented APIs;
- submit, track, or prepare an actual government application, claim, objection, payment, or OTP flow;
- request, receive, retain, or process real Aadhaar, PAN, bank/payment, or private land-record data;
- determine legal ownership, inheritance rights, title validity, or legal outcomes; or
- claim Government of Bihar affiliation, endorsement, operation, or branding.

## Implemented safeguards

- `PROTOTYPE_MODE = "synthetic-demo"` is a centralized server-side boundary. Case creation rejects non-`DEMO-...` identifiers and unlabelled/prohibited sensitive-looking case text; it is not an identity system.
- The UI identifies the product as an independent prototype using synthetic demo data and not legal advice.
- Seeded records and attachable fixtures are synthetic and labelled with demo identifiers.
- The current document path attaches only bundled fixtures; there is no arbitrary file-upload endpoint.
- `MockGovernmentAdapter` has no network behaviour and labels its output synthetic/non-official.
- Verification uses terms such as `POTENTIAL_ISSUE` and `INSUFFICIENT_EVIDENCE`; it does not pronounce a record invalid or name an owner.
- Every verification result keeps its source document references and evidence text.
- The review packet is a local MOCK preparation record. Marking it ready for review freezes local editing; it does not send, export, print, or submit anything.
- Demo reset is limited to the two built-in seed IDs and is not a generic delete operation; it cannot target an arbitrary created case.
- Parcel geometry is restricted to server-seeded fictional GeoJSON. It is labelled synthetic, is not an official cadastral boundary, and is never used to infer ownership, possession, encroachment, or a legal result.

## Phase 18 official-record boundary

- Official-record lookup uses only server-bundled synthetic fixtures. It does not scrape, call, or search a live Bihar government system or any real citizen record source.
- Every fixture is explicitly non-authoritative: its metadata is `authoritative=false` and its provenance is `SYNTHETIC_OFFICIAL_FIXTURE`.
- Importing a fixture is only a local, case-scoped context link. It does not modify government records, submit anything to an authority, change ownership, or create legal evidence.
- Imported official-style records are stored separately from ordinary citizen-side documents. They never overwrite, replace, or silently append to the `documents` collection.
- The import does not alter deterministic verification truth. It also cannot alter Phase 17 area sources, pairwise comparisons, or comparison summary; Phase 17 stays limited to historical/document, Survey/Parcha, and mapped-geometry sources.
- Identity matching is deterministic server code. Gemini and OpenAI are not required and do not decide whether a match, mismatch, or import exists.

The safe no-match message, **“No synthetic fixture matches these identifiers.”**, means only that the bundled demo fixtures contain no match. It never means that no real land record exists.

## My Land page boundary

`/land` is the one place a person can look at their own real records.

- The land file is opened and checked in the browser. No route, server action or database in this repository receives it.
- **Connect Google Drive** is optional. The browser then keeps the land file, papers and photos in a folder in the person's own Drive, sending them straight to Google. The app asks for the `drive.file` permission, which covers only files the app itself made. The server handles the sign-in: it keeps Google's long-lived token encrypted in an httpOnly cookie on that device and hands the page tokens that last an hour. It does not store or log either.
- Two devices edited apart are joined on the next sync: additions from both are kept, and the newest change to a photo or paper wins. Something deleted from the land file on one device can come back if the other device had also changed.
- The copy the page keeps is in that browser's IndexedDB. **Remove from this device** deletes it. It is not encrypted, so anyone using the same browser profile can read it.
- Papers a person adds are kept in the same browser storage and go nowhere else unless Drive is connected. From a ZIP, only papers the land file names are kept. The rest are listed by name and left out, so identity cards in the same folder are not stored by accident.
- Photos taken on the land are kept the same way. The page reads the place and date inside the photo. When there is none and the photo was just taken, it asks the phone for its location once. The original file is kept unchanged, so sharing a photo also shares any place stored in it.
- Ask searches on the device. **Get a written answer** is separate: on a button press the browser sends the question and the lines shown on screen to Google's Gemini with the person's own key. Those lines can hold names and plot details, and the page says so first. The key stays in this browser. The answer's citations are checked against the lines sent, but its wording is not.
- A file with something that looks like an Aadhaar number is refused before it is stored. This is a pattern check, so it cannot catch every form of personal data.
- Satellite pictures come from Esri. Esri's servers see which map area is viewed, as they do for any web map. Plot numbers, names and boundaries are not sent.
- Google Maps and Google Earth open only when the person clicks, and that link carries the plot's coordinates.
- Case and mutation lookups are written steps with links. The person searches the official site and types in what they found. The page does not call, scrape or automate those sites, and does not solve their captchas.
- The page says who a paper records as holder. It does not say who owns the land. Areas drawn on a satellite picture are estimates, not a survey.
- `private/` and `*.landpack.json` are ignored by git. Only the invented example belongs in the repository.

## Extraction and AI guardrails

Gemini or OpenAI extraction is optional, server-side, and only applicable to synthetic fixture text. The selected provider may suggest structured candidate fields, but accepted fields require schema validation, evidence-span validation, and semantic grounding against labelled source text. The deterministic verification service—not an LLM—decides whether a comparable discrepancy exists.

The application does not send arbitrary user uploads to a model provider because arbitrary uploads are not supported. Provider errors return safe citizen-facing failures without credentials, stack traces, database paths, raw SQL, or provider internals.

## Current local-data limitation

Case state is stored in local SQLite for the prototype. The application has no authentication, session boundary, tenant isolation, production retention/deletion workflow, encryption-at-rest deployment configuration, or production incident-response controls. Case-scoped resource validation prevents a nested document or packet ID from being used under a different selected case; it is not privacy, access control, or tenant isolation. Do not use the case workspace with real information.

## Future work, explicitly not implemented

Future production work would need authenticated access, tenant isolation, managed encrypted storage, retention controls, redacted telemetry, controlled uploads, malware/content checks, human review, and approved documented government interfaces. Those controls cannot be inferred from the current local prototype.

## Misuse review

| Risk | Current mitigation |
| --- | --- |
| Output is treated as official or legal | Persistent prototype language, non-legal wording, source traceability, and no submission path |
| Real records are added to the case workspace | Bundled synthetic fixtures only; no arbitrary upload control |
| A private land file leaks | My Land keeps it in the browser, has no upload route, refuses Aadhaar-like numbers, and git ignores land files |
| A boundary drawn by hand is read as a survey | The page labels drawn areas as estimates and shows them beside the recorded area |
| Extraction invents a fact | Candidate validation, source spans, semantic grounding, and accepted-fact persistence boundary |
| A missing fact becomes a false discrepancy | Deterministic `INSUFFICIENT_EVIDENCE` outcome |
| Government affiliation confusion | Independent brand, no government logos, no live integration |
| Synthetic map is mistaken for a cadastral record | Persistent synthetic-boundary wording, no real geometry source, and no map-derived legal/discrepancy result |
| Cross-user privacy expectation | Explicit local-prototype limitation; P1-09 authentication/session/tenancy is deferred |

## Release checklist

- [ ] No real land file, name, plot number or coordinate is in the diff.
- [ ] All visible fixtures, people, identifiers, maps, and parcels are synthetic.
- [ ] No live government API clients, scraping code, or official logos are added.
- [ ] No secrets or `.env` files are committed.
- [ ] No screen describes a potential issue as a legal conclusion.
- [ ] New documentation distinguishes implemented prototype behaviour from future production work.
- [ ] Any future upload or export feature is reviewed against these boundaries before implementation.
# Synthetic parcel comparison safety

Parcel Intelligence uses only synthetic documents and synthetic GeoJSON. Its area tolerances are illustrative demo policy, not government, legal, statutory, cadastral, or measurement standards. A mapped boundary is contextual and does not prove ownership, possession, encroachment, or record correctness.

## Synthetic imagery context

Earth-observation visuals are locally generated synthetic context scenes, not satellite, government, cadastral, or Google imagery. Their deterministic indicators are presentation context only. They do not establish ownership, possession, encroachment, construction legality, boundary correctness, mutation, or official survey status; they do not affect verification or area comparison. No external imagery API, provider token, scraping, or machine analysis of third-party map tiles is used.
