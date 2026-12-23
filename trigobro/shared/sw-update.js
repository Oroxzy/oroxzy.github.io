// Offline-Speicher (Service Worker, sw.js der App) anmelden und neue Versionen melden, gleich in allen Apps.
//
// Die Seite kennt ihre Version aus der eigenen Adresse (?v=JJJJMMTThhmm, gesetzt von tools/stamp-web-version.mjs
// in der Import-Map). Sie fragt den Service Worker nach seiner Version: beim Start und wenn ein neuer die Seite
// übernimmt (controllerchange). Ist seine Version eine andere, wurde inzwischen eine neue veröffentlicht: Toast
// „Neue Version da“ mit Knopf „Neu laden“ (das System liegt ohnehin im Browser-Speicher). Die alte Seite läuft bis
// dahin mit ihren eigenen Dateien weiter, weil sw.js den Speicher der vorigen Version behält.
//
// Antwort von sw.js auf { type: 'version', version } ist { type: 'version', version: VERSION } (siehe sw.js).
// Aufruf einmal beim Start: initServiceWorker() – meldet sich nur auf der Website an (lokal stört der Speicher beim
// Entwickeln), Optionen: script ('sw.js'), hosts (['oroxzy.github.io']), version (aus der eigenen Adresse).

import { toast } from './flash.js';
import { t } from './i18n.js';

export const SW_HOSTS = ['oroxzy.github.io'];

// Version aus einer Adresse wie „…/shared/sw-update.js?v=202612051658“ (leer, wenn keine dabei ist)
export function versionFrom(url) {
  const match = /[?&]v=([0-9A-Za-z._-]+)/.exec(String(url || ''));
  return match ? match[1] : '';
}

// Neue Version? Nur wenn beide bekannt sind und der Service Worker neuer ist als die Seite (lokal ohne ?v= nie).
// Nach einem Update kommt die Seite übers Netz schon neu, der alte Worker antwortet noch mit seiner Version: das ist
// keine neue Version (Prüfrunde 12.12., L-A11). Stempel JJJJMMTThhmm, gleich lang: Textvergleich reicht.
export function isNewVersion(page, worker) {
  return !!page && !!worker && String(worker) > String(page);
}

export function initServiceWorker({ script = 'sw.js', hosts = SW_HOSTS, version = versionFrom(import.meta.url) } = {}) {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  if (hosts && !hosts.includes(location.hostname)) return false;
  const sw = navigator.serviceWorker;
  let shown = false;
  const ask = () => {
    if (sw.controller) sw.controller.postMessage({ type: 'version', version });
  };
  sw.addEventListener('message', (event) => {
    const data = event.data || {};
    if (data.type !== 'version' || shown || !isNewVersion(version, data.version)) return;
    shown = true;
    toast(t('Neue Version da'), {
      duration: 0,
      close: t('Schliessen'),
      action: { label: t('Neu laden'), run: () => location.reload() },
    });
  });
  sw.addEventListener('controllerchange', ask);
  sw.register(script).then((registration) => {
    // lange offene Tabs: beim Zurückkehren nachsehen, ob es eine neue Version gibt
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });
  }).catch(() => {});
  ask();
  return true;
}
