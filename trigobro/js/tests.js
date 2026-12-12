// Sammelt alle Testgruppen von TrigoBro Web (Browser: tests.html, Node: tools/run-web-tests.mjs).
// Jedes Modul tests-*.js exportiert testGroups(): [{ title, checks: [{ ok, text }] }] (auch async erlaubt).
// Jedes Modul der Liste muss laden: Fehlt es selbst oder eine Datei, die es (auch über Umwege) importiert – etwa ein
// Modul in shared/, das eine neue Fassung von StatiCulator Web zusätzlich braucht –, zählt das als Fehler. Früher
// wurden solche Module still als „Noch nicht vorhanden“ übersprungen; so blieb unbemerkt, dass die App nicht mehr lud.
const MODULES = [
  './tests-core.js',
  './tests-angle.js',
  './tests-i18n.js',
  './tests-figure.js',
  './tests-ui.js',
  './tests-shared.js',
  './tests-terms.js',
];

export async function allTestGroups() {
  const groups = [];
  for (const path of MODULES) {
    let mod;
    try {
      mod = await import(path);
    } catch (error) {
      groups.push({ title: path, checks: [{ ok: false, text: `Laden fehlgeschlagen: ${error && error.stack ? error.stack : error}` }] });
      continue;
    }
    try {
      for (const group of await mod.testGroups()) groups.push(group);
    } catch (error) {
      groups.push({ title: path, checks: [{ ok: false, text: `Absturz: ${error && error.stack ? error.stack : error}` }] });
    }
  }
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
