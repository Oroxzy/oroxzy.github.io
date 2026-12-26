// Sammelt alle Testgruppen von Eisenlister Web (Browser: tests.html, Node: tools/run-web-tests.mjs).
// Jedes Modul tests-*.js exportiert testGroups(): [{ title, checks: [{ ok, text }] }] (auch async erlaubt).
// Ein Modul, das es noch nicht gibt, wird übersprungen und als Hinweis gemeldet.
const MODULES = [
  './tests-core.js', // Rechenkern: Metergewicht, Längen, Prüfungen nach SSHV-Richtlinie 2025
  './tests-summary.js', // Zusammenzug je Ø, Zubehör
  './tests-model.js', // Datenmodell, Bereinigen, Dateiformat
  './tests-shapes.js', // Formpalette
  './tests-figure.js', // SSHV-Figur und Bearbeitungsgrad
  './tests-matten.js', // Bewehrungsmatten
  './tests-schnitt.js', // Schneideskizze der Matten-Zuschnitte
  './tests-biegen.js', // gebogene Matten
  './tests-gehalt.js', // Bewehrungsgehalt kg/m³
  './tests-pruefrunde.js', // Fälle aus der Prüfrunde vom 05.12.2026
  './tests-share.js', // Teilen per Link
  './tests-sketch.js', // Skizzen (SVG)
  './tests-files.js', // .eisenliste, .eisenprofil
  './tests-zip.js', // ZIP lesen/schreiben
  './tests-xlsx.js', // Excel aus Vorlage
  './tests-bvbs.js', // ABS-Datei (BVBS BF2D) und CSV
  './tests-print.js', // Drucklayout (Seitenumbruch)
  './tests-kopf.js', // Kopf im Druck (Profil): Kopf A/B/C, Fusszeile mit Kontakt, Seitenaufteilung
  './tests-snap.js', // Einrasten beim Ziehen
  './tests-revision.js', // Revisionen: Stand einfrieren, Änderungen markieren
  './tests-inputs.js', // Eingabehilfen und Beispielliste
  './tests-ui.js', // Oberflächenlogik ohne DOM
  './tests-library.js', // Bibliothek im Browser: Index, Übernahme alter Daten, Zähler rev
  './tests-merge.js', // Zusammenführen zweier Stände (Team-Ordner)
  './tests-folder.js', // Team-Ordner: Einlesen, Zwischenspeicher, Hinweisdatei
  './tests-overview.js', // Startseite: Zeilen, Suche, Filter, Abschnitte
  './tests-backup.js', // Sicherung als ZIP, Import mehrerer Dateien
  './tests-status.js', // Status je Liste und Liefertermin
  './tests-sw.js', // Offline-Speicher: Seitenabruf mit Zeitlimit, Serverfehler, späte Seite
  './tests-texte.js', // Textprüfung vom 23.12.2026: Meldungen, Beschriftungen, Ausgaben
  './tests-optik.js', // Darstellungs- und Änderungsprüfung vom 23.12.2026: Skizzen, Kopfleiste, Zellen, Druckspalten
  './tests-gesamtpruefung.js', // Gesamtprüfung vom 26.12.2026: bestätigte Funde
];

const missing = (error) => /Cannot find module|ERR_MODULE_NOT_FOUND|Failed to fetch dynamically imported module|error loading dynamically imported module/i.test(String(error && error.message));

export async function allTestGroups() {
  const groups = [];
  const skipped = [];
  for (const path of MODULES) {
    let mod;
    try {
      mod = await import(path);
    } catch (error) {
      if (missing(error) && String(error.message).includes(path.slice(2))) {
        skipped.push(path);
        continue;
      }
      groups.push({ title: path, checks: [{ ok: false, text: `Laden fehlgeschlagen: ${error && error.stack ? error.stack : error}` }] });
      continue;
    }
    try {
      for (const group of await mod.testGroups()) groups.push(group);
    } catch (error) {
      groups.push({ title: path, checks: [{ ok: false, text: `Absturz: ${error && error.stack ? error.stack : error}` }] });
    }
  }
  if (skipped.length) groups.push({ title: 'Noch nicht vorhanden', checks: [{ ok: true, text: skipped.join(', ') }] });
  return groups;
}

export async function renderTests(out) {
  const groups = await allTestGroups();
  let passed = 0;
  let failed = 0;
  const esc = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const parts = [];
  for (const group of groups) {
    const items = group.checks.map((check) => {
      if (check.ok) passed++; else failed++;
      return `<li class="${check.ok ? 'ok' : 'bad'}">${check.ok ? '✓' : '✗'} ${esc(check.text)}</li>`;
    });
    parts.push(`<h2>${esc(group.title)}</h2><ul>${items.join('')}</ul>`);
  }
  out.innerHTML = `<p id="summary" class="${failed ? 'bad' : 'ok'}">${failed ? 'FEHLER' : 'OK'}: ${passed} bestanden, ${failed} fehlgeschlagen</p>${parts.join('')}`;
}
