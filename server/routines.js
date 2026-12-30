// "Roz itne baje ye karna": CEO ne ek baar bola, ab har baar apne aap hota hai. Nateeja office ke TV par aata hai.
import { all, get, run } from './db.js';
import { emit, log } from './bus.js';
import { istDay, istHM } from './time.js';
import { findImages, research, showBoard } from './web.js';

const DAYS = ['ravi', 'som', 'mangal', 'budh', 'guru', 'shukr', 'shani'];
const weekday = (d) => DAYS[new Date(`${d}T12:00:00Z`).getUTCDay()], mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);
const row = (r) => ({ id: r.id, kaam: r.title, baje: r.at, din: r.day || (r.days ? r.days.split(',') : 'roz'), kaun: r.owner, tareeka: r.kind, brief: r.brief });
export const routines = (owner = null) => all('SELECT * FROM routines WHERE active = 1 AND (? IS NULL OR owner = ?) ORDER BY at, id', owner, owner);
export const listRoutines = (owner) => routines(owner).map(row);
export function setRoutine(owner, { title, time, din = [], tareekh = '', kaam, tareeka = 'kaam' }) {
  time = String(time).padStart(5, '0');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Samay HH:MM (24 ghante) mein do, jaise 09:00 ya 21:30');
  if (!String(title ?? '').trim() || !String(kaam ?? '').trim()) throw new Error('Kaam poora likho');
  if (din.some((d) => !DAYS.includes(d))) throw new Error(`din inme se: ${DAYS.join(', ')}`);
  const today = istDay(), passed = mins(istHM()) >= mins(time);
  if (tareekh && (!/^\d{4}-\d{2}-\d{2}$/.test(tareekh) || tareekh < today || (tareekh === today && passed))) throw new Error('Ye samay nikal chuka hai. Aage ki tareekh do.');
  if (routines().length >= 40) throw new Error('40 se zyada roz ke kaam nahi. Pehle koi purana hatao.');
  const days = [...new Set(din)].join(','), same = get('SELECT id FROM routines WHERE active = 1 AND owner = ? AND title = ? AND at = ? AND days = ? AND day = ?', owner, title, time, days, tareekh);
  if (same) { run('UPDATE routines SET brief = ?, kind = ? WHERE id = ?', kaam, tareeka, same.id); return { ok: true, id: same.id, pehle_se_tha: true }; }
  const id = Number(run('INSERT INTO routines (title, at, days, day, owner, brief, kind, last) VALUES (?,?,?,?,?,?,?,?)', String(title).slice(0, 120), time, days, tareekh, owner, String(kaam).slice(0, 2000), tareeka, passed ? today : '').lastInsertRowid);
  log(owner, `Pakka kaam likha: ${title}, ${time}`); emit('routines', listRoutines());
  return { ok: true, id, pehli_baar: tareekh || (passed ? 'agle din se' : 'aaj se (agar aaj ka din chuna ho)'), nateeja: 'samay par apne aap TV par aa jayega' };
}
export function cancelRoutine(id, owner = null) {
  const ok = Boolean(run('UPDATE routines SET active = 0 WHERE id = ? AND active = 1 AND (? IS NULL OR owner = ?)', id, owner, owner).changes);
  if (ok) emit('routines', listRoutines()); return { ok };
}
/** Abhi kiska samay hua. Computer band tha to 4 ghante tak ka chhoota kaam kar leta hai. Ek din mein ek hi baar. */
export function dueRoutines(now = new Date()) {
  const today = istDay(now), t = mins(istHM(now)), out = [];
  for (const r of routines()) {
    const late = t - mins(r.at);
    if (r.last === today || late < 0 || late > 240 || (r.day ? r.day !== today : r.days && !r.days.split(',').includes(weekday(today)))) continue;
    if (run('UPDATE routines SET last = ?, active = ? WHERE id = ? AND last != ?', today, r.day ? 0 : 1, r.id, today).changes) out.push(r);
  }
  return out;
}
let line = Promise.resolve(); // ek ke baad ek, taaki chhote computer par bojh na pade
/** work(owner, brief, sink): karmchari se kaam karwana (agents.js deta hai). */
export const runRoutine = (r, work, wait = 10 * 60_000) => (line = line.catch(() => {}).then(() => doRoutine(r, work, wait)));
async function doRoutine(r, work, wait) {
  const id = Number(run("INSERT INTO tasks (title, owner, at, status, brief, giver, told) VALUES (?,?,?,'doing',?,?,1)", r.title, r.owner, new Date().toISOString(), r.brief, r.owner).lastInsertRowid);
  log(r.owner, `Apne samay par shuru: ${r.title}`); emit('tasks', {});
  let status = 'done', result = '', sink = [];
  for (let i = 0; i < 2; i++) {
    sink = []; status = 'done';
    try {
      if (r.kind === 'photo') { const x = await findImages({ query: r.brief, title: r.title, asli: true }); if (!x.mila) throw new Error('Photo nahi mili'); result = `${x.mila} photo TV par dikhayi.`; }
      else if (r.kind === 'net') result = await research(r.title, r.brief, '');
      else { result = await work(r.owner, r.brief, sink); showBoard({ title: r.title, text: result.slice(0, 8000) }); }
      break;
    } catch (e) { status = 'failed'; result = `Nahi ho paya: ${e.message}`; if (sink.length) break; if (!i) await new Promise((f) => setTimeout(f, wait)); }
  }
  const ask = sink.find((a) => a.status === 'pending'); if (status === 'done' && ask) status = 'waiting'; else if (sink.some((a) => a.status === 'failed')) status = 'failed';
  run('UPDATE tasks SET status = ?, done = ?, result = ?, approval = ?, told = 0 WHERE id = ?', status, status === 'done' ? 1 : 0, result, ask?.id ?? null, id);
  log(r.owner, `${status === 'done' ? 'Ho gaya' : status === 'waiting' ? 'Manzoori chahiye' : 'Nahi hua'}: ${r.title}`); emit('tasks', {});
  emit('news', { who: r.owner, title: r.title, status, screen: status === 'done' });
}
