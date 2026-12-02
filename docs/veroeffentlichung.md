# Veröffentlichung aus den Zweigen `test` und `main`

Plan (Tobias, 2026-12): zwei Zweige, zwei Fassungen. Der Upload geschieht im privaten Repo
`Freigabe`; hier steht nur, was dieses Repo dafür bereitstellt und was dort angepasst werden muss.
Was `Freigabe` heute genau tut, ist von hier aus nicht sichtbar — die Punkte unten sind Wünsche an
dessen Einrichtung, keine Annahmen über seinen Inhalt.

## Was dieses Repo liefert

| Zweig  | Fassung                     | Befehl                 | Ordner         | Tabellen von DOSB/DBS           |
| ------ | --------------------------- | ---------------------- | -------------- | ------------------------------- |
| `test` | Testzone, „Tester einladen“ | `npm run build:hosted` | `dist-hosted/` | nur mit Begleitrepo, sonst leer |
| `main` | live                        | `npm run build:live`   | `dist-live/`   | **nie** (auch nicht lokal)      |

- Profil `live` (`src/build/profiles.ts`): wie `hosted` (Dienstprogramm, Manifest, Symbole,
  `connect-src 'none'`), aber `stage: 'live'`, ohne `/_zugang/einladen` und mit `localTables: false`:
  `catalog/local/` wird nicht gelesen, auch wenn der Ordner existiert. Grund: Rechte von DOSB/DBS
  sind noch nicht geklärt. Tests: `src/build/csp.test.ts`, `src/build/catalogFiles.test.ts`.
- Die Prüfung „Tests“ (`.github/workflows/tests.yml`, Name unverändert) läuft bei Push auf `main` und
  `test`, bei Pull Requests und von Hand (`workflow_dispatch`). Sie baut alle drei Fassungen und
  prüft mit `tools/pruefe-ohne-grenzwerte.ts`, dass die Builds im Runner keine Grenzwerte tragen.
- Ein Build ist an seinen Commit gebunden: `Stand` zeigt den kurzen Commit.

## Was in `Freigabe` zu ändern ist

1. Zweig `test`: auf grünes „Tests“ für genau den hochzuladenden Commit warten (wie bisher), dann
   `npm run build:hosted` und den Inhalt von `dist-hosted/` in die Testzone hochladen.
2. Zweig `main`: auf grünes „Tests“ für genau diesen Commit warten, dann `npm run build:live` und den
   Inhalt von `dist-live/` in die Live-Zone hochladen. Die Live-Zone braucht keinen Zugangsschutz der
   Testumgebung (ob und wie sie geschützt ist, entscheidet Tobias).
3. Die Ziele (Zonen/Ordner) für `test` und `main` getrennt führen; ein Upload darf nie Ordner der
   anderen Fassung berühren.
4. Beide Uploads brauchen das Dienstprogramm `sw.js` im Ordner (Teil des Build-Ordners). Der Header
   `Permissions-Policy: camera=(self)` (Zielvideo) muss auch für die Live-Zone gesetzt sein.
5. Ein Wechsel der Adresse bedeutet eine neue Installation auf den Geräten (Gruppen vorher als Datei
   sichern).
