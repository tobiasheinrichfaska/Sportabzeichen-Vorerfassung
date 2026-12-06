# Übertragen, Prüfungstag, Einstufung, Endprofil (MT-49 … MT-51, MT-53, MT-54)

Mit zwei echten Geräten prüfen, am besten **iPhone ↔ Android** und je einmal in beide Richtungen.
Die Entwicklungsprüfung lief nur in Chromium mit einer Test-Kamera (siehe `CLAUDE.md`, „Übertragen“);
**ob die Kamera von iPhone-Safari und aus dem Home-Bildschirm einen Code liest, ist offen.**

## MT-49: Übertragen – QR, Text, Datei

**Vorbedingungen:** zwei Geräte mit der App (Gerät A hat eine Gruppe mit mehreren Kindern und
Messwerten, Gerät B ist leer). Erlaubnis für die Kamera erteilen, wenn gefragt. Beide Geräte
mindestens 30 cm Abstand, Helligkeit des sendenden Bildschirms hoch.

### Senden (Gerät A)

1. Rad: „Geräte“ › „Übertragen“.
   - Oben „Senden“ mit „Ganze Mappe“ und je Gruppe einem Knopf; darunter eine Zeile wie „Ganze
     Mappe: 40 Kinder, 1 Gruppe, 120 Messwerte.“
2. „QR-Codes zeigen“.
   - Ein großer Code auf hellem Grund (auch im Dunkelmodus), darüber „1 von 3“; alle ~1,2 s der
     nächste Code. „Pause“ hält an, „Weiter“ setzt fort, „◀ Zurück“ / „Vor ▶“ gehen einzeln.
   - „Groß zeigen“ füllt den Bildschirm weiß; „Verkleinern“ geht zurück.
3. Eine Gruppe antippen statt „Ganze Mappe“.
   - Die Zeile nennt nur diese Gruppe; die Codes sind verschwunden und werden neu erzeugt.
4. „Gröber (mehr Codes, leichter zu lesen)“, dann „QR-Codes zeigen“.
   - Mehr Codes, jeder mit größeren Punkten – hilft bei schlecht lesbaren Bildschirmen.
5. „Als Text kopieren“.
   - „Text kopiert (… Zeichen)“. Geht das Kopieren nicht, erscheint ein Feld mit dem Text zum
     Markieren und Kopieren.
6. „Teilen“.
   - iPhone: Teilen-Menü (Nachrichten, AirDrop, Dateien …); Android ebenso; sonst ein Download
     `….uebertragung.txt`.

### Empfangen (Gerät B)

7. „QR scannen“, Kamera auf den Bildschirm von A halten.
   - Kamera startet (Erlaubnis), Anzeige „1 von 3, es fehlen 2, 3“ wächst; ein Code, der im Bild
     bleibt, zählt nur einmal. Reihenfolge ist egal.
   - **Notieren:** wie lange es dauert, ob iPhone-Safari die Codes liest, ob „Gröber“ nötig ist.
   - Nach dem letzten Teil geht die Kamera von selbst aus (kein grünes/oranges Kamerazeichen mehr).
8. Fremden Code scannen (z. B. einen beliebigen QR-Code).
   - Rot: „Das ist kein Code dieser Übertragung.“ – nichts wird übernommen.
9. „Kamera aus“ tippen, während die Kamera läuft; die Seite wechseln, während sie läuft.
   - Die Kamera ist aus (Kamerazeichen des Geräts erlischt). Die Zielvideo-Kamera lässt sich
     danach wieder einschalten.
10. Läuft „Zielvideo“ auf der Stoppuhr, dann „QR scannen“.
    - Meldung, dass die Kamera für „Zielvideo“ benutzt wird – dort zuerst ausschalten.

### Vorschau und Übernehmen

11. Nach dem Empfang (QR, „Text einfügen“ + „Prüfen“ oder „Datei öffnen …“ mit einer
    `.uebertragung.txt` oder einer gespeicherten Mappe) erscheint „Das kommt vom anderen Gerät“.
    - „Neu: … Kinder, … Messwerte“ und „Schon vorhanden: …“.
    - **Nichts** ist übernommen, bevor „Übernehmen“ getippt wird; „Verwerfen“ lässt alles, wie es war.
12. Dublette: auf beiden Geräten dasselbe Kind (gleicher Vorname, Jahrgang, Geschlecht) getrennt
    angelegt, dann übertragen.
    - „Ist das dasselbe Kind?“ mit Angaben von dort und hier und „Dasselbe Kind“ / „Anderes Kind“.
    - Ohne Antwort rot: „Noch nicht entschieden – gilt als anderes Kind“ und unten „Offene Fragen“.
    - „Übernehmen“ ohne Antwort: das Kind steht danach doppelt. Mit „Dasselbe Kind“: ein Kind, die
      Werte beider Geräte vereint.
    - Unterscheiden sich Angaben (Klassen, Einwilligung, Schwimmnachweis), kommt je Angabe
      „Wert von hier behalten“ / „Wert von dort nehmen“. Hier „Einwilligung liegt vor“, dort
      „nicht vor“: nur Hinweis, sie bleibt.
13. Gleich benannte Gruppe mit anderer Kennung.
    - „Gruppe „…“ gibt es hier auch“ mit „Zusammenlegen“ / „Eigene Gruppe“ (Standard: eigene).
14. Auf Gerät A einen Messwert oder ein Kind löschen (Wert war vorher auf beiden Geräten), dann
    A → B übertragen.
    - Auf B: „Auf dem anderen Gerät gelöscht – hier auch löschen?“ mit „Behalten“ (Standard) und
      „Auch hier löschen“. **Ohne Antwort wird nie gelöscht.**
15. Umgekehrt: auf B gelöscht, auf A noch da.
    - „Hier gelöscht, dort noch vorhanden – wieder übernehmen?“, Standard „Gelöscht lassen“.
16. Ein Gerät auf ein anderes Prüfungsjahr stellen (Datei › Prüfungsjahr), dann übertragen.
    - Roter Hinweis mit Kästchen „Ja, die Mappen sind von verschiedenen Prüfungsjahren …“;
      „Übernehmen“ ist grau, bis es angehakt ist.
17. „Übernehmen“.
    - „Übernommen“ mit Zahlen („+3 Kinder, +9 Messwerte …“) und „Jetzt in der Mappe …“. Oben
      steht „Nicht als Datei gesichert“; „Als Datei speichern“ sichern.
18. Dieselbe Übertragung noch einmal empfangen.
    - „Neu: nichts“, „Schon vorhanden: …“, „Alles ist schon hier“.

### Aufräumen

19. Seite verlassen (anderes Rad) und Tab/App schließen.
    - Keine Kamera, kein Wechsel der Codes im Hintergrund. Nach Neustart ist von der Übertragung
      nichts mehr da außer dem, was übernommen wurde (Entwurf/Datei).
20. Auf dem iPhone im Home-Bildschirm-Betrieb wiederholen (eigener Speicher, eigene Kamera-
    Erlaubnis) und das Ergebnis notieren.

## MT-50: Prüfungstag – Stand je Gerät

**Vorbedingungen:** zwei Geräte (A, B) mit der App und je einer Mappe mit Kindern und Werten.

1. Auf A: „Geräte“ › „Prüfungstag“. Gerätenamen „Start“ eintragen, „Merken“.
   - Der Name bleibt nach einem Neuladen stehen. „Stand je Gerät“ sagt „Noch kein Abgleich notiert“.
2. Auf B: „Übertragen“ › QR scannen, Vorschau, „Übernehmen“ (wie MT-49). Danach „Prüfungstag“.
   - Oben „Eine Übernahme ist noch keinem Gerät zugeordnet“ mit Zeit, Quelle (QR-Codes/Text/Datei),
     Zahlen von dort und neu hier.
3. Im Feld „Von welchem Gerät?“ „Start“ eintippen, „Zuordnen“.
   - Die Übernahme verschwindet aus der offenen Liste; unter „Stand je Gerät“ steht „Start“ mit
     „Zuletzt abgeglichen …“, „Dort standen …“ und „Seit dem Abgleich hier nichts Neues“.
4. Auf B einen Messwert erfassen, zurück auf „Prüfungstag“.
   - „Seit dem Abgleich neu hier: mindestens 1 Messwert …“.
5. Noch einmal übernehmen (Datei oder Text) und „Start“ als Chip antippen, „Zuordnen“.
   - „(2 Abgleiche)“, die neue Zeit steht da.
6. „Verwerfen“ bei einer offenen Übernahme und „Aus der Übersicht entfernen“ bei einem Gerät
   (jeweils mit Nachfrage) lassen Kinder und Werte unberührt. „Neuer Prüfungstag“ leert nur die Liste.
7. Hell und dunkel, iPhone-Breite: nichts läuft seitlich aus dem Bild.

## MT-51: Einstufung am Kind – Klasse „nicht werten“

**Vorbedingungen:** Gruppe mit einem MmB-Kind (Beispielgruppe oder eigenes Kind, Paket mit Tabellen für
Untergruppen und Kriterien).

1. „Vorbereiten“ › „Kinder“, Kind antippen, „MmB“ wählen, zwei Klassen antippen (z. B. „B 2“ und „H 1“).
   - Unter den Klassen steht je Klasse eine Zeile mit eigenem Knopf „nicht werten“ und „Kriterien …“.
2. „nicht werten“ bei einer Klasse antippen, „Speichern“.
   - In der Liste steht „B 2 – nicht gewertet (passt, aber nicht verwendet)“, Knopf „wieder werten“.
     Antippen des Klassen-Chips ändert nur die Auswahl, nie den Zustand „nicht gewertet“.
3. In der Liste (ohne Bearbeiten) „wieder werten“ antippen: die Klasse gilt sofort wieder.
4. „Kriterien …“ aufklappen: Beschreibung der Klasse (bei Untergruppe zuerst die der Hauptklasse). Ohne lokales
   Paket steht dort ein Hinweis, dass die Kriterien fehlen.
5. Klasse wieder abwählen (Chip) und „Speichern“: auch „nicht gewertet“ ist weg.
6. „Möglich“ (je Kind) und „Erfassen“: bei einem Kind mit nicht gewerteter Klasse steht „nicht gewertet: …“;
   eine nicht gewertete Klasse bietet keine Anforderung mehr an, entscheidet also auch nicht.
7. Einen Wert mit einer später abgewählten Klasse speichern: bleibt, die Klasse zählt nicht („classInactive“).
8. Hell und dunkel, iPhone-Breite: Knöpfe mindestens 40 px hoch, nichts läuft seitlich aus dem Bild.

## MT-53: Ausgleichsbedingung eintragen (Je Kind)

**Vorbedingungen:** Gruppe mit einem regulären und einem MmB-Kind (Beispielgruppe, bei „Kinder“ ein Kind auf
„MmB“ stellen; Paket mit Tabellen, sonst fehlt „Je Kind“).

1. Rad: „Ergebnis“ › „Je Kind“, das reguläre Kind wählen: unter „Ausgleichsbedingung / Klassenkombination“
   steht nur der Hinweis, dass es das nur für MmB gibt, kein Eintragen-Knopf.
2. Das MmB-Kind wählen: oben der Hinweis „Ergebnis nur auf der Papierkarte – die Plattform nimmt
   Ausgleichsbedingungen nur mit dem Endergebnis auf.“; je Disziplingruppe „Entscheidung eintragen“.
3. Eintragen, gleich „Speichern“: eine Meldung mit allen Fehlern auf einmal (Art, Bedingung, „Festgelegt von“).
   Beim nächsten Antippen eines Feldes verschwindet sie.
4. Art, Bedingung, „Festgelegt von“ ausfüllen, Stufe „Silber“ ohne Leistung: Meldung „Leistung fehlt …“;
   „Entscheidung offen“ ohne Leistung geht.
5. Alles ausfüllen, „Speichern“: der Eintrag steht da, in der Tabelle darüber „Silber – Ausgleichsbedingung /
   Klassenkombination“; „Gruppe“ zeigt die Stufe; „Für SpAz abtippen“ hat die Zeile „Ausgleichsbedingung | …“.
6. „Ändern“, Stufe auf „Entscheidung offen“, „Speichern“: oben „Entscheidung offen“, die Auswertung meldet
   „noch nicht festgelegt“. „Abbrechen“ verwirft die Änderung.
7. „Löschen“ (mit Nachfrage): die Gruppe wird wieder nach den Messwerten gewertet.
8. Eintrag speichern, Datei sichern und wieder öffnen, oder auf ein zweites Gerät übertragen: der Eintrag ist
   unverändert da; ein anders geänderter Eintrag mit gleicher Nummer erscheint als Abweichung, lokal bleibt.
   Haben beide Geräte für dasselbe Kind und dieselbe Gruppe einen **anderen** Eintrag, fragt die Vorschau
   „Welche Entscheidung zählt“: ohne Antwort zählt der Eintrag von hier, mit „Wert von dort nehmen“ der von dort;
   beide Einträge bleiben, beim nächsten Abgleich kommt dieselbe Frage nicht wieder.
   Bei zwei Einträgen für eine Gruppe blockiert ein offener, nicht zählender Eintrag nichts („Zählt nicht …“).
9. Hell und dunkel, iPhone-Breite: Eingaben 16 px (kein Zoomen), Chips statt Auswahllisten, nichts läuft
   seitlich aus dem Bild.

## MT-54: Endprofil – Hinweis bei schwächerer Wahl, Wahl entfernen (Je Kind)

**Vorbedingungen:** Gruppe mit einem Kind (Beispielgruppe), Paket mit Tabellen; für ein Kind zwei Läufe
einer Disziplingruppe erfasst, einer deutlich besser (z. B. 800 m und 3000 m, oder zwei Zeiten).

1. Rad: „Ergebnis“ › „Je Kind“, das Kind wählen: in der Zeile der Disziplingruppe stehen die Versuche als Knöpfe,
   jeder mit Übung, Variante, Datum (z. B. „Laufen, 800 m · 03.12.2026: 04:10 (Gold)“); Versuche verschiedener
   Varianten sind am Namen zu unterscheiden.
2. Den schwächeren Versuch antippen: er zählt (Knopf gedrückt, „(gewählt)“), darunter steht ein gelber Hinweis
   „Der im Endprofil gewählte Wert liegt unter dem besten Wert dieser Gruppe …“. Nichts ist gesperrt.
3. „Für SpAz abtippen“ aufklappen: die Zeile dieser Gruppe trägt denselben Hinweis, ohne Grenzwerte.
4. „Bester zählt“: der Hinweis verschwindet. Wieder den schwächeren wählen, dann einen noch besseren Wert erfassen:
   die Wahl bleibt, der Hinweis erscheint.
5. Eine gewählte Messung löschen (Erfassen): unter der Tabelle steht in Gelb „Endprofil <Gruppe>: Der gewählte
   Messwert gibt es nicht mehr.“ mit „Wahl entfernen“; nach dem Antippen ist die Zeile weg, die Gruppe zählt wieder
   den besten Wert.
6. Hell und dunkel, iPhone-Breite: gelbe Hinweise lesbar, Knopf mindestens 40 px hoch, nichts läuft seitlich aus
   dem Bild.
