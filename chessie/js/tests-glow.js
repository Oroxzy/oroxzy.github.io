// Tests zu glow.js; läuft in tests-core.js mit
import { glow, glowUsed, glowing, onGlow } from './glow.js';

export async function glowTests(check) {
  // ein Knopf, soweit glow.js ihn braucht
  const button = () => { const on = new Set(), node = { on, delay: '', classList: { add: (name) => on.add(name), remove: (name) => on.delete(name) }, style: { setProperty: (name, value) => { node.delay = value; } }, contains: (target) => target === node }; return node; };
  const heard = [], lit = (...nodes) => nodes.map((node) => node.on.has('glow'));
  onGlow((spot) => heard.push(spot));
  const coach = button(), again = button(), invite = button(), next = button();
  glow('invite', invite, { key: 'raum' });
  check('Leuchten: eine Stelle allein leuchtet sofort', [glowing(), ...lit(invite)], ['invite', true]);
  let done;
  glow('coach', coach, { key: '1|0', after: new Promise((resolve) => { done = resolve; }) });
  check('Leuchten: Solange die Stimme redet, bleibt der Knopf der Tafel dunkel', [glowing(), ...lit(coach, invite)], ['invite', false, true]);
  done();
  await null;
  check('Leuchten: höchstens eine Stelle, die Tafel geht vor', [glowing(), ...lit(coach, invite)], ['coach', true, false]);
  glow('coach', again, { key: '1|0' });
  check('Leuchten: neu gezeichnet leuchtet der neue Knopf im selben Takt weiter', [...lit(coach, again), coach.delay, /^-?\d+ms$/.test(again.delay)], [false, true, '0ms', true]);
  glowUsed(invite);
  check('Leuchten: ein Klick daneben ändert nichts', lit(again), [true]);
  glowUsed(again);
  check('Leuchten: benutzt ist es aus, und die nächste Stelle kommt wieder dran', [glowing(), ...lit(again, invite)], ['invite', false, true]);
  glow('coach', button(), { key: '1|0' });
  check('Leuchten: benutzt bleibt es auch nach dem Neuzeichnen dunkel', glowing(), 'invite');
  glow('coach', coach, { key: '2|0' });
  glow('coach', null);
  glow('invite', null);
  check('Leuchten: ist der Zustand vorbei, leuchtet nichts mehr', [glowing(), ...lit(coach, again, invite)], ['', false, false, false]);
  glow('lesson', next, { key: '7' });
  glow('lesson', next, { key: '7' });
  check('Leuchten: Der Klang hängt an onGlow und kommt je Leuchten genau einmal', heard, ['invite', 'coach', 'coach', 'lesson']);
  glow('lesson', null);
}
