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
