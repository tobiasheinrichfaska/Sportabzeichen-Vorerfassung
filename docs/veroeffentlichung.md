# Veröffentlichung aus den Zweigen `test` und `main`

Plan (Tobias, 2026-12): zwei Zweige, zwei Fassungen. Der Upload geschieht im privaten Repo
`Freigabe`; hier steht nur, was dieses Repo dafür bereitstellt und was dort angepasst werden muss.
Was `Freigabe` heute genau tut, ist von hier aus nicht sichtbar — die Punkte unten sind Wünsche an
dessen Einrichtung, keine Annahmen über seinen Inhalt.

## Was dieses Repo liefert

| Zweig  | Fassung                     | Befehl                 | Ordner         | Tabellen von DOSB/DBS                           |
| ------ | --------------------------- | ---------------------- | -------------- | ----------------------------------------------- |
| `test` | Testzone, „Tester einladen“ | `npm run build:hosted` | `dist-hosted/` | nur mit Begleitrepo, sonst leer                 |
| `main` | live                        | `npm run build:live`   | `dist-live/`   | nie im Klartext; verschlüsselt nur mit Passwort |

- Profil `live` (`src/build/profiles.ts`): wie `hosted` (Dienstprogramm, Manifest, Symbole,
  `connect-src 'none'`), aber `stage: 'live'`, ohne `/_zugang/einladen` und mit `localTables: false`:
  `catalog/local/` kommt nie im Klartext in die Seite, auch wenn der Ordner existiert. Grund: Rechte von DOSB/DBS
  sind noch nicht geklärt. Tests: `src/build/csp.test.ts`, `src/build/catalogFiles.test.ts`.
- Die Prüfung „Tests“ (`.github/workflows/tests.yml`, Name unverändert) läuft bei Push auf `main` und
  `test`, bei Pull Requests und von Hand (`workflow_dispatch`). Sie baut alle drei Fassungen und
  prüft mit `tools/pruefe-ohne-grenzwerte.ts`, dass die Builds im Runner keine Grenzwerte tragen.
- Ein Build ist an seinen Commit gebunden: `Stand` zeigt den kurzen Commit.

## Verschlüsselte Tabellen im Live-Build (Entscheidung Tobias, 2026-12-02)

- Mit der Umgebungsvariable `SPORTABZEICHEN_PAKET_PASSWORT` **und** einem vorhandenen
  `catalog/local/` bettet `npm run build:live` die Tabellen (Grenzwerte, Klassen, Ausführung samt
  Bildern) als **einen verschlüsselten Block** ein (AES-GCM, Schlüssel per PBKDF2-SHA256 mit
  600 000 Runden, Salt und IV zufällig je Build). Die Seite selbst trägt weiter nur Kataloge ohne
  Grenzwerte; in der App entsperrt das Passwort auf „Datei“ › „Tabellen“, die Tabellen liegen nur
  im Arbeitsspeicher.
- Fehlt die Variable oder `catalog/local/`, bricht der Build **nicht**: er baut ohne Tabellen und
  schreibt „Tabellen: ohne Grenzwerte gebaut (…)“ ins Protokoll. Ein Passwort unter 12 Zeichen
  stoppt den Build; unter 20 Zeichen gibt es einen Hinweis. Das Passwort wird nie ausgegeben.
- Das Passwort muss **lang** sein (≥ 20 Zeichen, zufällig oder eine lange Passphrase): der Block
  ist öffentlich herunterladbar, jeder darf offline raten. Wer das Passwort kennt, hat die Tabellen;
  die Rechte von DOSB/DBS sind vorher zu klären.
- `test` (hosted) bleibt wie bisher: Klartext-Tabellen aus dem Begleitrepo, kein Block.
- Die Prüfung `tools/pruefe-ohne-grenzwerte.ts` gilt auch für den Live-Build mit Block: Klartext
  neben dem Block (Grenzwerte, Bilder) lässt sie scheitern.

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
6. Für den Live-Build mit Tabellen: das Passwort als Secret von `Freigabe` (z. B. Repository-Secret)
   setzen und dem Build-Schritt nur dort als Umgebungsvariable `SPORTABZEICHEN_PAKET_PASSWORT`
   mitgeben — nie in einer Datei, nie im Protokoll (Secrets werden von GitHub maskiert; den Wert
   nicht mit `echo` oder `set -x` ausgeben). Das Begleitrepo
   (`Sportabzeichen-Vorerfassung-privat`) wird neben dem Projekt ausgecheckt und `catalog/local/`
   daraus nach `catalog/local/` des Projekts kopiert (wie es dessen README beschreibt), dann
   `npm run build:live`. Was `Freigabe` heute dafür tut, ist von hier aus nicht sichtbar.
   Ohne Secret oder ohne Begleitrepo entsteht derselbe Live-Build ohne Tabellen. Die Prüfung
   „Tests“ im Projekt hat weder Passwort noch Begleitrepo und baut deshalb immer ohne Tabellen.
7. Das Passwort wird den berechtigten Prüfern auf einem anderen Weg mitgeteilt (nicht in der App,
   nicht im Repo); ein neues Passwort braucht einen neuen Build und Upload.
