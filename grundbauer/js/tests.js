// Sammelt alle Testgruppen von Grundbauer Web (Browser: tests.html, Node: tools/run-web-tests.mjs).
// Jedes Modul tests-*.js exportiert testGroups(): [{ title, checks: [{ ok, text }] }] (auch async erlaubt).
// Ein Modul, das es noch nicht gibt, wird übersprungen und als Hinweis gemeldet.
// shared-lang.js zuerst: Die gemeinsamen Module (shared/) folgen dann setLanguage() der Tests wie auf der Seite. Ihr
// englisches Wörterbuch holt allTestGroups() vor dem ersten Test.
import { loadSharedEnglish } from './shared-lang.js';

const MODULES = [
  './tests-model.js', // Datenmodell, Eingabeprüfung, sanitizeModel, Meldungen zweisprachig
  './tests-earth.js', // Erddruck: Beiwerte (Coulomb), Teilschichten, Kohäsion, Wasser, Kräfteparallelogramm
  './tests-sheet.js', // Spundwand Kap. 8, hydraulischer Grundbruch, Profilwahl
  './tests-anchored.js', // Mehrfach verankerte Wand: Durchlaufträger, Lastfiguren, Bauzustände, Grenzen, Meldungen
  './tests-wall.js', // Stützmauer: Geometrie, Kippen, Gleiten, Sohldruck, Setzung
  './tests-slope.js', // Böschung: unendliche Böschung, Starrkörper, Bishop mit Suche (Referenzfälle, Brute-Force)
  './tests-footing.js', // Fundament: Beiwerte, Faktoren, Sohldruck, Tragfähigkeit, J_s, Setzung, Wasser, Modell
  './tests-figure.js', // Skizze (SVG)
  './tests-slope-figure.js', // Skizze der Böschung (SVG): Stile, Breiten, Ausschnitt, Rahmen, Schrift ohne Überdeckung
  './tests-footing-figure.js', // Skizze des Fundaments (SVG): Schnitt, Draufsicht, Stile, Breiten, Schrift ohne Überdeckung
  './tests-solution.js', // Lösungsweg Erddruck/Ruhedruck (Gliederung, Rundung, DE/EN)
  './tests-solution-sw.js', // Lösungsweg Spundwand und Stützmauer
  './tests-solution-slope.js', // Lösungsweg Böschung (Stufen, DE/EN, Lamellentabelle, Urteil, F = Σ resist/Σ drive)
  './tests-solution-footing.js', // Lösungsweg Fundament (Stufen, DE/EN, Faktoren, Glieder, Nachweis, Setzung)
  './tests-sketch.js', // Skizzen im Lösungsweg (Knopf „Skizze“, Randfälle, Stile, offen nach Neuaufbau)
  './tests-solution-ui.js', // Bedienung des Lösungswegs: offene Schritte, Urteile, Leiste, Rechnung ↔ Skizze, grosses Bild, Einheitenzeile
  './tests-wall-editor.js', // Editor der Stützmauer: Schalter, Raster, Rasten, Grenzen, Griffe, Kippachse, Verlauf
  './tests-ui.js', // Oberflächenlogik ohne DOM (Link, Datei, Eigene Lösung …)
  './tests-modules.js', // Laden: Der Start holt nur die Module der ersten Berechnung, der Rest kommt später
  './tests-suggest.js', // Lösungsvorschläge: Böschung flacher / Grundwasser tiefer, Fundament breiter, Abschnitte der Karten
  './tests-photo.js', // Foto-Import: Antwort des Foto-Workers ins Modell (photo-task.js), Hinweise DE/EN
  './tests-soil.js', // Bodenklassen: Plastizitätsdiagramm, Schätzwerte φ und γ, Modell, Foto, Skizze, Texte DE/EN
  './tests-terms.js', // Stufe „Erklärt“: Box „Begriffe“ je Schritt und Erklärung beim Überfahren (terms.js, shared/term-tips.js)
  './tests-drawings.js', // Skizzen: Linien erklärt, Zahlen frei und beim richtigen Teil (Prüfrunde 26-12)
  './tests-wording.js', // Wortlaut des Lösungswegs: ein Wort je Grösse, richtige Sätze, Herkunft fester Zahlen (Prüfrunde 26-12)
  './tests-verdicts.js', // Urteile: Kopfzeile, Karte, Meldung und Lösungsweg sagen dasselbe
  './tests-drawing.js', // Zeichnungsregeln für alle Bilder: Schrift ab 11 px, Linienstärken wie auf einem Bauplan
  './tests-figure-labels.js', // Beschriftung der grossen Skizzen in engen Fällen: nichts fehlt, nichts halb, nichts durchgestrichen
  './tests-sketch-fit.js', // Schrittskizzen am Handy und im Druck: Schrift, Breite, freie Namen, Knöpfe, Richtung der Kräfte
];

const missing = (error) => /Cannot find module|ERR_MODULE_NOT_FOUND|Failed to fetch dynamically imported module|error loading dynamically imported module/i.test(String(error && error.message));

export async function allTestGroups() {
  const groups = [];
  if (!await loadSharedEnglish()) groups.push({ title: 'Sprache', checks: [{ ok: false, text: 'Englisches Wörterbuch der gemeinsamen Module (shared/i18n-en.js) lädt nicht' }] });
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
