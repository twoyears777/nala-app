# nala-app

Installierbare Web-App für Nala, einen Hund: Termine, Impfungen, Medikamente, Pflege, Gewicht, Tagebuch, Ausgaben, Dokumente und Notfallpass, mit drehbarem 3D-Modell.

- App: https://twoyears777.github.io/nala-app/ (Zugang nur mit Kennwort)
- Aufbau und Server-Schnittstelle: [ARCHITEKTUR.md](ARCHITEKTUR.md)
- Tests: `node --test tests/*.test.js` (braucht Playwright mit Chromium)
- Nach jeder Änderung an App-Dateien: `node werkzeug/fassung.js`, sonst installiert sich die neue Version nicht
