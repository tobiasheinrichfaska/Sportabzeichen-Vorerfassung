# CLAUDE.md — Sportabzeichen-Vorerfassung

> Workspace-wide conventions (language, git, build, architecture, testing, collaboration):
> [`c:\skripte\private\general stuff\CLAUDE.md`](../../private/general%20stuff/CLAUDE.md)

---

## Project overview

Vorerfassung (pre-capture) for the Deutsches Sportabzeichen — **regular (DOSB conditions) and
for Menschen mit Behinderung (MmB, DBS conditions)** — as **one offline HTML file** with local
storage (browser draft + saved JSON file). Public repo (AGPLv3 + commercial).

Core idea (Tobias, 2026-11-01): select **athletes** (one, a group, all — MmB athletes carry their
_possible_ Behinderungsklassen) and **exercises** (one, a Disziplingruppe, all); the app shows,
**by athlete or by exercise**, which combinations are possible and under which requirement; where
an athlete's possible classes lead to different requirements, the class is marked **decisive**.
Measurements are captured right there. Every exercise has a **help entry**. A **stopwatch**, a fast
**tally counter** and a **metronome** measure exercises directly. **Verbandsabzeichen** (Kap. 8.4)
are deliberately **not** part of the project (Tobias, 2026-11-01; tab, Taekwondo scheme, badge list
and `BadgeRecord` removed — last state in commit `dccb37d`).

**Platform:** web — one HTML file, two builds: the plain file (`npm run build` → `dist/`, runs from
`file://`) and the **hosted app** to install on the home screen (`npm run build:hosted` →
`dist-hosted/` + service worker, manifest, icons), iPad/iPhone/Android/desktop
**Language:** TypeScript + React 19
**Architecture:** Vite 8 + `vite-plugin-singlefile` (pattern of `public/Fragebogen`).
`src/logic/` is UI-free and fully unit-tested; `src/io/` wraps browser APIs (localStorage, file
download/upload, service worker); `src/ui/` renders and dispatches only. A build step adds a
hash-based Content-Security-Policy that forbids every network connection from the page
(`src/build/csp.ts`; the hosted profile only adds its own worker and manifest). Navigation:
**Reibräder** taken over from `private/TKD-Trainerbuch` (see below).

---

## Standalone app (Tobias 2026-11-10)

„Erstelle die App, komplett zum Standalone-Betrieb … Schwesterordner zu den anderen beiden auf der
Kanzlei gehosteten Apps … Datenübertragung an ein anderes Gerät und Zusammenschluss mit anderen
Geräten für einen Prüfungstag vorsehen, vorerst leer … Navigation: unsere neue Rad-Navigation …
eine Gruppe Kinder eingeben, sehen, welche Abnahmen ich machen kann, den Übungsaufbau ansehen,
Zeiten bzw. Leistungsdaten erfassen. Die Kinder werden mit Vornamen und Geburtsjahr angelegt.“
Later the same day: „Beachte, dass die App, wenn sie einmal berechtigt aufgerufen wurde, auch
außerhalb des Büronetzes aufgerufen werden können soll, ohne ein Login zu erfordern.“

**Decisions (2026-11-10):**

- **Limit tables go into the hosted file** (his choice „Mit Tabellen, geschützt“): the folder is
  protected like the other two apps (office IPs or tester login), the app names the rights of
  DOSB/DBS; before other examiners get access he clarifies it with DOSB/DBS. The public repo still
  never holds the tables (`catalog/local/`, `dist-hosted/` gitignored).
- **Page tree** (his „So bauen“): six areas of three — Vorbereiten (Gruppen · Kinder · Möglich —
  since 2026-11-18 · Planen, see below),
  Übungen (Aufbau · Möglich · Klassen), Abnahme (Stoppuhr · Erfassen · Zähler), Werkzeuge (Zähler ·
  Stoppuhr · Metronom), Ergebnis (Je Kind · Gruppe · Erfassen), Geräte (Datei · Übertragen ·
  Prüfungstag). „Übertragen“ and „Prüfungstag“ are built (2026-12, see „Übertragen“ and „Prüfungstag“ below).
- **Children:** first name + birth year (Jahrgangsprinzip: age = exam year − birth year); the sex
  is needed too, because every table has w/m columns.

**Phases (all built 2026-11-10):** 1 wheels + hosted app + folder (`791059d`, uploaded) · 2
children and groups (`60ce27d`) · 3 limits (model change (a), subclasses, converter with the
official corrections) and „Möglich“ + 4 „Erfassen“, „Je Kind“, „Gruppe“ (`f6cf677`, uploaded with
the tables — Tobias needed „zeitnah eine erste App zum Installieren, damit ich das Gerät
freischalten kann“) · 5 „Aufbau“ (see below). Built 2026-12: „Übertragen“, „Prüfungstag“.

### Exercise setup „Aufbau“ (phase 5, 2026-11-10)

- Every exercise's `help.text` holds paragraphs „Aufbau: …“, „Ablauf: …“ and, for MmB exercises
  where the DBS handbook adds something, „MmB: …“ (`helpParagraphs`), `help.source` the exact
  chapters. Written **in our own words** from the Prüfungswegweiser 2026, the Erweiterter
  Leistungskatalog 2026 and the DBS handbook (rendered pages where pypdf mixed text layers), no
  limit values (guard test: no level followed by a number). What the sources leave open is not in
  the text but in `docs/aufbau-offene-punkte.md` (37 exercises with open points) — to clarify.
- Page „Aufbau“ (`SetupPage.tsx`): „Für <Gruppe>“ (only what the group can do) or „Alle Übungen“;
  the same text folds out under each exercise of „Möglich“ and „Erfassen“ (`SetupText`).
- Found while writing: the DBS handbook (4.29) scores Zielwurf by ring points 1/3/6, best 5 of 6 —
  measure `points` again (the platform calls it a count).

### Children and groups (phase 2, 2026-11-10)

- **File format version 2:** `Athlete.birthYear` replaces `birthDate`, `lastName` is optional.
  Version-1 files are read (`READABLE_VERSIONS`): a readable date becomes its year, an unreadable
  one is named („Geburtsdatum ungültig“), an empty last name goes, a filled one stays; written as 2.
- `src/logic/children.ts`: `checkChild` (first name ≤ 40, four-digit birth year, at least 6 in the
  exam year, plausible, w/m — every reason at once), `newChild`, `groupMembers` (by first name, then
  year), `childLabel` (birth year added where names repeat), `twinHint` (same name + year: added
  only on the second press), `currentGroup`, `onlyInGroup`, `checkGroupName`. Reducer actions
  `addChildToGroup` and `removeGroupWithChildren` (children only in that group go with all their
  values; children in another group stay).
- Pages „Gruppen“ (`GroupsPage.tsx`) and „Kinder“ (`ChildrenPage.tsx`): choices are tapped, no
  drop-downs; the shown group (`GroupSwitch.tsx`) is remembered in localStorage
  `sportabzeichen-vorerfassung:gruppe` and holds for „Kinder“, „Möglich“, „Erfassen“, „Je Kind“,
  „Gruppe“. MmB per child: possible classes as buttons (subgroups where the catalog has them) and
  the consent for health data. Ids: `src/io/ids.ts` (`crypto.getRandomValues`, also on file://).

### Limits, „Möglich“, „Erfassen“, results (phases 3–4, 2026-11-10)

- **Model change (a) done:** own exercises where the platform has another measure kind —
  `swim-sprint-minutes`, `handbike-sprint`; MmB Drehwurf/Schleuderball are the regular
  `rotation-throw`/`sling-ball` (tracks regular + mmb, `rotation-sling-mmb` gone); new
  `football-target` (class E) and the **Erweiterter Leistungskatalog Koordination** 6.4.7.1–4
  (`ball-grip`, `kick-catch`, `t-run`, `coordination-ladder`, regular from 6); Zielwurf and
  Fußballzielstoß count ring points (DBS-Handbuch 4.29: 1/3/6, best 5 of 6 — the platform calls it
  a count); Kegeln „Asphalt“. `spaz.json` now `complete: true` (badges deliberately left out).
- **Variants:** several requirements may apply to one case when their `label` differs (Kegeln
  Asphalt/Bohle/Bowling/Schere, a distance or Dauerschwimmen …): `Combination.variants[].options`,
  `Measurement.variant`, `chooseOption` (only one → no choice; several without a choice →
  `variantUndecided`, never a guess). Overlap check per case + label, bucketed (17 669 rows).
- **Converter** `npm run katalog:lokal` (`tools/katalog-lokal.ts`, `tools/localCatalog.ts` with
  its tests — kept in the private companion repo, gitignored here) builds `catalog/local/` (limits
  in card notation, classes with subgroups); writes nothing on any problem. Details in the private companion repo (`docs/privat/plattform-abgleich.md`).
  Logic imports carry `.ts` endings so Node runs the converter directly.
- Pages: „Möglich“ (`PossiblePage.tsx`, logic `overview.ts`: je Übung / je Kind, variants, „Klasse
  entscheidet“, groups without any exercise in red), „Erfassen“ (`CapturePage.tsx`, logic
  `capture.ts`: exercise chips by group, class and variant chips where needed, live level, ⏱ takes
  the next finish time of the stopwatch, counter value, attempts with level and delete), „Je Kind“
  and „Gruppe“ (`ResultPages.tsx`: level per group with what counts, choose the counting attempt,
  swim proof year, first time, notes; the group as a table).

### Ready for the phone (2026-11-10, before Tobias' live test with four children on 2026-11-11)

Tobias: „setze nun um was geht, ich möchte auf dem Handy so viel wie möglich testen können. Morgen
möchte ich live mit 4 Kindern testen und erfassen.“

- Times with the phone's number pad: min:sec also takes a comma or point („4,05“ = 4:05; seconds
  always two digits, so „4,5“ stays an error).
- Inputs at 16 px (below it the iPhone zooms into every focused field — found in WebKit).
- „Als Datei speichern“ goes through the share sheet where it takes files (iPhone „In Dateien
  sichern“), else a download (`saveText`); „Zuletzt als Datei gesichert: …“ and the status line
  „Nicht als Datei gesichert“ while measurements are newer than the last save.
- Persistent storage asked for at start (`src/io/persistence.ts`), the answer shown on „Datei“.
- „Erfassen“: every finish time of the stopwatch as a button per child (who got which: ✓).
- „Beispielgruppe mit 4 erfundenen Kindern“ on „Gruppen“ (`exampleChildren`) to try everything.
- Requirement lookups indexed per case (`findRequirements`, WeakMap per requirement list).
- `dispatch` builds on the newest workbook (ref), so several changes in a row never drop one.
- Measured: Chromium 20–30 ms per page change, 14 ms per keystroke; Playwright's WebKit on
  Windows ~8× slower (no JIT) — not the app. Rehearsal script in WebKit as iPhone 13 passed (example
  group, comma time, stopwatch buttons, save, reload). Live-test guide: `manual_tests/07_live_test.md`.

### Merging two workbooks (2026-12, logic only)

Tobias: „NIE automatisch verschmelzen, immer nachfragen; nichts geht verloren“; removals „fragen wie
bei Dubletten“. UI-free; the page „Übertragen“ uses it (see below).

- `src/logic/merge.ts`: `planMerge(local, incoming)` → `MergePlan` (`neu`, `gleich`, `konflikte`,
  `kandidaten`, `loeschvorschlaege`, `wiederherstellungen`, `warnungen`, plus `eingehend`);
  `applyMerge(local, plan, decisions)` → `{ ok, workbook }` or `{ ok: false, errors }`; reducer action
  `merge`. Both rest on one pass, so a plan can never disagree with its application.
- Rules: same id = same record; measurements united by id (another value for the same child and
  exercise = two attempts); a child with another id but the same first name + birth year + sex is a
  **candidate** — undecided means „anderes Kind“, „dasselbe Kind“ (`decisions.kinder[incomingId] =
localId`) rewrites the id in measurements, groups, plans, profile choices and manual assessments;
  differing fields of one child (`stammdaten`, `klassen`, `einwilligung`, `schwimmnachweis`) keep the
  local value unless `decisions.felder['<id>:<feld>'] = 'eingehend'`; a consent „ja“ is never replaced
  by „nein“; groups: members united, same-named groups of another id only by `decisions.gruppen`;
  plans united; profile choices and manual assessments in conflict stay local and are only shown;
  another exam year needs `jahrBestaetigt`; references to missing children are refused and named.
- **Removal marks:** `Workbook.removed?: {kind: 'athlete'|'measurement'|'group', id, at}[]` (file format
  stays 2, old files load unchanged, checked in `fileFormat.ts`, written by `removal.ts` helpers used
  by the reducer; actions take `at` — required since the page „Übertragen“ — and the UI passes the time). A mark of the other device
  for something still here is a `loeschvorschlag` (`decisions.loeschen['<kind>:<id>'] = true` removes,
  with the usual cascade); something removed here that the other device still has is a
  `wiederherstellung` (stays removed unless `decisions.wiederherstellen`). Marks for things already
  gone here are taken over so a third device learns of them.
- **Remembered answers (2026-12, Tobias „beides umsetzen“):** (1) „dasselbe Kind“ is kept as
  `Workbook.aliases` (`{id: the other device's id, athleteId: local child}`, optional, format stays 2,
  checked in `fileFormat.ts`, drops with the child in `removal.ts`). Next time `run` recognises an
  incoming id that is a local alias — or, the other way round, a local child that the received file's
  aliases name — without a question (`plan.erkannt`, text `recognizedLines`); differing fields are
  asked as before, local stays; „anderes Kind“ is never kept; same data twice = „Neu: nichts“.
  (2) A restore leaves `Workbook.restored` (`{kind, id, at}`; `at` = `decisions.am`, the time of the
  merge the UI passes, else the removal's time). A removal mark that is not newer than a restoring of
  the same thing (either side's) is answered: no removal proposal, and a device that still holds
  such a mark takes the thing back without a question (nothing is deleted, the earlier decision
  counts); a newer mark (also a fresh local removal, which drops the restoring) is a question again.
  Marks and restorings keep the latest time per thing; group transfers carry only those of the sent
  children/values/groups. Tests: `tests/logic/mergeMemory.test.ts` (random orders over four devices).
- Known edges: a class taken over from the other side that a local measurement still points to is
  dropped from that measurement (value kept, warning); group membership removals are not marked (members
  are united); the interface is the page „Übertragen“ below.

- **Audit fixes (2026-12-03, branch `fix-audit-merge`):** removal marks know aliases — removing a
  child leaves a mark on every id it is remembered under (`removal.ts`), and `merge.ts` resolves
  athlete marks and gone-here checks over the linked ids of both sides (`sameIds`), so a removal
  is offered for the local child and a removed child never returns from another id unasked. A
  remembered target that the incoming workbook holds itself is asked as a candidate. „Behalten“
  (the shown default too) is stored as a restoring at the merge time, so the same mark is not
  asked again (a newer one is). Marks carry optional `athleteId` (measurement) / `groupIds`
  (child), so `selectGroups` sends the marks of the sent groups (format stays 2); `fileFormat`
  demands ISO times in marks and restorings (a garbage `at` is refused with a named message);
  `notBefore` compares by value (one unreadable time never counts as newer). `session.ts`:
  `Object.hasOwn` for sources, devices in two spellings are united on reading, and a failed
  `recordMerge` (full storage) shows a message. Tests: `tests/logic/mergeAudit.test.ts`.

### Übertragen (page „Geräte › Übertragen“, 2026-12)

Tobias: QR right away, the text way as the base, **always ask** on doubles and removals, never
automatically. UI only renders; the rules stay in `src/logic/` (`transfer.ts`, `merge.ts`, `qr.ts`).

- **Send** (`TransferPage.tsx`): „Ganze Mappe“ or one/several groups (`sendPlan`, `toggleSendGroup`),
  then „QR-Codes zeigen“ (`QrLoop.tsx`: one code, changes every `LOOP_MS` 1.2 s, „3 von 6“,
  Pause/Weiter/Zurück/Vor, „Groß zeigen“ = white full screen over the wheel, always dark on white,
  size „Standard“ 640 / „Gröber“ 360 characters per code), „Als Text kopieren“ (clipboard, else a
  visible field to copy by hand), „Teilen“ (a `.uebertragung.txt` through `saveText` — share sheet
  with files, else a download) and „Ganze Mappe als Datei speichern“ (the page „Datei“'s way).
- **Receive:** „QR scannen“ (`QrScan.tsx` on `scannerStarten`/`claimCamera`; progress „4 von 6, es
  fehlt 2“; a repeated code is ignored without a word, a foreign/damaged one is named; the camera ends
  after the last part, on „Kamera aus“ and when the page is left), „Text einfügen“ (`readTransferText`),
  „Datei öffnen …“ (a saved workbook **or** a transfer text — told apart by its first character;
  merged, never replacing).
- **Preview** (`TransferPreview.tsx`, texts and defaults in `src/logic/transferView.ts`, tests in
  `tests/logic/transferView.test.ts`): „Neu: …“ / „Schon vorhanden: …“ from `previewMerge` (the plan
  under the answers so far, so the numbers follow them); every doubtful child („Dasselbe Kind“ /
  „Anderes Kind“ — unanswered counts as another child and says so in red plus „Offene Fragen“), same-named
  group („Zusammenlegen“ / „Eigene Gruppe“), differing field per side (consent „ja“ → „nein“ locked with
  a note), removals of the other device („Behalten“ default / „Auch hier löschen“), restores („Gelöscht
  lassen“ default), another exam year (checkbox; „Übernehmen“ stays disabled without it). „Übernehmen“
  calls `applyMerge` first (errors shown), then `dispatch({ type: 'merge', … })`; then a summary
  from the real before/after (`mergeResultLines`) and „Als Datei speichern“.
- **Removal actions carry `at`** (type `at: string`, no longer optional): all call sites in `src/ui`
  already passed `new Date().toISOString()`, tests now pass `at` too.
- Memory only: the received workbook, the decisions and the codes live in the page's state — leaving
  the page loses an unfinished preview (the camera and the loop timer end with it); nothing is stored
  but the workbook.
- Added `previewMerge` to `merge.ts`; the QR loop and the scanner are not swiped over (`.qr-loop`, `video`
  in `eigeneGeste`). The bundle grew from 435 kB to 621 kB (jsQR + qrcode-generator, gzip 135 → 202 kB);
  CSP unchanged (camera needs no `media-src` for a stream), `tools/pruefe-ohne-grenzwerte.ts` green on
  all three builds.
- **Checked in Chromium** (iPhone 13 size, Playwright; script not kept): A shows the loop (3 codes for 40
  children / 120 values, each read back with jsQR, moves by itself, pause holds, dark mode white ground,
  big view); B scans **the codes of A's screen rendered as a fake camera video** (a y4m made from A's
  own SVGs, looped by Chromium's fake device) → preview in ~3 s → „Übernehmen“ → stored workbook equal
  to A's; same data again = „Neu: nichts“; camera tracks `ended` after completion and on „Kamera aus“.
  Text way with a double (same Leo on both), a group of the same name and a removal mark: defaults
  keep everything (Leo twice, value kept, groups apart), decided answers merge Leo, unite the groups and
  delete the value (mark kept); clipboard and its fallback, „Teilen“ download, `.txt` and saved-workbook
  files, garbage text, another year (disabled until confirmed). **Not really tested:** a phone camera
  filming a screen (focus, moiré, light), iPhone Safari/home-screen camera, `BarcodeDetector` (absent in
  this Chromium — only the jsQR path ran), the share sheet. MT-49.

- **Audit fixes (2026-12-02, branch `fix-welle6`):** the scanner drops BarcodeDetector for jsQR when
  `detect()` fails or `getSupportedFormats()` lacks `qr_code`, rests twice as long as a jsQR frame
  took (frames ≤ 800 px) and lets go of the camera claim at once on abort (`signal`, so a quick
  off/on or the doubled dev effect can claim again; a late stream is stopped). `src/logic/scanReceive.ts`
  throttles the same foreign-code note (`NOTE_GAP_MS`) and starts over after a failed assembly
  („Von vorn“ also after an error). `latestOnly.ts`: an answer packed for an older selection/size
  is dropped. „Übernehmen“ goes through `mergeInto` on the app's newest workbook (a refusal is shown,
  never swallowed by the reducer). `receiveCamera` (`io/cameraStart.ts`) stops a Zielvideo stream that
  arrives after unmount. `inflate` is capped at `MAX_INFLATED_BYTES` 64 MB (`TransferTooLargeError`,
  German message); a broken stream no longer leaves an unhandled rejection. `selectGroups` carries
  removal marks only for the sent children/values/groups (so a group transfer never offers deletions
  of other groups' things; whole-workbook transfers still carry all). The deletion question for a
  child names what goes with it (`removalConsequence`: values, plans, assessments here); the restore
  question carries the time of the removal here (`at` was empty). Open for Tobias (not changed): the
  answer „dasselbe Kind“ is not stored, so the next comparison asks again; and no convergence trace
  after a restore.

### Prüfungstag (page „Geräte › Prüfungstag“, 2026-12-03)

Tobias: „Zusammenschluss mit anderen Geräten für einen Prüfungstag“, any order, „Stand je Gerät“,
always ask, nothing lost. Kept lean: the page **merges nothing** — every transfer and every question
stays on „Übertragen“ (`merge.ts`, `transfer.ts` untouched).

- `src/logic/session.ts` (UI-free, `tests/logic/session.test.ts`): `SessionState` = this device's
  name (`checkDeviceName`, ≤ 30, no control characters, „keine Personennamen“) + `partners` (per other
  device the last merge as **numbers only**: time, source QR/Text/Datei, counts of the received
  workbook, counts here right after, what was added, number of merges) + `pending` (merges not yet
  assigned to a device, ≤ 20). `mergeRecord`, `addPending`, `assignPending` (same name in any case =
  same device, the newest merge shows), `newSince` („neu hier“ = counts now minus counts right
  after the merge, so **at least** — removals can hide some; no ids and no data are kept),
  `partnerLines`, `newDay`, `parseSession`/`serializeSession` (garbage → empty state).
- Storage: own localStorage entry `sportabzeichen-vorerfassung:pruefungstag` (`src/io/pruefungstag.ts`,
  `readSession`/`writeSession`/`recordMerge`), not in the workbook, file format unchanged.
- `TransferPage` got an optional prop `onMerged` (`MergedInfo`: source, before, after, incoming) called
  after a successful „Übernehmen“; `App` passes `recordMerge`, which files the merge as „pending“.
  The other device cannot be known (a workbook carries no device name), so the page „Prüfungstag“
  asks once per merge „Von welchem Gerät?“ (chips of known names or a new name; „Verwerfen“).
- `PruefungstagPage.tsx`: device name, „Stand je Gerät“ with the lines of `partnerLines`, the open
  merges, the way of the comparison in words (both devices › „Übertragen“, send/scan, preview, back
  here, other direction), „Neuer Prüfungstag“ (clears this list only). `PlannedPage` is gone, no page
  is „geplant“ any more (the mechanism in `baum.ts` stays).
- **Left out on purpose:** a jump button to „Übertragen“ (the app has no programmatic navigation —
  the text names the wheel), a shared exam-day id between devices (no hosting, no sync), stored
  copies of received workbooks (only counts), a „who did what“ time comparison by measurement date
  (dates are days only, counts are honest). Checked in Chromium at iPhone size, light and dark
  (stored state, assigning, no horizontal scroll). MT-50.

### Expected values and plans (2026-11-10)

Tobias: „wenn ich eine Übung anklicke, den Aufbau sehen und für ein Kind auch gleich die Werte, die
erwartet werden … auswählen, dass die Übung von dem Kind gemacht werden wird“.

- `Workbook.plans` (`Plan` = athleteId + exerciseId, file format stays 2 — an older file gets an
  empty list, a plan must point to a known child and exercise, no duplicate), reducer `togglePlan`,
  `removeAthlete` takes the child's plans. Plans plan the stations; the evaluation ignores them.
- `expectedValues(combination, exercise)` (`overview.ts`): per variant (and per class where it
  decides) the limits in card notation; Bronze equal to Silber shown as „–“ (the converter's „no
  Bronze“), Gerätturnen „nach Ausführung“. UI `ExerciseBits.tsx` (`ExpectedValues`, `PlanToggle`).
- „Möglich“: tapping an exercise (je Übung: per child; je Kind: per exercise) shows the expected
  values, „Macht diese Übung“ and the setup. „Erfassen“: exercise buttons carry the number of
  planned children, „Geplante (n)“ / „Alle, die können (m)“, planned first with „✓ geplant“ and
  their expected values at the station. „Je Kind“: „geplant: …“ per Disziplingruppe. MT-35, MT-36.

### „Planen“ instead of „Möglich“ in „Vorbereiten“ (2026-11-18)

Tobias: „Prüfe den Bereich Vorbereiten – wie sinnvoll ist der Punkt ‚Möglich‘ hier?“ – review: the
step belongs there, but in „Vorbereiten“ the work is planning, and „Möglich“ was slow for it (one tap
per child and exercise inside a fold full of values and setup, no overview of the plan) – „Go“.

- Page tree: Vorbereiten = Gruppen · Kinder · **Planen**; „Möglich“ stays in „Übungen“ (middle).
  A stored place `vorbereiten/moeglich` no longer exists → the wheel opens (as for any gone page).
- `PlanPage.tsx`: per Disziplingruppe the exercises someone can do; folded open: „Alle, die können
  (n)“ / „Keins“ and a chip per child (red border: the child has nothing planned in this
  Disziplingruppe yet). On top „Stationen am Tag“, „Noch nichts geplant in: <Kind> – <Gruppen>“,
  „Kann noch nichts: …“ and plans no longer possible (age/class changed) with „Plan entfernen“.
  No values, setup or Ausführung there — those stay on „Möglich“.
- Logic: reducer `setPlans` (several children, one exercise, on/off; unknown skipped, never
  doubled, unchanged → same state), `planOverview` (overview.ts: stations, gaps, stale — a stale
  plan is named, not counted, never dropped silently). File format unchanged.
- „Möglich“ remembers „je Übung“ / „je Kind“ (localStorage `sportabzeichen-vorerfassung:moeglich-ansicht`).
- Checked in Chromium at iPhone size, light and dark, with the example group and the local package
  (stations, gaps, „Erfassen“ counts, remembered view, no horizontal scroll). MT-44.

### Durchgang and Zuordnen (2026-11-18)

Tobias: „Entfallen dann Werkzeuge komplett? Und bei der Abnahme Menschen auswählen, für die abgenommen
wird – entweder einen oder mehrere. Bei mehreren … jede Person als Button? Oder besser mit Kamera?“ –
proposal (Werkzeuge stay: the public file has no limits, training, free beat; Abnahme gets a run and
the assigning; one big „Zieleinlauf“ by default, names as finish buttons for runners who arrive
apart, the Zielbild for close finishes) – „Ja, so bauen … Durchgang würde das passende Werkzeug
zeigen und Zuordnen die Ergebnisse zuordnen, falls nicht per Knopf geschehen … für Push-Ups oder
andere Wiederholungen braucht es getrennte Zählfelder“.

- Page tree: Abnahme = Erfassen · **Durchgang** (middle) · **Zuordnen**; Stoppuhr and Zähler only in
  „Werkzeuge“ (the stored places `abnahme/stoppuhr`, `abnahme/zaehler` open the wheel).
- Logic `src/logic/heat.ts` (pure, `heat.test.ts`): `heatTool` (metronome for a 'metronome' preset,
  else stopwatch / counter / none from `stationTools`), `Heat` (exercise, people, finish mode,
  finish → person — one finish per person, a count per person, repetitions at a person's „Ende“,
  saved keys), `heatReducer`, `heatResults` (card notation via `readingParts`; one person gets the
  single finish or the stopped time without assigning), `withoutResult`.
- UI `HeatPages.tsx`: `HeatPage` (exercise chips fold away once chosen, „Wer macht mit“, „Geplante“
  / „Alle“, the tool, „Neuer Durchgang (gleiche Personen)“; another exercise is refused while
  results are unsaved) and `AssignPage` (per result: person chips, Zielbilder with „Zeit dieses
  Bildes übernehmen“, class/variant chips via `checkAttempt`, „Speichern“ / „Alle zugeordneten
  speichern“ → `addMeasurement` with date). `HeatTools.tsx`: `CounterPads` (separate counters;
  Push-Ups' beat by rounds, see below) and `HeatMetronome` (one beat, „Ende
  <Name>“ per person, stops after the last). `Stopwatch` props `finishNames`/`onNamedFinish`
  (a big button per runner; the finish index counted at the press, so two presses in one frame
  never share it), `note`, `onReset`.
- The run lives in App memory (`useReducer`) like the stopwatch: a page change keeps it, a restart
  of the app loses unsaved results (MT-47 says: save soon).
- Checked in Chromium at iPhone size (fake camera, fake audio): sprint with 3 runners assigned
  afterwards and saved; 800 m with names as finish buttons; switching exercise refused while
  unsaved; Push-Ups 3 + 2 on separate counters; Curl-Up „Ende“ per person 1 and 2 repetitions; Zielbilder
  on „Zuordnen“ with a picture time taken. MT-47.

- **Push-Ups in a group** (Tobias: „den Takt nur korrigieren, wenn alle Teilnehmer des Durchgangs
  zusammen ausreichend abweichen und nah genug beieinander liegen“, then: „wenn einer langsam
  nachzieht oder aufhört, sollte trotzdem neu ausgerichtet werden können. Wenn alle vorhandenen
  Zählungen nah beieinander liegen und einen vertretbaren Korridor dazwischen frei haben, wird neu
  ausgerichtet. Also nach zwei Gruppentreffern“): the beat follows **group hits** (`groupHit`): the
  latest count per person within `GROUP_SPREAD_S` 0.8 s up to the newest — at least two people
  (one person in the run: that one) — with no other count `GROUP_CORRIDOR_S` 0.4 s before it; a
  hit is used once. **Two hits confirm a shift** (Tobias: „zwei Gruppen von Treffern mit
  realistischem Abstand ohne Treffer dazwischen“, `confirmedShift`): consecutive hits, 0.5–2 cycles
  apart (`HIT_GAP_CYCLES`, 1–4 s at 60 BPM), both off by more than 0.5 s → the cycle starts at the
  second hit's middle (phase only); one stray hit never moves the beat. No „same way“ demanded: a
  group falling behind past half a cycle reads as early (seen in Chromium — with the sign rule it
  never confirmed). Simulated: a group in time 0.3 realignments per run (one hit alone: 1.0), slower
  together / one dragging / one stopped ~6 (beat ≈ 0.4 s off the real ends on average, one hit
  alone: ~10, 0.27 s), different tempos 3.2 (5.7). The single counter of „Erfassen“ uses the same
  rule (`groupCount` with one person). Nobody waits for a person who lags or stopped. The counts live in
  `useBeat` (`groupCount`, refs read only in tap handlers). **Simulated** (three athletes, one
  examiner 0.15 s per field, scatter 0.12 s, 20 repetitions): a group in time ~1 realignment per
  run; slower together, one dragging behind (2.7 s) or one stopping after 5 — all followed (~10);
  three different tempos ~6 (two happen to meet: the price of not waiting for all). The corridor
  hardly changes these cases; it stops a count just before the pair. The earlier rule (a full round
  of all, 2026-11-18) never followed a group with one person stopped. Checked in Chromium (three
  adults): one stopped, two 0.7 s late → „noch ein Treffer …“; 2.4 s later 1.1 s late → confirmed,
  realigned; then 0.1 s, the third alone moved nothing. One person: 0.7 s early waits, the next
  confirms.

### Curl-Up counted by the metronome, Push-Ups with the beat in the counter (2026-11-18)

Tobias: „Für welche Übung wird das Metronom verwendet? Sollte das Metronom gestartet werden können,
und dann Zwischenzählungen und Ende?“ – „Ja, bauen, Zwischenton alle 10. Dazu eine Zahl zum
Übernehmen. Für die Push-Ups machen wir das anders herum, der Zähler bekommt eine Metronom-Funktion,
wobei wir prüfen müssen, ob wir bei jeder Zählung das Metronom neu ausrichten, oder besser nur, wenn
die Zählung stark genug abweicht“.

- **Curl-Up (station 'metronome'):** a milestone tone (520 Hz, long) on the beat that completes
  repetition 10, 20, … (`isMilestone`); „Ende“ stops and shows the whole repetitions with −1/+1;
  „Metronom (n)“ per child takes it (`Metronome` `onResult`). **Fixed:** `completedRepetitions` ran
  half a cycle early (2 beats = 1) — a repetition is done when the next cycle begins.
- **Push-Ups (station 'counter'):** no metronome of its own; `Counter` `beat` („Takt an (60/min)“).
  A count far from a cycle start moves the cycle there (`alignToTap`, phase only, never the tempo),
  beyond `REALIGN_THRESHOLD_S` 0.5 s. **Checked by simulation** (tap scatter 0.12 s, 400 runs of 30):
  realigning on every count made the beat jump audibly on about every second repetition even for an
  athlete at exactly 2 s; with 0.5 s only about 5 %. A different tempo is not followed (the tempo is
  the guide); the counter says „Letzte Zählung 0,3 s später als der Takt“.
  Since the same day two counts must confirm a shift (`confirmedShift`, see „Durchgang“ above).
- Shared audio: `src/ui/useBeat.ts` (look-ahead scheduling as before, realign, press time → audio
  clock).
- **Fixed on the way:** a value typed for one exercise stayed in the child's field when another
  exercise was chosen (a Curl-Up count could be saved as Push-Ups) — „Erfassen“ now starts afresh
  per exercise (`key`).
- Checked in Chromium (fake audio, oscillators recorded): 240/min for 23 beats → 11 repetitions,
  milestone exactly on beat index 20, „−1“ then „Metronom (10)“ → 10; Push-Ups: 0.1/0.2 s left the
  beat, 0.7 s realigned, the next count „genau im Takt“. MT-46.

### SpAz-Übertragungsansicht, Stufe 1 (2026-12-03)

Tobias folgt den Empfehlungen: reine Anzeige + „Als Text kopieren“ je Kind, damit der Prüfer das
Erfasste in SpAz abtippen kann (SpAz' Import ist für Prüfer abgeschaltet). Nichts wird gesendet, die
Mappe und das Dateiformat bleiben unverändert.

- `src/logic/spazView.ts` (UI-frei, `tests/logic/spazView.test.ts`, erfundene Werte): `spazView` je Kind
  und Disziplingruppe das gewertete Ergebnis **der Auswertung** (manuelle Entscheidung > Profilwahl >
  bester Wert), Wert in Kartenschreibweise, Stufe, Hinweise; `spazText` (deterministisch, eine Zeile je
  Gruppe, Hinweise eingerückt). Kind ohne Werte: „offen“. Nur die eigenen Werte des Kindes, **keine
  Grenzwerte** (Guard-Test).
- **SpAz-Bezeichnung** über `spaz.labels` (track + group + exerciseId): ein Label → `unique`; mehrere →
  nur dann `derived`, wenn die Zahlen der Variante (`numbersIn`: „3.000 m“ = 3000, „7,26 kg“) die Zahlen
  genau eines Labels sind (`deriveByNumbers`), sonst `choose`: alle Kandidaten werden genannt, der
  Prüfer wählt per Chip („SpAz-Bezeichnung bitte wählen“) — **nie geraten**. Die Wahl lebt nur im
  Zustand der Box (Schlüssel = Id des zählenden Messwerts, ändert sich der zählende Wert, ist sie weg),
  nicht in der Mappe. Variante = gespeicherte `variant`, sonst die einzige Möglichkeit. Ohne Label:
  „SpAz-Bezeichnung unbekannt“ (z. B. Fußballzielstoß, Kugelstoßen beidarmig). `note` des Labels
  erscheint als Hinweis (z. B. „Radfahren … Langstrecke“, vermutlich Kurzstrecke).
- **Ausgleichsbedingung** als eigene Zeile mit dem Freitext (Bedingung, Leistung, festgelegt von,
  Ergebnis oder „Entscheidung offen“); SpAz führt den Eintrag nur im Laufzettel „Behindertensport“.
- **Platz im Seitenbaum:** keine neue Seite — alle sechs Bereiche sind mit drei Seiten voll
  („six areas of three“); stattdessen ein aufklappbarer Kasten „Für SpAz abtippen“ auf „Je Kind“
  (`src/ui/pages/SpazPage.tsx` `SpazBox`, in `ResultPages.tsx`). `baum.ts`/`App.tsx` unverändert.
  Sichtbar: „Reihenfolge noch nicht nach der SpAz-Maske, Wertformat ungeprüft.“ MT-52.
- **Audit fixes (2026-12-05, branch `fix-audit-einstufung`):** the hint for a value without a level
  names the real reason of the evaluation (`NOTE_TEXT`, e.g. deactivated class), an empty „Leistung“
  prints „–“, `SpazBox` is keyed by the child (`tests/build/resultpages-keys.test.ts`).
- Offen (Stufe 2): Reihenfolge nach der SpAz-Maske, Wertformat (Datum, Leistung, Ergebnis), erst wenn
  ein SpAz-Export mit Zeilen vorliegt.

### Schwimmnachweis (2026-11-18)

Tobias: „Kann die App schon den Schwimmnachweis? Entweder separat oder als Automatik aus den anderen
Übungen?“ – „Beides“; DBS check first „Ja“; the Ausdauer swim without Bronze counts as in the
Wegweiser „Ja“.

- **DBS handbook** (4.1, 4.10, MmB Prüfkarten): the proof as in the Wegweiser, nobody freed, the same
  five ways (an exercise of the badge, 15 min Dauerschwimmen, 50/200 m, badges, Kleiderschwimmen) and
  validity; swimming aids only in exceptions after asking the DBS. One rule set for both tracks.
- **Automatic** (`swim.ts` `SWIM_PROOF_EXERCISES`, `swimProof`): a recorded `swim-endurance` counts
  with any value, `swim-sprint` / `swim-sprint-minutes` from Bronze; year = the measurement's date,
  else the workbook's. The latest proof counts, at the same year the recorded swim.
  `AthleteEvaluation.swimProof` names the source; `swimProofStatus` applies Kap. 4.2's validity.
- **Separate:** `Athlete.swimProofWay` (`SwimWay`, needs `swimProofYear`; file format stays 2, an
  unknown way or a way without year is refused, `updateAthlete` drops a way without year).
  `swimWaysFor(age)` splits at 12 (50 m / 200 m in 11 min; Rettungsschwimm- and Fünfkampfabzeichen
  from 12, with the note on who must take the badge). UI `SwimProof.tsx` (`SwimProofEditor`) on „Je
  Kind“ (with „Nachweisjahr (auch ein früheres)“ and „Erstmaliger Erwerb“) and as the station
  „Schwimmnachweis“ in „Erfassen“ (`SWIM_STATION`, chips per child, a stopwatch); „Gruppe“ names the
  source in the ✓/✗ cell's title.
- **Fixed on the way:** the year field of „Je Kind“ was bound to the stored year and dropped every
  partial input — typing „2025“ left it empty (seen in Chromium on main). Now a draft until four
  digits. Checked in Chromium at iPhone size, light and dark (automatic ✓ from a 15:00 swim below
  Bronze, station chip, typed year). MT-45.

### Einstufung am Kind, Stufe 1 (2026-12-03)

Tobias folgt den Empfehlungen. The Ausgleichsbedingung form is **not** part of this step.

- Per chosen class of an MmB child an own button „nicht werten“ / „wieder werten“ (not the chip: the
  chip only chooses the possible classes). `inactiveClassIds` shows as „B 2 – nicht gewertet (passt,
  aber nicht verwendet)“. Logic `classes.ts`: `classStatus` (`none`/`active`/`inactive`),
  `classStatusText`, `withClassToggled`, `inactiveClassNote`; reducer action `toggleClassActive`
  (unknown child or class → same state; removing a class or `updateAthlete` drops the deactivation via
  `normalizeClasses`; the evaluation answers a measurement with a deactivated class `classInactive`
  and `combine` leaves it out, so it cannot decide).
- UI `ClassStatusList` (ChildrenPage.tsx): in editing it works on the draft (saved with „Speichern“), in
  the list it dispatches `toggleClassActive` at once. Criteria fold out per class („Kriterien B 2“, text
  of the main class first, then the subgroup's — from the catalog, nothing invented; without the local
  package a hint says they are missing). „Möglich“ (je Kind) and „Erfassen“ show „nicht gewertet: …“.
  `Classes.tsx` text points to „Kinder“. MT-51.
- Merge already compares the deactivation: `FIELD_PARTS.klassen` in `merge.ts` is `track`, `classIds`,
  `inactiveClassIds` (one field, local stays unless the other side is chosen).

### Endprofil: Hinweis und Wahl entfernen (2026-12-05)

Tobias' answers by the recommended defaults: warn, never block; keep the choice when a better value
comes later, with a hint. Merge rule for profile choices unchanged (local, only shown), no new page,
file format unchanged.

- `attemptLabel(measurement, catalog, track)` (`capture.ts`, on `variantName`): exercise, variant,
  „Klasse …“, German date — the chips of „Je Kind“ show it before value and level, so 800 m vs. 3000 m
  or Kegeln variants differ. Test: no two attempts of different variants look alike.
- `evaluateAthlete`: note `choiceBelowBest` (`group`, `measurementId` = the best value) when the chosen
  level has fewer points than the best one; the choice still counts. Shown yellow (`.warn`) in the
  group's row on „Je Kind“ and as a hint of that group in the SpAz view (`NOTE_TEXT`, no numbers).
- `src/logic/profile.ts` (`tests/logic/profile.test.ts`): `choiceProblem` (shared with the evaluation)
  and `invalidChoices(workbook, catalog, athleteId?)` (gone value, other child, other group, unknown
  exercise/child). „Je Kind“ lists the child's stale choices with „Wahl entfernen“ (`setProfileChoice`,
  `measurementId: null`). MT-54.

### Einstufung am Kind, Stufe 2: Formular Ausgleichsbedingung (2026-12-03)

Tobias: „Ausgleichsbedingung bauen“. A form on „Je Kind“ (box „Ausgleichsbedingung / Klassenkombination“
under the swim proof) to create, show, change and delete the `ManualAssessment` per Disziplingruppe.

- Logic `src/logic/manualForm.ts` (UI-free, `tests/logic/manualForm.test.ts`, invented texts):
  `checkManual` names **every** reason at once (Art missing, Bedingung missing/too long, Leistung
  missing when a level is set — „offen“ needs none —, „Festgelegt von“ missing/too long), cleans
  whitespace, never cuts; `newManualAssessment` (date = the day made), `changedManualAssessment`
  (child, group, id, date stay), `assessmentsOf`, `manualLines`, `manualOffer`. **The level is the
  examiner's**: Bronze/Silber/Gold/„Entscheidung offen“ as chips, nothing is judged or forbidden.
- **Offer:** a new entry only for MmB children (a rule of the DBS track); the evaluation itself
  does not look at the track, so an entry that already exists for a regular child stays shown and can
  be changed or deleted (with a note). One entry per child and group is offered (a file with several
  keeps working: the evaluation takes the last, the box says which does not count).
- UI `ManualAssessmentForm.tsx` (chips, 16-px fields, `window.confirm` before deleting) with the
  fixed notice `MANUAL_PAPER_NOTICE`: „Ergebnis nur auf der Papierkarte – die Plattform nimmt
  Ausgleichsbedingungen nur mit dem Endergebnis auf.“ Reducer, evaluation (manual > profile > best),
  `spazView` line and merge rule (conflict stays local, only shown) are **unchanged**; tests lock that
  a new/changed entry survives file, transfer text and merge. Still open: the combined-classes
  form has no help from the class criteria (free text only). MT-53.

- **Audit fixes (2026-12-05, branch `fix-audit-einstufung`):** with several `ManualAssessment`s for one
  child and group only the **last** counts — a superseded open entry no longer blocks `complete` or adds
  `manualOpen`/`paperCardOnly` (`evaluation.ts`). Merge: a new entry of another id for a group that
  already has one is a decidable question (`wertung-zaehlt:<incomingId>`, field „Welche Entscheidung
  zählt“): undecided the local entry keeps counting (the incoming one is placed before it), „Wert von
  dort nehmen“ places it last; both stay, the same pair is not asked again. Form wording: „Entscheidung
  eintragen“, „Art MmB“, a superseded open entry says it blocks nothing. MT-53.

### Ausführung: ladder step sequences and Gerätturnen elements (2026-11-10)

Tobias: „ergänze in den Anleitungen auch die Detaildaten … die einzelnen Schrittarten im
Koordinationsleiterlauf, die Ausführungsbilder zum Bodenturnen/Gerätturnen“ — „Ja, in die App“.

- `ExerciseDetail` per variant (`Catalog.details`, optional): 7 ladder step sequences (ELK 2026,
  6.4.7.4, pp. 14–18: subtitle, steps, ladder picture, YouTube video link) and 18 Gerätturnen
  elements (Wegweiser 2026, 6.2.7.1–6, 6.3.4.1–6, 6.4.8.1–6: material, picture strip with Aufbau +
  B/S/G, task per level). **Verbatim DOSB text and cut-out pictures → local package only**
  (`catalog/local/2026.details.json` + `2026.images/*.webp`, 330 KB, gitignored like the tables).
- Build: `inlineDetailImages` (`src/build/catalogFiles.ts`) inlines the pictures as `data:` URLs;
  `assembleCatalog` checks every detail (known exercise, label = a variant of the limits, once each,
  inlined picture, https video, all three levels). Lookup `exerciseDetails` (catalog.ts),
  `detailsInUse` (overview.ts: each variant once with the children it applies to).
- UI `ExerciseDetails`/`DetailBody` (`ExerciseBits.tsx`): „Ausführung: <title>“ folds out in
  „Möglich“ (je Übung with the children per variant, je Kind), „Erfassen“ and „Aufbau“ (for the
  group: its variants; all exercises: all 25). Wide strips scroll sideways on a phone (min 600 px),
  the ladder is shown by height; pictures stay on white in dark mode. MT-37.
- Made with local scripts in `.tmp/details/` (picture cut-outs, text repair) — described in
  the private companion repo (`docs/privat/plattform-abgleich.md`). Real-package test in `catalogFiles.test.ts`: all 25 variants of the limits have a
  detail.
- 6.2.7.1 is „Kopfstand“ in the Wegweiser but describes a stand on both shoulders; the limits keep
  the platform's „Schulterstand“ as the key (`docs/aufbau-offene-punkte.md`).
- **Official names shown (Tobias 2026-11-11, „ja“ after the Chrome check of part A):**
  `variantName` (catalog.ts) shows a variant by its detail's title unless the label is that title plus
  an addition — 6 names change (Kopfstand, Kerze/Nackenstand, Hüft-Aufschwung, Sprungaufhocken als
  Stützsprung, Gehen auf dem Schwebebalken, Rad/Handstützüberschlag seitwärts), „Handstütz-
  Sprungüberschlag auf Weichbodenmatte / auf Sprungtisch“ keep their addition (the Wegweiser names both
  alike; a real-package test locks that no two variants of one exercise look alike). Labels stay the
  keys in requirements, details and saved measurements. MT-39.
- **Wegweiser edition:** only the DOSB file of 24.03.2026 (`…_24032026.pdf`, linked on
  deutsches-sportabzeichen.de/materialien). The copy at the Kreissportbund (made 20.01.2026) prints the
  tasks of 6.2.7.1 again under 6.2.7.2 — the Chrome check of part A read it and reported two false
  deviations (2026-11-11).

### Metronome per exercise (2026-11-11)

Tobias: „Metronom für alle anwendbaren Übungen verfügbar machen, nicht nur für die eine Übung“.
Searched ELK 2026, Wegweiser 2026 and the DBS handbook for a beat: only Curl-Up 6.2.6.2 (40 BPM,
„vom Rhythmus darf nicht abgewichen werden“ → `binding: 'required'`) and Push-Ups 6.2.6.1 („ca. zwei
Sekunden, jeweils eine Sekunde pro Bewegungsrichtung“ → 60 BPM, `binding: 'guide'`); Triceps-Dips and
Pull-Ups say „kontrolliert“. Each preset carries `exerciseId`, binding and the sentence; „Erfassen“
shows a compact metronome for such an exercise (closing its fold stops the beat, `Metronome`
`compact`). Both are ELK Kraft, i.e. from 18 — children never see it at a station. MT-38.

### Chrome check parts B–G and tools at the exercise (2026-11-11)

- **Check result (Claude in Chrome, 2026-11-11):** every limit value of the checked persons equal
  to the official tables; all Gerätturnen sections and ladder sequences seen, every picture fits.
  Zielwurf H III distances corrected in the local package. Details in the private companion repo (`docs/privat/plattform-abgleich.md`).
- **Names as on the cards** (converter): both-arms shot put „Kugelstoßen (2 kg), rechts und links
  zusammen“ (was the same text as the one-armed variant), `CARD_NAMES` „Rollstuhl-Parcour“ →
  „Rollstuhlparcours“. Labels are keys: measurements saved under an old label show
  „Die Variante des Messwerts gibt es … nicht“ (`variantUnknown`) — MmB was not in use yet.
- **Minutes as on the cards:** `formatMeasure('minSec')` shows long times in minutes (e.g. „75:00“,
  never „1:15:00“); h:mm:ss is still accepted on input. Regenerated package: 1 087 rows changed only
  their notation, no value changed (all 1 779 changed rows classified, 0 unexpected).
- **Tools at the exercise (Tobias: „Während einer Durchführung sollte die Stoppuhr oder der Zähler,
  ggf. mit Metronom, direkt verfügbar sein“):** `stationTools(exercise)` (capture.ts, table
  `TOOL_OF_MEASURE`: minSec/secTenth → stopwatch, count → counter, + metronome where a preset
  exists); „Erfassen“ shows them open below „Aufbau ansehen“ — `Stopwatch compact kind` (only that
  exercise's reading) and `Counter compact`, the same app state as the tool pages; ⏱ and „Zähler (n)“
  per child as before. MT-40, MT-41.
- **Test run broke with a lower-case drive** (`c:\…` shell): `navigation.test.ts` (from
  TKD-Trainerbuch) imported `describe/it/expect` from 'vitest' → a second copy without runner,
  „Cannot read properties of undefined (reading 'config')“, the whole file silently not run (also on
  2f211eb — the 520 reported then came from an upper-case shell). Fix: globals like every other test,
  ESLint `no-restricted-imports` for those names in tests. Not fixable by `test.root` or
  `process.chdir` in the config (tried).

### Zielvideo (2026-11-11)

Tobias: „Stoppuhr mit Zieleinlauf: können wir das Ziel aufnehmen? Video zB?“ – „Mit Kennzeichnung der
Stopp Druck stellen?“ – proposal (pictures only in memory, ~2 s before to 1 s after each press) „ok“.

- Logic `src/logic/finishVideo.ts` (pure, generic over the picture, one clock): rolling buffer of the
  last `FINISH_WINDOW.beforeMs`, a clip per „Zieleinlauf“ (`markFinish`: index of the finish, press
  time, stopwatch time at the press) filled until `afterMs` after it, `MAX_CLIPS` 20 then
  `withoutPictures` (named, not dropped), ~25 pictures/s (`isFrameDue`), `pictureTime` = the camera's
  capture time where plausible (≤ 500 ms before the callback), `frameElapsed` = press time moved by
  the picture's distance, `pressFrameIndex` = the marked picture. `setFinish` (stopwatch.ts) replaces a
  finish time by the picture's.
- UI: `useFinishVideo` (App level like the stopwatch, so it runs while pages change): rear camera via
  `getUserMedia` (640×480 ideal), an off-page `<video>`, `requestVideoFrameCallback` (else rAF), JPEG
  480 px wide (~25 KB) via canvas into memory; errors by `CAMERA_ERRORS`. `FinishVideo.tsx`:
  `CameraSwitch` („Zielvideo aus/an“, live picture, note incl. consent) and `FinishPictures` (opens at
  the press picture with red border „● Druck auf „Zieleinlauf““, ◀/▶/slider, „zum Druck“, „Zeit
  dieses Bildes übernehmen“). On the Stoppuhr page and the compact stopwatch of „Erfassen“; reset
  clears the pictures; the finish list says „(aus dem Zielbild; Druck …)“ after taking.
- Hosting: `deploy/upload.json` `"devices": ["camera"]` — the Auslieferung tool then sends
  `Permissions-Policy: camera=(self)` for the folder (the site root switches the camera off).
- Checked with Chromium's fake camera on both builds (`klick-zielvideo.mjs` in the session
  scratchpad): 14/14. Found on the way: `formatStopwatch` cut fractional ms while `readingParts`
  rounded them — „2,51 – 2,5|2“; now both round to whole ms first (regression test). MT-42.
- **Without distorting the measurement** (Tobias: „Wenn das ohne Verfälschung der Messung geht“), three
  fixes with regression tests (each shown failing on the old code):
  - Pressed times are the input event's time (`pressTime` in stopwatch.ts, used by `fastPress` for
    Start/Stopp/Zieleinlauf), not `performance.now()` in the handler — a phone busy with the camera
    made every pressed time late. Another clock or > 1 s old → the handler's time.
  - A picture's time may replace the finish only when it is the camera's capture time
    (`Frame.exact`, `canTakeTime`); without it (no `captureTime`, rAF fallback) the pictures show
    no time, the marker reads „● etwa beim Druck …“ and a note says the pressed time counts.
  - `MIN_FRAME_GAP_MS` 40 → 25: a 30-fps camera kept only every other frame (67 ms apart).
  - Note under the take button: take the first picture where the line is reached — never too short.
  - Chromium's fake camera gives `captureTime`: 14/14 on both builds; without frame callbacks
    (`klick-zielvideo.mjs dist ohne-aufnahmezeit`) 13/13.

### Transfer layer (QR / text, 2026-12-02; pages follow in another package)

- `src/logic/transfer.ts`: wire form (tables, row numbers instead of ids; unknown top-level fields
  travel in `x`), frames (header: version, flags, session, index/count, payload CRC-32, frame CRC-32),
  `packWorkbook` / `packText`, `addChunk` / `progress` / `finishTransfer` / `readTransferText`
  (any order, duplicates ignored, other session refused, read back through `parseWorkbook`).
  `src/logic/qr.ts` (qrcode-generator, MIT), `src/io/qrScan.ts` (BarcodeDetector, else jsQR,
  Apache-2.0), `src/io/compress.ts` (deflate-raw, flag in the header), `src/io/cameraClaim.ts`
  (one camera: Zielvideo or scanner), `src/io/cameraErrors.ts`. Class of 20 × 6 values: 6 QR codes
  compressed, 20 uncompressed (640-character frames). Bundle +157 kB once the libraries are used.

### Navigation (Reibräder from TKD-Trainerbuch, 2026-11-10)

- Copied from `private/TKD-Trainerbuch` at `30a6e35` with its **German identifiers kept**, so the
  code stays comparable with its origin (a later shared library is the plan there):
  `src/logic/navigation/rad.ts`, `ring.ts`, `getriebe.ts` unchanged; `baum.ts` is ours (tree,
  `SEITEN`, `START_BEREICH`, where the app was: `ortLesen`, `ORT_GILT_MS`). UI in
  `src/ui/navigation/`: `ReibNavi.tsx` (without TKD's test button, jump targets and practice; the
  middles are inert as in the Arbeitszeitplaner), `Rahmen.tsx` (way at the top, placeholder),
  `lage.ts`, `Ring.tsx`, `Getriebe.tsx`, `MiniRad.tsx`, `farben.ts`, `radZeichnung.ts`,
  `useZurueckGeste.ts` as in TKD.
- Pages stand on the app's own light/dark sheet (`var(--bg)`/`var(--fg)` from `styles.css`), not on
  TKD's always-light sheet. Swipe sideways to the page beside it; not on fields, the counter pad or
  the stopwatch's big buttons. The system's back goes one level back.
- The app remembers its page for 4 h (`src/io/place.ts`, localStorage
  `sportabzeichen-vorerfassung:ort`).
- Stopwatch and counter keep their state in `App.tsx`, so a running stopwatch survives a change of
  page (the pages unmount). The metronome stops when its page is left.

### Hosted app, start without login (2026-11-10)

- Upload target `app` in `deploy/upload.json` → folder **`NebenprojektSportabzeichen/`** on the
  Fragebogen subdomain (sister of `NebenprojektArbeitszeitplaner/` and `NebenprojektTKD/`), access
  `ipOrLogin`, dialog name „Sportabzeichen - Test“, tester list `deploy/.local/tester-app.json`.
  `npm run hochladen` (from this session always `-- -OhneRueckfrage`, committed state only; print
  only the whitelist of result lines — see the Auslieferung memory), `npm run tester` (window, Tobias).
- **Start without login (Tobias' rule):** `hosted-public/sw.js` serves the app's files from its
  cache whenever they are there — opening never asks the protected folder, so no 401 and no login
  dialog can reach the screen, in the office, outside or offline. After each start the worker looks
  for a new version **with the device's own right** (`credentials: 'same-origin'`, since 2026-11-15;
  until then `'omit'`): in the bunny.net test zone that is the login script's cookie, so the new
  version comes wherever the device is online (on the IONOS folder: the office network) and the page
  shows „Neue Version – neu starten“; without the right it gets a 401 and fails silently — a
  worker's request cannot show the login dialog (see below). „Mit Anmeldung aktualisieren“ (page „Datei“) navigates to
  `./?neu=…` and the worker **leaves this one navigation to the browser** — a worker can never show
  the login dialog (Tobias on the phone 2026-11-10: „Es wird kein User abgefragt“; the first build
  answered it from the worker, got the 401 and showed the cached copy). The page that arrives asks
  the worker to store itself (`nach-anmeldung`, fetched with `credentials: 'include'` — the login
  the browser now holds); „Abbrechen“ in the dialog shows the server's error page (reopen the app). Locked by `tests/build/sw.test.ts` (the worker run with stand-ins: with a cached copy the
  only request is the worker's quiet look; behind a cookie-only zone a new version arrives).
- Build profiles as data (`src/build/profiles.ts`): `file` (no worker, no manifest) and `hosted`
  (worker + manifest from `'self'`, head tags `HOSTED_HEAD`, manifest with
  `crossorigin="use-credentials"` like TKD); `connect-src 'none'` in both. `__HOSTED__` switches the
  registration (`src/io/serviceWorker.ts`). Icons: `npm run icons` (`tools/icons.ts`).

---

## Status (2026-12-06)

_(The „Task“ blocks below keep their original dates; the handover and the lists after them are current.)_

**Task (Kanzlei PC session, 2026-11-15, Tobias): a GitHub check named „Tests“.**

- Every app's upload through the repo `Freigabe` waits for the app's own GitHub check **„Tests“**,
  green for exactly the commit that is uploaded. Tobias wants one way for all projects.
- This repo has no check yet. Add `.github/workflows/tests.yml` with `name: Tests`, run on every push
  to main and on pull requests (unit tests, typecheck, lint, format).
- Tests that need the DOSB/DBS data of the companion must skip there; they still run locally.
- Then the Kanzlei PC adds the app to `Freigabe` (test zone `sportabzeichentest`).
- **Done (cloud session, 2026-11-15):** `.github/workflows/tests.yml` — workflow and job both named
  „Tests“, on pushes to main and on pull requests: `npm ci`, typecheck, lint, format, tests and both
  builds, Node 22 on Ubuntu, read-only token. Without the companion the real-package tests skip
  (`skipIf`), the converter's test is not in the repo, both builds say „ohne Grenzwerte gebaut“ —
  run in a clean clone without the companion before the push. **Done (Tobias 2026-11-15):** the app is
  in `Freigabe`; `cd937cd` was uploaded to the test zone and runs on his phone.

**Task (Kanzlei PC session, 2026-11-15, Tobias): footer link „Tester einladen“ in the hosted build.**

- The hosted app moves from IONOS to a protected test zone of its own in Tobias' private bunny.net
  account. The login script comes from the private repo `Testumgebung` (`zugang/`): testers log in
  once, then a cookie recognises the device. Every tester of that account may test every project of
  it.
- Add a link **„Tester einladen“** to the footer of the hosted build (`build:hosted`), pointing to
  the relative address `/_zugang/einladen`. That page of the login script makes a one-time invitation
  link (7 days) and leads back with „Zurück zur App“.
- There is no live version yet. Once there is one, the link stays out of it, and a test checks that.
- Style it like the rest of the app. It is a plain navigation, no fetch, so the CSP stays as it is.
- Background: `Testumgebung` `docs/plan.md`, „Fußzeile ‚Tester einladen‘“.
- **Done (cloud session, 2026-11-15 — Tobias: „Dieses Projekt ist, wie fast alle, nun in der
  cloud“):** build profiles carry `stage` (`file` / `test` / `live`) and `testerInvite`; only the
  hosted test build has `/_zugang/einladen` (`__TESTER_INVITE__`), and a test in `csp.test.ts` locks
  that a `live` profile never carries it. The link sits in a slim footer of the frame (`Rahmen` prop
  `fuss`, through `ReibNavi`), bottom right under the wheels and every page, quiet like the status
  line (`.tester-einladen`). Checked at iPhone size, light and dark.
- **Found on the way and fixed with it:** the service worker answered _every_ navigation of its
  scope with the cached app — at the root of the test zone a tap on „Tester einladen“ would have
  opened the app again. It now answers only for its own files (`PAGE_PATHS`, `FILE_PATHS`) and
  stores a page only when it is the app (`isApp`: not redirected, carries the hosted head's title tag
  `APP_MARK`), so a login page answered in its place can never replace the app on a device. Five new
  tests in `tests/build/sw.test.ts`, each shown failing on the old worker.

**Publishing plan (Tobias, 2026-12): branches `test` and `main`.** Branch `test` → test zone
(`npm run build:hosted`, with the tester invitation, tables only with the companion's package);
branch `main` → live (`npm run build:live` → `dist-live/`, profile `live`: hosted like the test
build, `testerInvite` false, **`localTables: false` — `catalog/local/` is never read**, even where the
folder exists, until DOSB/DBS have clarified the rights). The check „Tests“ also runs on pushes to
`test` and by hand, builds all three profiles and proves with `tools/pruefe-ohne-grenzwerte.ts` that
the runner's builds carry no limits. The upload stays in the private repo `Freigabe` (not visible
here); what must change there: [`docs/veroeffentlichung.md`](docs/veroeffentlichung.md).

### Handover — where to pick up

- **Code:** public on GitHub, `tobiasheinrichfaska/Sportabzeichen-Vorerfassung` (Tobias 2026-11-14:
  „ja, mach das“). Fresh start — one start commit; the history before it holds DOSB/DBS data and is
  kept only as a bundle in the companion repo (`historie/`). Commit and push after each meaningful
  session; **before every push** run the DOSB/DBS scan (values, verbatim texts, platform hints — see
  the companion's README). Re-run `typecheck`, `lint`, `format:check`, `test`, `build`,
  `build:hosted` before claiming a green gate; after a change of `catalog/2026/` or the local sources
  run `npm run katalog:lokal` first. The check „Tests“ (`.github/workflows/tests.yml`) runs the same
  on GitHub, without the companion's data.
- **Division of work (Tobias 2026-11-15: „Dieses Projekt ist, wie fast alle, nun in der cloud“ —
  „upload erfolgt durch github workflows in Projekt Freigabe“):** all editing — code, docs, tests —
  happens in cloud sessions through commits and pull requests, with invented data only (the DOSB/DBS
  package comes from the companion, never into this repo). Uploads go through the GitHub workflows of
  the private repo `Freigabe`; each waits for this repo's check „Tests“, green for exactly the
  uploaded commit — never from a cloud session. What needs a server dashboard or a real device stays
  with Tobias: the bunny.net zone and its headers, hand tests on the phones. `npm run hochladen` /
  `tester` (Auslieferung, PC) serve only the old IONOS folder until the move.
- **Weekly check** (Tobias 2026-11-15): the scheduled task „Wochenprüfung“ (Sundays 3:42) works
  through [`docs/wochenpruefung.md`](docs/wochenpruefung.md) — new editions of the DOSB/DBS
  documents, open questions to DOSB/DBS, the next exam year, Sportabzeichen-Digital and SpAz, and
  the tests with the companion's package. **A change to `docs/wochenpruefung.md` is merged only by
  Tobias** — it is an order to the scheduled task — even where reversible merges are otherwise
  allowed; the task's own PRs are not merged either.
- **Private companion repo** `tobiasheinrichfaska/Sportabzeichen-Vorerfassung-privat` (local clone
  `c:\skripte\private\Sportabzeichen-Vorerfassung-privat\`): every DOSB/DBS file — `catalog/local/`
  (limits, class details, Ausführung texts and pictures), `archiv/` (official PDFs, platform data,
  check results), `docs/privat/` (verification record, rights research, platform sources), the
  converter `tools/localCatalog.ts` + `tools/katalog-lokal.ts` with `tests/tools/localCatalog.test.ts`,
  and the working files of `.tmp/` — copied **1:1 over this checkout** (all gitignored here). After
  changing one of these paths here, copy it back and commit there. **Never credentials** there
  (`deploy/.local/` stays on the PC). A new private path goes into `.gitignore` first.
- **Cloud sessions (claude.ai/code, since 2026-11-15):** both repos are sibling checkouts. With both
  in the session, the setup script of the Default environment runs `npm ci` here and copies the
  companion's paths over this checkout at container build (`cp -R -u`); anything git then sees here
  is reported loudly. A companion added mid-session gets no setup run — run its block by hand from
  the folder holding both checkouts. Copies changed in the cloud are lost with the container unless
  copied back and committed in the companion (compare command in its README). Only on the PC:
  `hochladen`/`tester` (PowerShell + `private/Auslieferung`) and the Windows-bound scripts of `.tmp/`
  (companion README). Browser checks in the cloud: `require('playwright')` (global, preinstalled
  Chromium), not `import`; no WebKit there, so the iPhone rehearsal in WebKit stays on the PC.
- **App (2026-11-10):** the standalone app of the section above — wheels, groups, children,
  „Möglich“, „Erfassen“, „Je Kind“, „Gruppe“, „Aufbau“, tools, with the local tables. **Hosted since
  2026-11-15 in the bunny.net test zone `sportabzeichentest`** (upload through `Freigabe`, login of
  `Testumgebung`); `cd937cd` runs on Tobias' phone — a pull-down reload brought it, because the new
  `sw.js` was installed by the browser's own worker check (which sends the cookie). The quiet look
  with the cookie is proven only by a later upload with an unchanged `sw.js` (MT-43 step 4). The old
  IONOS folder `NebenprojektSportabzeichen/` goes before the DNS switch of the Fragebogen subdomain;
  there the app started anywhere without login after one start in the office (MT-18). Next: his feedback from the phone;
  „Übertragen“ / „Prüfungstag“ (QR transfer from TKD-Trainerbuch's technique, see the memory
  „Transfer technique“); SpAz transfer view.
- **Verification of the official tables (done 2026-11-02)** and its deliverables (Klärungs-PDF,
  Prüfliste, case list): in the private companion repo (`docs/privat/plattform-abgleich.md`).
- ⚠️ **Do not clean `.tmp/` in this project** — it holds local analysis scripts and extracted
  source texts; a copy is in the companion repo (`.tmp/`).

### Built so far

Done: data model, combinations engine, evaluation (manual decision > profile choice > best),
swim-proof rules, workbook reducer, file format with upgrade, catalog as **data package per year**
(`catalog/<year>/`, local limits in gitignored `catalog/local/`), Erweiterter Leistungskatalog
Kraft (6.2.6.1–4) and Koordination (6.4.7.1–4), SpAz discipline names (both Laufzettel, with the ELK labels), tools (Stoppuhr, Zähler, Metronom), UI tabs
Übersicht / Behinderungsklassen / Stoppuhr / Zähler / Metronom, save/open/autosave.
**Built since (see the sections above):** the standalone app with the wheels, groups and children,
„Möglich“, „Planen“, „Erfassen“, „Durchgang“/„Zuordnen“, „Je Kind“/„Gruppe“ (incl. final profile),
„Aufbau“ and help texts, limits and subclasses (local package), „Übertragen“, „Prüfungstag“, the SpAz
view, Einstufung (Stufe 1: classes, „nicht werten“; Stufe 2: Ausgleichsbedingung form).
**Not built:** an automatic transfer/export to SpAz or Sportabzeichen-Digital, the import from SpAz,
a shared exam-day id between devices (see „Next steps“).

### Import inbox (Tobias, 2026-11-02)

`import/` is an **inbox**: after **every** processing its whole content is archived so the folder
is empty again — `npm run import:archivieren -- "<Bezeichnung>"` moves everything unchanged to
`archiv/<YYYY-MM-DD>_<bezeichnung>/` (gitignored, `_2`, `_3` … if the name is taken), writes
`MANIFEST.json` (path, size, SHA-256 per file) and a line in `archiv/INDEX.md`; files it cannot move
are named in the error, never skipped silently. The archive itself is kept in the companion repo.

### Next steps

1. **Einstufung UI:** done (Stufe 1: classes, „nicht werten“; Stufe 2: Ausgleichsbedingung form).
   Endprofil: done (2026-12-05, see „Endprofil“ above).
2. **Import from SpAz** — the "Absolventen" export (14 columns) can pre-fill athletes; needs one
   export WITH rows to learn the value formats (only shapes are inspected, never content).
3. **Transfer to SpAz, Stufe 2** (Stufe 1, the display „Für SpAz abtippen“, is done): the order of its
   input mask and the value format wait for an SpAz export with rows; values for the DOSB
   Mustervorlage need the template file (open).
4. **„Prüfungstag“ beyond the state per device** (a shared day id, a „who has what“ view from real data) — only if the phone tests ask for it.

### Target systems (Tobias, 2026-11-01: "SpAz, aber auch andere")

- **SpAz** (BLSV, Bayern): web app, entry on the sports ground only "bei vorhandenem Internet";
  "Die Importfunktion ist für den Prüfer deaktiviert" (SpAz-FAQ 2024-07) → our role: offline
  capture, then a transfer view in SpAz order for typing in.
- **Sportabzeichen-Digital** (DOSB): Prüfungsimport (XLSX) only via the platform's Mustervorlage —
  "Baue die Mustervorlage nicht selbst nach" (Leitfaden v2.0, Kap. 4.3 and FAQ part) → copy values
  into the official template; ask DOSB about the "Drittanbieter-Import" (Leitfaden Kap. 8).

### Open questions (for Tobias)

- **SpAz export with rows** (value formats of date, MmB, Leistung, Ergebnis).
- **DOSB Mustervorlage** "Prüfungsimport (XLSX)" file, for the Sportabzeichen-Digital route.
- **"Gruppe von Übungsarten":** now = Disziplingruppe. Are user-defined exercise sets
  (e.g. stations of a Sportfest) wanted?
- Verification questions (Klärungs-PDF, G II Geschicklichkeitsgehen): in the private companion repo (`docs/privat/plattform-abgleich.md`).

---

## Project Directory

| File/Folder                                                                                           | Purpose                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLAUDE.md`                                                                                           | Project documentation and conventions                                                                                                                                                                                              |
| `README.md`                                                                                           | German user-facing description + license section                                                                                                                                                                                   |
| `FEATURES_REQUIRED.md`                                                                                | Critical user paths the audit validates end-to-end                                                                                                                                                                                 |
| `LICENSE`, `LICENSE_COMMERCIAL.md`, `CONTRIBUTING.md`                                                 | AGPLv3 + commercial dual license (workspace templates)                                                                                                                                                                             |
| `.gitignore`, `.gitattributes`                                                                        | Git rules (LF line endings; saved workbooks `*.sportabzeichen.json` and `import/` never committed)                                                                                                                                 |
| `.prettierrc.json`, `.prettierignore`, `eslint.config.js`                                             | Formatting/linting; ESLint forbids React/DOM/storage in `src/logic/`                                                                                                                                                               |
| `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`                                | Build/test configuration (Vitest `pool: 'forks'`)                                                                                                                                                                                  |
| `.github/workflows/tests.yml`                                                                         | Check „Tests“ on GitHub (push to main, pull requests) — the gate of every upload through `Freigabe`                                                                                                                                |
| `index.html`                                                                                          | HTML shell; the build inlines everything into `dist/index.html`                                                                                                                                                                    |
| `docs/data-model.html`                                                                                | Self-contained data-model reference (regenerate when the model changes)                                                                                                                                                            |
| `docs/quellen.md`                                                                                     | Official sources used, with URLs and what was taken from each                                                                                                                                                                      |
| `docs/wochenpruefung.md`                                                                              | List of the scheduled weekly check (DOSB/DBS editions, open questions, next exam year, targets, private-package tests) — merged only by Tobias                                                                                     |
| `catalog/`                                                                                            | Catalog data package per "gültig ab" year — see `catalog/README.md`                                                                                                                                                                |
| `catalog/2026/catalog.json`                                                                           | Public: exercises, classes A–J, sources                                                                                                                                                                                            |
| `catalog/2026/spaz.json`                                                                              | Public: SpAz discipline names per Laufzettel (regular, MmB) → exercises                                                                                                                                                            |
| `catalog/local/`                                                                                      | NOT versioned: limit tables, class details (rights of DOSB/DBS) — from the private companion repo                                                                                                                                  |
| `docs/privat/`, `tools/localCatalog.ts`, `tools/katalog-lokal.ts`, `tests/tools/localCatalog.test.ts` | NOT versioned: from the private companion repo (verification record, rights research, converter + its tests)                                                                                                                       |
| `import/`                                                                                             | NOT versioned: inbox for deliveries — empty after every processing (`npm run import:archivieren`); shapes only                                                                                                                     |
| `archiv/`                                                                                             | NOT versioned: archived deliveries per processing (`<date>_<label>/` + `MANIFEST.json`, `INDEX.md`)                                                                                                                                |
| `tools/importArchive.ts`                                                                              | Moves `import/` to `archiv/<date>_<label>/` with manifest and index line (`archiveImport`)                                                                                                                                         |
| `tools/import-archivieren.ts`                                                                         | CLI for `npm run import:archivieren -- <Bezeichnung>`                                                                                                                                                                              |
| `manual_tests/`                                                                                       | Human-tester instructions (German)                                                                                                                                                                                                 |
| `src/main.tsx`                                                                                        | Entry point; mounts `App`                                                                                                                                                                                                          |
| `src/build/profiles.ts`                                                                               | Build profiles `file` / `hosted` (worker, manifest, head tags) as data                                                                                                                                                             |
| `hosted-public/`                                                                                      | Copied next to the hosted page: `sw.js` (start from the cache, quiet update), `manifest.json`, icons                                                                                                                               |
| `docs/veroeffentlichung.md`                                                                           | Publishing plan test/main, live without tables, what changes in `Freigabe`                                                                                                                                                         |
| `deploy/upload.json`                                                                                  | Upload target `app` → `NebenprojektSportabzeichen/` for `private/Auslieferung` (`deploy/.local/` gitignored)                                                                                                                       |
| `tools/icons.ts`                                                                                      | Writes the PNG icons (`npm run icons`)                                                                                                                                                                                             |
| `src/logic/navigation/`                                                                               | Reibräder from TKD-Trainerbuch: `baum.ts` (our tree, where the app was), `rad.ts`, `ring.ts`, `getriebe.ts`                                                                                                                        |
| `src/ui/navigation/`                                                                                  | `ReibNavi.tsx` (the two wheels, pages), `Rahmen.tsx`, `lage.ts`, `Ring.tsx`, `Getriebe.tsx`, `MiniRad.tsx`, colours                                                                                                                |
| `src/ui/pages/`                                                                                       | Pages of the wheel: `FilePage.tsx` („Datei“, updates), `PruefungstagPage.tsx` („Prüfungstag“), `TransferPage.tsx` + `TransferPreview.tsx` („Übertragen“)                                                                           |
| `src/ui/Messages.tsx`                                                                                 | Errors and notes on top of every page                                                                                                                                                                                              |
| `src/io/place.ts`, `src/io/serviceWorker.ts`                                                          | Where the app was; worker registration, quiet look for a version, update with the login                                                                                                                                            |
| `tests/build/sw.test.ts`, `tests/build/navigation-ui.test.ts`                                         | The worker run with stand-ins (no login with a cached copy); no tap boxes, pages on the app's sheet                                                                                                                                |
| `tests/logic/navigation/navigation.test.ts`                                                           | Tree, where the app was, swiping, Reibräder, gear train, wheel geometry                                                                                                                                                            |
| `src/vite-env.d.ts`                                                                                   | Vite types + `__APP_VERSION__`, `__CATALOGS__`                                                                                                                                                                                     |
| `src/build/csp.ts`                                                                                    | Build step: hash-based Content-Security-Policy (+ `csp.test.ts`)                                                                                                                                                                   |
| `src/build/tablesBlob.ts`, `src/build/noLimits.ts`                                                    | Build step: encrypted tables block of the live build (password from `SPORTABZEICHEN_PAKET_PASSWORT`), proof of no plain limits (+ tests)                                                                                           |
| `src/logic/tablesCrypto.ts`, `src/logic/tablesPackage.ts`                                             | AES-GCM/PBKDF2 of the tables package, payload check, merge into the catalogs (`tests/logic/tablesCrypto.test.ts`)                                                                                                                  |
| `src/build/catalogFiles.ts`                                                                           | Build step: loads every `catalog/<year>/` + `catalog/local/` file; a broken package stops the build (+ test)                                                                                                                       |
| **`src/logic/`**                                                                                      | **UI-free data + rules**                                                                                                                                                                                                           |
| `src/logic/types.ts`                                                                                  | All entities (Catalog, Exercise, Requirement, DisabilityClass, Workbook, Athlete, …)                                                                                                                                               |
| `src/logic/reference.ts`                                                                              | Fixed reference data: groups, levels/points, award bands, tracks, measure kinds, age limits                                                                                                                                        |
| `src/logic/catalogPackage.ts`                                                                         | Checks the raw JSON of a catalog year and assembles it (`assembleCatalog`), `catalogForYear`                                                                                                                                       |
| `src/logic/classes.ts`                                                                                | Active classes of an athlete, class tree (main classes + subgroups) for the Einstufung                                                                                                                                             |
| `src/logic/catalog.ts`                                                                                | Lookups, `requirementFromRow` (card notation), `validateCatalog`                                                                                                                                                                   |
| `src/logic/age.ts`                                                                                    | Age in the exam year (Jahrgangsprinzip), ISO-date check                                                                                                                                                                            |
| `src/logic/measure.ts`                                                                                | Parse/format values per measure kind (stored in smallest unit)                                                                                                                                                                     |
| `src/logic/combinations.ts`                                                                           | Selections → combinations (variants per class, "class decisive"), grouping by athlete/exercise                                                                                                                                     |
| `src/logic/evaluation.ts`                                                                             | Level per measurement, best per group, points, award, notes (German texts)                                                                                                                                                         |
| `src/logic/swim.ts`                                                                                   | Nachweis der Schwimmfertigkeit (Kap. 4.2): validity, ways by age, proof from recorded swims                                                                                                                                        |
| `src/logic/workbook.ts`                                                                               | Workbook reducer (cascades on athlete removal / class change)                                                                                                                                                                      |
| `src/logic/merge.ts`, `src/logic/removal.ts`                                                          | Merging two workbooks (plan + apply, decisions); removal marks written on removal                                                                                                                                                  |
| `src/logic/fileFormat.ts`                                                                             | Save/load JSON with full validation                                                                                                                                                                                                |
| `src/logic/fileName.ts`                                                                               | Suggested file name                                                                                                                                                                                                                |
| `src/logic/stopwatch.ts`                                                                              | Stopwatch state machine, finish times, card reading (cut off) + one finer digit                                                                                                                                                    |
| `src/logic/finishVideo.ts`                                                                            | Zielvideo: rolling buffer, pictures around each „Zieleinlauf“, press marked, time of a picture (memory only)                                                                                                                       |
| `src/logic/counter.ts`                                                                                | Tally counter reducer                                                                                                                                                                                                              |
| `src/logic/metronome.ts`                                                                              | Metronome timing (beats in a window, pattern labels, repetitions), presets per exercise (`metronomePresetFor`)                                                                                                                     |
| **`src/io/`**                                                                                         | **Browser APIs**                                                                                                                                                                                                                   |
| `src/io/browserDraft.ts`                                                                              | localStorage draft (every failure returned with reason)                                                                                                                                                                            |
| `src/io/fileTransfer.ts`                                                                              | Download/upload of the workbook file                                                                                                                                                                                               |
| **`src/ui/`**                                                                                         | **Rendering only**                                                                                                                                                                                                                 |
| `src/ui/App.tsx`                                                                                      | Shell: workbook, draft, tool state, messages; the pages behind the wheels                                                                                                                                                          |
| `src/ui/Classes.tsx`                                                                                  | Page „Klassen“: classes A–J with subgroups and criteria (Einstufungshilfe)                                                                                                                                                         |
| `src/ui/Stopwatch.tsx`                                                                                | Stopwatch with finish times and Schnelligkeit/Ausdauer readings; `compact` at the exercise on „Erfassen“; Zielbilder per finish                                                                                                    |
| `src/ui/useFinishVideo.ts`                                                                            | Zielvideo camera (App level): getUserMedia, frame loop, JPEG pictures into memory                                                                                                                                                  |
| `src/ui/FinishVideo.tsx`                                                                              | Zielvideo switch + live picture, Zielbilder viewer (step, mark of the press, take the time)                                                                                                                                        |
| `src/ui/Counter.tsx`                                                                                  | Tally counter (acts on pointer down)                                                                                                                                                                                               |
| `src/ui/Metronome.tsx`                                                                                | Metronome: Web Audio look-ahead scheduling, beat light, up/down labels; started by a click (audio unlock on touch)                                                                                                                 |
| `src/ui/fastPress.ts`                                                                                 | Pointer-down handlers with keyboard fallback; hand the action the moment of the press (`pressTime`)                                                                                                                                |
| `src/ui/styles.css`                                                                                   | Styles (light/dark)                                                                                                                                                                                                                |
| `tests/logic/`                                                                                        | Unit tests of every logic module                                                                                                                                                                                                   |
| `tests/fixtures/testCatalog.ts`                                                                       | **Test-only** limits + sample workbook                                                                                                                                                                                             |
| `tests/static/hiddenChars.test.ts`                                                                    | Guard against invisible characters in sources                                                                                                                                                                                      |
| `tests/tools/importArchive.test.ts`                                                                   | Archiving of `import/` (temp project under `.tmp/`)                                                                                                                                                                                |
| `src/logic/session.ts`, `src/io/pruefungstag.ts`                                                      | „Prüfungstag“: state per device (numbers, names; own localStorage entry), `tests/logic/session.test.ts`                                                                                                                            |
| `src/logic/children.ts`                                                                               | Children by first name + birth year, groups (check, label, twins, current group, delete with group)                                                                                                                                |
| `src/logic/transferView.ts`, `src/ui/QrLoop.tsx`, `src/ui/QrScan.tsx`                                 | „Übertragen“: loop beat, send choice, preview texts and cautious defaults (pure, `tests/logic/transferView.test.ts`); QR loop display; camera scanner                                                                              |
| `src/logic/spazView.ts`, `src/ui/pages/SpazPage.tsx`                                                  | „Je Kind“ › „Für SpAz abtippen“: results named as SpAz names them, text to copy (Stufe 1, display only), `tests/logic/spazView.test.ts`                                                                                            |
| `src/logic/overview.ts`, `src/logic/capture.ts`                                                       | „Möglich“ (offers by exercise/child, variants) and „Erfassen“ (rows, class/variant choice, live level)                                                                                                                             |
| `src/ui/pages/`                                                                                       | `GroupsPage`, `ChildrenPage`, `PlanPage`, `PruefungstagPage`, `PossiblePage`, `SwimProof`, `HeatPages` + `HeatTools` (Durchgang, Zuordnen), `CapturePage`, `ResultPages` (Je Kind, Gruppe), `SetupPage`, `FilePage`, `GroupSwitch` |
| `docs/aufbau-offene-punkte.md`                                                                        | What the official texts leave open about each exercise's setup (to clarify)                                                                                                                                                        |
| `catalog/local/2026.details.json`, `catalog/local/2026.images/`                                       | NOT versioned: Ausführung per variant (ladder step sequences, Gerätturnen elements) — DOSB text verbatim, cut-out pictures (WebP)                                                                                                  |

---

## Data Model

Authoritative reference: [`docs/data-model.html`](docs/data-model.html). Regenerate from source
whenever `src/logic/types.ts`, `reference.ts`, a catalog package or the reducer changes.

Key decisions:

- Values are stored in the **smallest unit** (s, 1/10 s, cm, whole points) → integer comparisons.
- **Direction** (more/less is better) follows from the limits' order (Bronze < Gold ⇒ more is
  better) — one card row can mean a time _or_ a duration (e.g. MmB "Schwimmen / Dauerschwimmen").
- A **requirement** carries the concrete variant per age (`label`, e.g. "800 m", "Schlagball
  (80 g)"), because one card row maps to different exercises by age/class.
- **No Verbandsabzeichen** (removed 2026-11-01). Files of 0.1.0 carry an empty `badgeRecords`
  list, which `upgradeWorkbook` drops; a file with entries is refused with its reason (never dropped
  unseen).
- **Ausgleichsbedingung / combined classes** are captured completely as `ManualAssessment` (free
  text condition + performance, who set it, the examiner's level). They make the result
  _paper card only_ — the platform records them with the final result only (DOSB MmB info sheet).
- **Classes:** `classIds` = every matching class, `inactiveClassIds` = matching but deliberately not
  used by the examiner (kept visible, not evaluated). Subgroups via `DisabilityClass.parentId`.
- **Per group** the decisive result is: manual decision > choice in the final profile
  (`ProfileChoice`) > best result (as Sportabzeichen-Digital takes the best values automatically).

---

## Known Limitations

- **Done (Tobias decision, 2026-12-02): the live build carries the local tables AES-GCM-encrypted,
  unlocked in the app with a password.** Page „Datei“ › „Tabellen“ (`TablesSection.tsx`): status
  nicht enthalten / gesperrt / entsperrt (a plain build shows „enthalten“), password field (16 px,
  `type=password`, `autocomplete=off`), „Entsperren“ / „Wieder sperren“. Logic `tablesCrypto.ts`
  (`encryptPackage` / `decryptPackage`: PBKDF2-SHA256 ≥ 600 000 rounds, random salt + IV per build,
  AES-GCM with a fixed AAD, key check so „Passwort falsch“ is told from „beschädigt“, WebCrypto only,
  crypto injectable) and `tablesPackage.ts` (payload = the assembled catalogs with tables, checked by
  `validateCatalog` after opening, `mergeCatalogs` replaces the public catalog of the same year).
  The opened package lives only in App memory (never localStorage/IndexedDB, password never kept).
  Build (`src/build/tablesBlob.ts`, `vite.config.ts`): password only from the environment variable
  `SPORTABZEICHEN_PAKET_PASSWORT` (never printed, a password under 12 characters stops the build,
  under 20 gets a hint). Profile `live` (`encryptedTables: true`, `localTables: false`): with the
  variable AND `catalog/local/` the blob goes into the page (`__TABLES_BLOB__`), the page's own
  catalogs stay without limits; without either the build does **not** fail, builds without tables
  and says so in the log. `file` and `hosted` (test) keep plain tables as before — the smallest
  clean rule, no blob there. `tools/pruefe-ohne-grenzwerte.ts` (`src/build/noLimits.ts`) also fails
  on plain limit rows or inlined pictures, so a live build with a blob still proves no plain table.
  MT-48.
- **The encrypted block is publicly downloadable** (live build): anyone can fetch it and guess
  passwords offline. Security rests entirely on the password's strength — **at least 20 characters**
  (random or a long passphrase); 600 000 PBKDF2 rounds only slow a guess down. Giving the password
  away gives the tables away; once opened on a device the tables are in its memory, and a changed
  password needs a new build. Rights: nothing is published as clear text, but the encrypted block
  is still a distribution of DOSB/DBS tables to everyone who gets the password — only after
  DOSB/DBS have clarified the rights.
- **Limits only in builds with the local package** (`catalog/local/`, never in git — on the PC or
  in a cloud session with the companion repo, where `dist/` then holds the tables too) — the
  public plain file says „ohne Grenzwerte gebaut“. Gerätturnen descriptions per level and the
  platform's discipline descriptions are not taken over.
- **25 m Schwimmen in Minuten / 200 m Handbike** are entered in min:sec as on the platform; the
  DBS handbook describes neither, the Wegweiser reads speed in tenths — clarify.
- **Zielwurf/Fußballzielstoß** count ring points per the DBS handbook; the platform calls the value
  a count — same numbers, the label differs.
- **Rights to the tables** — DOSB/DBS tables, texts and pictures live only in the local package
  (private companion repo), never in this repo; README, docs/quellen.md and the app state that they
  are not under the AGPL and that others must clarify use with DOSB/DBS directly. Passing a BUILT
  file with tables to other examiners is the user's own distribution — ask DOSB/DBS first.
- **Limits are taken over only after a check against the official tables** (DBS handbook, DOSB
  tables); the record of that check is in the companion repo.
- **G II Geschicklichkeitsgehen not offered at 14–17, 35–44, 65–74** — the G II card leaves these
  fields empty, while G I/G III and the platform offer 1x/2x/3x there (probably a handbook layout
  error). DECIDED (Tobias, 2026-11-02): follow the card, i.e. not offered; adjust later if the DBS
  confirms the platform. The converter must keep these fields empty and a test must lock it.
- **Erweiterter Leistungskatalog Koordination — done** (2026-11-10): Kraft 6.2.6.1–4 (counted, 18+)
  and Koordination 6.4.7.1–4 (`ball-grip`, `kick-catch`, `t-run`, `coordination-ladder`, regular from 6) are modelled, with their SpAz labels in `spaz.json`.
- **Subclasses — done** (2026-11-10): the public catalog holds the main classes A–J; the subclasses
  (B 1 … H 4, keys of the requirements) and their criteria come with the local class file
  (`catalog/local/2026.classes.json`) — without the local package the public file has only A–J.
- **Verbandsabzeichen not supported** (decided 2026-11-01) — a group replaced by a Verbandsabzeichen
  (Kap. 8.4) is entered directly in the target system; the app's evaluation of that athlete then
  shows the group as open.
- **SpAz names complete, variant link by numbers** — `spaz.json` has the 4 ELK Koordination labels
  too; the MmB speed entry "Radfahren … - Langstrecke" is printed that way on all 44 Behindertensport
  Laufzettel (probably meant Kurzstrecke, shown as a note). Which SpAz label („Laufen (800m)“ vs
  „(3000m)“) fits a variant `spazView` derives from the numbers of the variant, else the examiner
  chooses — never guessed; exercises without a label (e.g. Fußballzielstoß) say „unbekannt“.
- **Setup texts have open points** — 37 exercises carry details the sources leave open (listed in
  `docs/aufbau-offene-punkte.md`, not guessed in the text); Fußballzielstoß, 25 m Schwimmen in
  Minuten and 200 m Handbike have no description in the DBS handbook.
- **Swim-proof rules for MmB** follow the DOSB-Wegweiser — compared with the DBS handbook on
  2026-11-18: it refers to the Wegweiser, frees nobody, names the same ways and validity. Swimming
  aids only after asking the DBS (4.10): not modelled, a note on the paper card.
- **Schwimmnachweis by way, not checked against age at an earlier year** — the app offers only the
  ways of the child's age in the exam year; an earlier year is a year only (no way). A recorded swim
  counts whatever its level for Ausdauer (the Wegweiser: no minimum time), the app cannot see
  whether the distance was swum to the end — the examiner records only completed swims.
- **Stopwatch reading** follows the Wegweiser wording "abgelesen" (6.1 "auf Sekunden", 6.3 "auf
  Zehntelsekunde"): finer digits are cut off, and one finer digit is shown so the examiner can
  judge borderline cases (Tobias, 2026-11-01). No rounding direction is stated in the sources.
- **Ausgleichsbedingung is free text** (Stufe 2): the app checks that the fields are filled, never
  whether condition and level fit; a new entry is offered for MmB children only, and the result stays
  on the paper card (the platform takes it only with the final result).
- **No automatic transfer/export** to SpAz or Sportabzeichen-Digital: only the display „Je Kind“ › „Für SpAz abtippen“ (2026-12-03, Stufe 1) with text to copy — order not yet that of the SpAz mask, value format unchecked; where several SpAz names fit, the examiner chooses (never guessed).
- **„Prüfungstag“ only keeps the state per device** (since 2026-12-03, numbers and names): it merges
  nothing and shares nothing between devices; the other device's name is typed by the user once per
  merge. „Übertragen“ exists since 2026-12 (a group or the workbook by QR loop, text or file).
- **Removals only as a question** (Tobias 2026-12): the other device's removal marks are offered, never
  applied unasked; a removal on both devices is taken over silently only where the thing is already
  gone here. An unfinished received workbook/preview is lost when the page is left.
- **Reading QR codes on a real phone is unchecked** — the scanner ran only on Chromium's fake camera
  (jsQR path); iPhone Safari/home screen and a camera filming a real screen are open (MT-49).
- **Start without login not yet tried on a phone** — locked by `tests/build/sw.test.ts` with
  stand-ins; open on devices (MT-19): whether the browser's own check of `sw.js` outside the office
  (it gets a 401) ever shows a login dialog, and the first start from the home screen on iPhone
  (its own storage — open it once in the office, MT-18).
- **On the old IONOS folder** remote testers got updates only by „Mit Anmeldung aktualisieren“ (the
  quiet look sent no credentials until 2026-11-15; one tester login, list in the gitignored
  `deploy/.local/`). In the bunny.net test zone the look carries the zone's cookie (see below).
- **Update flow (2026-11-10, after „in meinem Handy geht es nicht“):** the top bar shows „Stand
  <commit>“ (`__APP_STAND__`); the look for a version runs at start and whenever the app comes back
  to the screen, sends the page's own Stand, and the worker reports `neu` also when the stored page
  is another than the running one (stored at an earlier start, never reloaded) — then the status is
  the green button „Neue Version – neu starten“.
- **Updates in the bunny.net test zone — adjusted, untried on devices** (2026-11-15, read from the
  login script of the private repo `Testumgebung`, `zugang/src/logik.ts` and `rahmen.ts`): without a
  cookie the zone answers 401 with HTTP Basic; with the cookie `__Secure-Zugang` (HMAC, 400 days,
  `Path=/; Secure; HttpOnly; SameSite=Lax`, renewed on requests) it lets the request in and sends
  `Cache-Control: private, no-cache`. So the quiet look now sends the device's cookie
  (`same-origin`) — the new version arrives anywhere online, and those requests also keep the cookie
  renewed on a device that otherwise starts from its cache. „Mit Anmeldung aktualisieren“ (a
  navigation: Basic dialog when the cookie is gone, then the cookie) and the manifest's
  `use-credentials` (sends the cookie) work as they are. Regression test in `sw.test.ts` (shown
  failing on the old worker). Open on devices (MT-43): the login on the home-screen app, an update
  arriving without the office, „Tester einladen“, the camera. The zone already allows the camera:
  its rule „Sicherheits-Header“ from the `Testumgebung` setup sends `Permissions-Policy:
camera=(self), …` (checked 2026-11-15 without login and by Claude in Chrome; record in the
  companion, `hosting/bunny-testzone.md`). A new address means a new
  install — save the groups as a file first. A login page answered instead of the app is never
  stored (`isApp` in `sw.js`).
- **Hosted file with DOSB/DBS tables** in the protected folder (decided 2026-11-10): giving testers
  access is distribution — clarify with DOSB/DBS before other examiners get it.
- **Browser draft is not reliable** — Safari drops site data after 7 days without use; the saved
  file is the real record.
- **Ausführung only with the local package** — the public plain file has no step sequences or
  Gerätturnen pictures (DOSB rights, like the tables); the video links open YouTube outside the app
  and need internet. MmB Gerätturnen-like exercises have no details (the DBS handbook has none).
- **A stored time of 0 makes a file unreadable** — since PR #7 `fitsMeasure` refuses a time below one
  unit, and `parseWorkbook` refuses the whole file with „Wert ungültig“. Not loosened (2026-12-02): a
  tolerant load would have to drop that measurement, which is data loss, and the reader has no
  channel for named warnings yet. A file from before PR #7 with such a value needs the value edited
  out by hand.
- **Sex:** only w/m (evaluation categories); non-binary athletes choose one (Wegweiser 2026).
- **Zielvideo not yet tried on a real phone** (2026-11-11) — checked only with Chromium's fake camera.
  Open (MT-42): iPhone Safari/home screen (camera permission, the off-page video element), frame rate
  and memory on older phones, and **whether the phone's browser gives the camera's capture time** —
  without it the pictures only show the finish and no time can be taken (on purpose: the camera's
  delay would make it late). With it, the picture's time is exact to the picture, but the line is
  crossed between two pictures (≈ 3 hundredths at 30 fps); the start stays pressed by hand.
  Whether a Zielbild is accepted as proof is the examiner's call; the pictures are never kept, so
  they cannot serve as a record. Filming people needs their consent (note in the app).
- **Labels renamed on 2026-11-11** (both-arms shot put, Rollstuhlparcours, Zielwurf H III) — an MmB
  measurement saved before under the old label shows „Die Variante des Messwerts gibt es … nicht“;
  enter it again (no alias table).
- **A Durchgang is not saved** — it lives in the app's memory like the running stopwatch; an app
  restart by the phone loses results not yet saved on „Zuordnen“.
- **„2,5 km Radfahren (Tandem bei Behinderungsklasse F)“** keeps the platform's addition for every
  class; the G II card names only „Radfahren 2,5 km“. Geschicklichkeitsgehen/Rollstuhlparcours show
  1/2/3 where the card prints 1x/2x/3x.

---

## Development Server Ports

| Server                          | Port |
| ------------------------------- | ---- |
| Vite dev server (`npm run dev`) | 5178 |

## Commands

```bash
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" test        # unit tests (Vitest)
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run typecheck
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run lint
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run build   # → dist/index.html
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run build:hosted   # → dist-hosted/ (app to install)
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run hochladen -- -OhneRueckfrage   # target app
npm --prefix "c:/skripte/public/Sportabzeichen-Vorerfassung" run import:archivieren -- "<Bezeichnung>"  # after each processing
```

Note: the `cd-discipline` hook mistakes a shell variable holding this hyphenated project name for
a PowerShell cmdlet — write the full path inline instead of `P=".../Sportabzeichen-Vorerfassung"`.
In a cloud session the same scripts run from the checkout (`npm test`, …), except `hochladen` and
`tester` (PC only).

_Last updated: 2026-12-06_
