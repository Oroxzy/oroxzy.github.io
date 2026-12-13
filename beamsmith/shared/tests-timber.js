// Tests für shared/timber-values.js (gleich in beiden Apps). Ohne Werte aus gekauften Tabellenwerken:
// charakteristische Werte EN 338:2016 / EN 14080:2013, γ_M nach SIA 265, Formel für k_c (SIA 265, 265.30/31).
// appTimber: optional die Bemessungswerte der App { id: { fmd, fc0d, ft0d?, fvd?, fc90d?, E? } } – sie müssen genau
// timberAppValues() sein (f_k / γ_M auf 0.1 N/mm², Festwerte SIA 265 für f_v,d und f_c,90,d, E_0,mean).
import { TIMBER_CHARACTERISTIC, TIMBER_FIXED, timberDesignValues, timberAppValues, timberKc, timberLambdaRel, timberBuckling } from './timber-values.js';

export function timberValueChecks(appTimber = null) {
  const checks = [];
  const add = (ok, text) => checks.push({ ok, text });
  const d = (id, opt) => timberDesignValues(id, opt);

  add(Math.abs(d('C24').fmd - 24 / 1.7) < 1e-12 && d('GL24h').fc0d === 16 && Math.abs(d('GL24h').ft0d - 12.8) < 1e-12 && Math.abs(d('D30').fmd - 30 / 1.7) < 1e-12,
    `f_d = f_k / γ_M: C24 f_m,d = ${d('C24').fmd.toFixed(2)}, GL24h f_c,0,d = ${d('GL24h').fc0d.toFixed(2)}, f_t,0,d = ${d('GL24h').ft0d.toFixed(2)}, D30 f_m,d = ${d('D30').fmd.toFixed(2)} N/mm²`);
  const ids = Object.keys(TIMBER_CHARACTERISTIC);
  add(ids.every((id) => {
    const k = TIMBER_CHARACTERISTIC[id];
    const v = d(id);
    const g = k.kind === 'glulam' ? 1.5 : 1.7;
    return v.gammaM === g && Math.abs(v.fc0d * g - k.fc0k) < 1e-12 && Math.abs(v.ft0d * g - k.ft0k) < 1e-12 && k.E005 < k.E0mean && k.rhok < k.rhomean;
  }), `${ids.length} Klassen: γ_M 1.7 (Vollholz, Laubholz) bzw. 1.5 (BSH), E_0,05 < E_0,mean, ρ_k < ρ_mean`);
  add(Math.abs(d('C24', { etaW: 0.8 }).fmd - 0.8 * d('C24').fmd) < 1e-12 && d('C24').fvd === 1.5 && d('C24').fc90d === 1.8 && d('GL24h').fvd === 1.8 && d('D30').fvd === 1.8 && Math.abs(d('C24', { etaW: 0.8 }).fvd - 1.2) < 1e-12
    && Math.abs(d('C24', { shear: 'EN', kcr: 1 }).fvd - 4 / 1.7) < 1e-12 && Math.abs(d('C24', { shear: 'EN' }).fvd - (0.67 * 4) / 1.7) < 1e-12 && Object.keys(TIMBER_FIXED).length === ids.length,
    `η_w wirkt linear; Schub und Querdruck als Festwerte SIA 265 wie Skript 2.4 (C24 f_v,d = 1.5, f_c,90,d = 1.8; GL24h f_v,d = 1.8; D30 f_v,d = 1.8 wie SIA 265:2021); wahlweise EN 1995-1-1: C24 f_v,d = k_cr · 4.0 / 1.7 = ${d('C24', { shear: 'EN' }).fvd.toFixed(2)} N/mm²`);

  // Bezugsschlankheit λ0 = π √(E_0,05 / f_c,0,k)
  const l0 = (id) => d(id).lambda0;
  add(Math.abs(l0('GL24h') - 20 * Math.PI) < 1e-9 && l0('C24') > 56 && l0('C24') < 60 && timberLambdaRel(57, 'C24', 'Apps').lambdaRel === 1 && Math.abs(timberLambdaRel(20 * Math.PI, 'GL24h', 'HBT').lambdaRel - 1) < 1e-12,
    `λ0: GL24h = 20 π = ${l0('GL24h').toFixed(2)} (E_0,05 / f_c,0,k = 400), C24 = ${l0('C24').toFixed(2)}; Näherungen 18 π / 20 π und 57 / 60 wählbar`);

  // k_c: Grenzwerte, Abnahme, Lösung der Gleichung λ² k_c² − 2 k k_c + 1 = 0, unter der Eulerkurve
  let ok = timberKc(0.3, 0.2).kc === 1 && timberKc(0.1, 0.1).kc === 1;
  let last = 1;
  for (let l = 0.32; l <= 3.0001; l += 0.02) {
    for (const beta of [0.2, 0.1]) {
      const { k, kc } = timberKc(l, beta);
      if (Math.abs(l * l * kc * kc - 2 * k * kc + 1) > 1e-12 || kc >= 1 / (l * l) || kc > 1) ok = false;
    }
    const kc = timberKc(l, 0.2).kc;
    if (kc >= last) ok = false;
    last = kc;
  }
  add(ok, 'k_c = 1 bis λ_rel = 0.3, danach fallend; erfüllt λ_rel² k_c² − 2 k k_c + 1 = 0 und k_c < 1/λ_rel² (λ_rel 0.3 … 3.0)');
  add(timberKc(1.5, 0.1).kc > timberKc(1.5, 0.2).kc, 'Brettschichtholz (β_c = 0.1) knickt günstiger als Vollholz (β_c = 0.2)');
  const col = timberBuckling('C24', { b: 120, h: 120, Lk: 4 });
  add(Math.abs(col.lambda - 4000 / (120 / Math.sqrt(12))) < 1e-9 && Math.abs(col.NRd - (col.kc * col.fc0d * 14400) / 1000) < 1e-9,
    `Stütze C24 120/120, l_K = 4 m: λ = ${col.lambda.toFixed(1)}, λ_rel = ${col.lambdaRel.toFixed(2)}, k_c = ${col.kc.toFixed(3)}, N_K,Rd = ${col.NRd.toFixed(1)} kN`);

  // λ0 der Apps nie grösser als der genaue Wert (sonst k_c und N_K,Rd auf der unsicheren Seite): C16 und GL20h
  const exact0 = (id) => Math.PI * Math.sqrt(TIMBER_CHARACTERISTIC[id].E005 / TIMBER_CHARACTERISTIC[id].fc0k);
  add(ids.every((id) => timberAppValues(id).lambda0 <= exact0(id) + 1e-12) && timberAppValues('C16').lambda0 === 55.9 && timberAppValues('GL20h').lambda0 === 58.7
    && timberAppValues('C24').lambda0 === 57 && timberAppValues('GL24h').lambda0 === 60 && timberAppValues('D30').lambda0 === 57 && timberLambdaRel(55.9, 'C16', 'Apps').lambdaRel === 1,
    `λ0 der Apps höchstens π √(E_0,05 / f_c,0,k): C16 ${exact0('C16').toFixed(2)} → 55.9, GL20h ${exact0('GL20h').toFixed(2)} → 58.7 statt 57 bzw. 60; C24, GL24h, D30 bleiben 57 bzw. 60`);

  // Werte der Apps: f_k / γ_M auf 0.1 N/mm² wie im Skript 2.4
  const av = timberAppValues('C24');
  add(av.fmd === 14.1 && av.fc0d === 12.4 && av.ft0d === 8.5 && av.E === 11000 && av.lambda0 === 57 && timberAppValues('GL24h').lambda0 === 60 && timberAppValues('GL32c').fc0d === 16.3,
    `Werte der Apps: C24 f_m,d = 24 / 1.7 → ${av.fmd}, f_c,0,d = 21 / 1.7 → ${av.fc0d}, f_t,0,d = 14.5 / 1.7 → ${av.ft0d} N/mm², λ0 = 57 (BSH 60)`);

  // Bemessungswerte der App: genau timberAppValues()
  if (appTimber) {
    const bad = [];
    let n = 0;
    for (const [id, t] of Object.entries(appTimber)) {
      const v = d(id);
      if (!v) continue;
      const own = timberAppValues(id);
      for (const key of ['fmd', 'fc0d', 'ft0d', 'fvd', 'fc90d', 'E']) {
        if (!(t[key] > 0)) continue;
        n++;
        if (t[key] !== own[key]) bad.push(`${id} ${key} ${t[key]} statt ${own[key]}`);
        if (key !== 'fvd' && key !== 'fc90d' && key !== 'E' && Math.abs(v[key] - t[key]) > 0.05 + 1e-9) bad.push(`${id} ${key} weicht von f_k / γ_M ab`);
      }
    }
    add(n > 0 && !bad.length, `Holzwerte der App aus shared/timber-values.js: ${n} Werte genau wie timberAppValues() (f_k / γ_M nach EN 338:2016 / EN 14080:2013, Festwerte SIA 265)${bad.length ? ` – abweichend: ${bad.join(', ')}` : ''}`);
  }
  return checks;
}
