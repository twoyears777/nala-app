# Nala-App: Aufbau und Absprachen

Web-App (claude.ai-Artifact, läuft auch lokal per file://). Sprache der Oberfläche, Kommentare und Namen: Deutsch.
Klassische Skripte (keine ES-Module, kein Build, nicht minifiziert), alles unter `window.Nala`. Keine Fremdbibliotheken.
Jede Datei: IIFE, `const N = (window.Nala = window.Nala || {})`.

## Ladereihenfolge in index.html
kern, logik, speicher, symbole, ui, klang, modell-daten, hund3d, ansichten/*, app

## Zuständig
| Dateien | Rolle |
|---|---|
| index.html, css/app.css, js/kern.js, logik.js, speicher.js, symbole.js, ui.js, app.js, ansichten/*, tests/logik* , tests/app* | Entwicklung |
| js/modell-daten.js, js/hund3d.js, werkzeug/modell-bauen.py, tests/hund* | Grafik & 3D |
| js/klang.js, tests/klang* | Sounddesign |
Niemand ändert Dateien einer anderen Rolle. Wünsche in den Abschlussbericht.

## Schnittstelle 3D (N.hund3d)
`N.hund3d.starten(canvas, optionen)` -> Steuerobjekt oder `null`, wenn WebGL2 fehlt (App zeigt dann einen ruhigen Ersatz).
Optionen: `{ punkte: [{id, zone}], beiPunkt(id), beiStreicheln(zone), beiBereit() }`
Zonen: kopf, augen, ohren, zaehne, nacken, brust, bauch, fell, pfoten, schwanz
Steuerobjekt: `punktLage()` -> `[{id, x, y, sichtbar}]` in CSS-Pixeln relativ zum Canvas; `beiBild(fn)` ruft fn nach jedem Bild auf
(damit die App ihre HTML-Knöpfe über den Hund legt); `reagieren('freude'|'nicken'|'blinzeln')`; `fokus(zone|null)` Kamera sanft hin/zurück;
`pause(bool)`; `beenden()`. Ziehen dreht, Tippen streichelt (senkrechtes Wischen muss die Seite weiter scrollen lassen: touch-action pan-y).
Canvas ist durchsichtig, die Farbe der Bühne kommt aus dem CSS. Achtet auf prefers-reduced-motion, pausiert außerhalb des Sichtfelds und bei verstecktem Tab,
passt die Haarzahl an die gemessene Bildzeit an und übersteht Verlust des WebGL-Kontexts.

## Schnittstelle Klang (N.klang)
`N.klang.an` (bool, Standard true, in localStorage 'nala.klang' gemerkt, try/catch), `N.klang.setzen(bool)`, `N.klang.spiele(name)`; wirft nie.
Namen: tippen, streicheln, freude, erledigt, gespeichert, geloescht, hinweis

## Gestaltung
Farben aus den Fotos: Petrol als Bühne, Himbeerrosa (Kissen) als einziger Akzent, Weiß und warme Felltöne als Flächen; hell und dunkel per light-dark().
Schrift: Gabarito (Titel), Figtree (Text). Keine Emoji-Symbole, eigene SVG-Symbole. Ziel ist zuerst das iPhone (390 px), dann 720 px, dann Desktop.

## Betrieb (seit 26.12.2026)
Die App ist für eine andere Person gedacht und läuft NICHT in claude.ai, sondern als eigenständige, installierbare Web-App (PWA) auf GitHub Pages
(https://twoyears777.github.io/nala-app/, Wurzel des Repos, alle Pfade relativ). Daten liegen auf dem Server (Supabase, Frankfurt), dazu eine Kopie auf dem Gerät.

## Server (server/schema.sql, server/nala/index.ts)
Eine einzige Adresse: `POST https://ooyidrnrxhbxlfohvxrm.supabase.co/functions/v1/nala`, JSON, Kopfzeile `x-nala-sitzung` (64 Hex-Zeichen), kein API-Schlüssel nötig.
| tu | hinein | heraus |
|---|---|---|
| einrichten | code, kennwort (10 bis 72 Bytes) | sitzung |
| anmelden | kennwort | sitzung |
| abmelden | | ok |
| kennwort | alt, neu | ok (alle anderen Geräte abgemeldet) |
| lesen | seit (0 = alles) | stand, eintraege: [{sammlung, id, wert oder null = gelöscht, fassung, kennungen}] |
| schreiben | aenderungen: höchstens 200 [{sammlung, id, wert oder null, mischen?, war?, kennung?}] | ergebnis: [{sammlung, id, fassung}], alles oder nichts |
| datei-hoch | typ, groesse (höchstens 20 MB; jpeg, png, webp, gif, pdf) | id, url (dorthin PUT mit Content-Type) |
| datei-urls | ids (höchstens 200) | urls: {id: Adresse, 24 h gültig} |
| datei-weg | id | ok |
Fehler: `{fehler}` mit 400 ungueltig / typ / kennwort_laenge / nicht_eingerichtet, 401 abgemeldet, 403 falsch, 409 konflikt, 413 zu_gross, 429 zu_oft (15 Min. Sperre), 507 voll, 500 server.
`mischen: true` ergänzt bei `tage` nur die Felder in `gaben`. Es gibt genau einen Zugang, deshalb keinen Benutzernamen. Vergessenes Kennwort: neuer Einrichtungscode (setzt der Betreiber).

Mehrere Geräte: `war` ist die Fassung, auf der eine Änderung beruht (0 = gab es nicht), `kennung` ihre eigene Nummer. Hat inzwischen ein anderes Gerät gespeichert oder ist die Kennung schon angewandt (nur die Antwort ging verloren), kommt 409 konflikt und nichts wird geschrieben. Die App liest dann neu, streicht schon Angewandtes aus der Warteschlange, führt zusammen (`L.anwenden`) und schickt noch einmal, beim vierten Mal ohne Vergleich. Beide Angaben sind freiwillig, damit ältere App-Fassungen weiter funktionieren.
Bremsen: Fehlversuche je Art (Anmelden, Einrichten, Kennwort) höchstens 10 je Absender und 60 insgesamt in 15 Minuten. Vom Absender wird nur ein Hash gespeichert, der nach 15 Minuten beim nächsten Versuch verschwindet. Grenzen: 25.000 Einträge, 50 MB Text, 990 Dateien, 500 MB. `nala_datei_buchen` und `nala_ki_buchen` zählen und belegen in einem Schritt.
Beendet der Server eine Sitzung, löscht die App ihre Kopie und behält nur Ungesendetes und einen angefangenen Eintrag bis zur nächsten Anmeldung.

## Updates
Ein Push auf `main` ist eine Veröffentlichung: GitHub Pages liefert die neuen Dateien nach etwa ein bis zehn Minuten aus, die App lädt sie im Hintergrund und übernimmt sie still beim nächsten Start oder sobald sie in den Hintergrund geht (`dienstStarten` in js/app.js), nie bei offener Eingabe. Jede Fassung hat im Service Worker ihren eigenen Speicher und löscht beim Übernehmen nur ältere. Vorher immer `node werkzeug/fassung.js` und alle Tests. Weil Geräte eine Zeit lang noch die alte Fassung haben, müssen Server und Datenformat immer auch mit der vorherigen Fassung funktionieren.

## Nala-Check (KI)
`js/ansichten/check.js` startet mit `{tu:'bewerten', fotos:[höchstens 4 Datei-Kennungen], frage?}` -> `{id}` eine Auswertung. `server/nala/ki.ts` schickt Fotos und Gesundheitsdaten (ohne Chipnummer, Halter, Kontakte, Ausgaben, Orte, Dokumente) an Claude und schreibt das Ergebnis als Eintrag in die Sammlung `bewertungen` (`status`: laeuft, fertig, fehler). Es kommt über den normalen Abgleich an, auch wenn die App zwischendurch zu war. Fehler: 503 ki_aus, 429 ki_grenze (höchstens 5 am Tag, 40 im Monat, gezählt in `nala_ki`).
Der Schlüssel liegt nur als Supabase-Geheimnis `NALA_ANTHROPIC_API_KEY`. Fehlt er, meldet `lesen` `ki: false` und die App zeigt die Funktion nicht.

## Pflege nur in bestimmten Monaten
Eine Pflege-Aufgabe kann `von` und `bis` haben (Monat '01' bis '12', auch über den Jahreswechsel). Außerhalb ist Pause: `L.pflegeNaechste(p, heute)` legt alles, was in die Pause fällt oder vor ihr liegen blieb, auf den Ersten des nächsten Startmonats. Ohne die Felder gilt die Aufgabe ganzjährig. `L.schutz` sagt unabhängig davon, bis wann die letzte Gabe wirkt (Abstand = Wirkdauer). Ob eine Aufgabe das anzeigt, steht in `schutz` ('ja'/'nein'), sonst entscheidet der Name (Zecke oder Floh zusammen mit Schutz, Mittel, Halsband, Tablette und Ähnlichem).

## Impfstoffe erkennen

`L.impfstoff(text)` erkennt Aufkleber-Kürzel und Markennamen (z. B. `Nobivac SHPPi + L4`) ohne Netz und ohne KI. Beim Neueintragen entsteht je Teil mit eigenem üblichem Abstand ein eigener Eintrag (Staupe/Hepatitis/Parvovirose 3 Jahre, sonst 1 Jahr, Tollwut ohne Vorschlag); das Datum ist nur ein Vorschlag, der Impfpass geht vor. `L.aktuelleImpfungen` lässt einen Eintrag erst weg, wenn neuere alles darin abdecken. Das Datenformat ist unverändert.

## Mitteilungen aufs Handy

- **App:** `js/mitteilungen.js` schaltet sie je Gerät ein und aus (Mehr → Einstellungen) und merkt die Uhrzeit, Standard 9 Uhr. `sw.js` zeigt sie an.
- **Was und wann:** `L.mitteilungen` in `js/logik.js`, eine Mitteilung zur eingestellten Uhrzeit. Impfung laut Impfpass 2 Wochen vorher (neu eingetragen und schon früher fällig: einmal am nächsten Morgen), Tierarzt und Impftermin am Tag vorher, andere Termine, Zeckenschutz und Entwurmung am Tag selbst. Nach sieben ganzen Tagen ohne Training (Tagebuch oder erledigter Trainingstermin) kommt ein Hinweis, danach jede weitere Woche. So gewünscht: Medikamente und Fellpflege melden sich bewusst nicht.
- **Server:** `server/mitteilungen.sql` (Tabellen `nala_push*`, Zeitgeber `nala-takt` alle 5 Minuten mit pg_cron und pg_net) und die eigene Edge-Funktion `server/nala-mitteilungen` (verify_jwt aus, prüft die Sitzung selbst). Der Schlüssel des Absenders entsteht auf dem Server und verlässt ihn nicht.
- **Ändert sich `js/logik.js`:** pushen, in `server/nala-mitteilungen/index.ts` den neuen Commit eintragen, Funktion neu veröffentlichen. Der Test in `tests/mitteilungen.test.js` erinnert daran.
- Was als Zeckenschutz oder Entwurmung zählt, entscheidet der Name der Aufgabe (`parasitenmittel`), nicht der Schalter für die Schutzanzeige. Unlesbare Einträge lässt der Server weg, statt abzubrechen.
- Endet die Sitzung eines Geräts, bekommt es keine Mitteilungen mehr. Nach neuer Anmeldung meldet es sich von selbst wieder an.
