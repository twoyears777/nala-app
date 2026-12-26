/* Schreibt Dateiliste, Pruefsummen und Fassungsnummer in sw.js. Nach jeder Aenderung an der App ausfuehren: node werkzeug/fassung.js
   Mit --pruefen wird nur verglichen (Rueckgabewert 1, wenn sw.js veraltet ist). */
const fs = require('fs'), path = require('path'), { createHash } = require('crypto');
const WURZEL = path.join(__dirname, '..');
const liste = (o) => fs.readdirSync(path.join(WURZEL, o), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? liste(`${o}/${e.name}`) : [`${o}/${e.name}`]));
const dateien = ['index.html', 'manifest.webmanifest', ...['css', 'js', 'schriften', 'symbole'].flatMap(liste)].filter((f) => /\.(html|webmanifest|css|js|woff2|png)$/.test(f)).sort();
const summen = Object.fromEntries(dateien.map((f) => [f, 'sha256-' + createHash('sha256').update(fs.readFileSync(path.join(WURZEL, f))).digest('base64')]));
const fassung = createHash('sha256').update(JSON.stringify(summen)).digest('hex').slice(0, 12);
const ziel = path.join(WURZEL, 'sw.js'), alt = fs.readFileSync(ziel, 'utf8');
const neu = alt.replace(/^const FASSUNG = .*;$/m, `const FASSUNG = '${fassung}';`).replace(/^const DATEIEN = \{[\s\S]*?\};$/m, () => `const DATEIEN = ${JSON.stringify(summen, null, 1)};`);
if (process.argv.includes('--pruefen')) { if (neu !== alt) { console.error('sw.js ist veraltet: node werkzeug/fassung.js ausführen'); process.exit(1); } console.log('sw.js ist aktuell', fassung); } else { fs.writeFileSync(ziel, neu); console.log(`${dateien.length} Dateien, Fassung ${fassung}`); }
