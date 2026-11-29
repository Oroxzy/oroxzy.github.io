// Sammelt alle Testgruppen von TrigoBro Web (Browser: tests.html, Node: tools/run-web-tests.mjs).
// Jedes Modul tests-*.js exportiert testGroups(): [{ title, checks: [{ ok, text }] }] (auch async erlaubt).
// Ein Modul, das es noch nicht gibt, wird übersprungen und als Hinweis gemeldet.
const MODULES = [
  './tests-core.js',
  './tests-angle.js',
  './tests-i18n.js',
  './tests-figure.js',
  './tests-ui.js',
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
      if (missing(error)) {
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
