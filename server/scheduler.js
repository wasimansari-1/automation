import { get, kvGet, kvSet, prune } from './db.js';
import { refresh, snapshot } from './facts.js';
import { emit, log } from './bus.js';
import { istDay, istHM } from './time.js';
import { TEAM, aiReady, queueDuty, routineWork, standup, workQueue } from './agents.js';
import { dueRoutines, runRoutine } from './routines.js';
import { common, quick } from './lines.js';
import { warm } from './tts.js';
import { config } from './config.js';

/** Roz ki zimmedari. Har kaam Claude khud taaza data dekh kar, soch kar karta hai. Bahar kuch badalna ho to CEO ki manzoori lagti hai. */
export const SCHEDULE = [
  { at: '09:00', who: 'pratham', title: 'Aaj ki calls aur route', brief: 'Saari khuli calls aur route dekho. Kaunsi call aaj zaroor honi chahiye, kis technician par bojh zyada ya kam hai, kaunsi call bina technician ya adhoore pate ki hai. Zaroorat ho to call dusre ko dene ya route bhejne ki manzoori maango.' },
  { at: '10:00', who: 'prerna', title: 'Subah ki team meeting', meeting: true },
  { at: '12:00', who: 'prerna', title: 'Atke kaam ka peecha', brief: 'Kaam ki list aur aaj ke aankde dekho. Kya atka hai aur kyun, kya chhoot raha hai? Jise aage badhana ho uske liye sahi employee ke naam add_task karo, zyada se zyada 3.' },
  { at: '14:00', who: 'wasim', title: 'Ads ka faisla', brief: 'Aaj, kal aur pichhle 7 din ke ads ka kharcha aur per enquiry lagat milao. Kaunsa ad paisa kha raha hai aur kaunsa achha chal raha hai? Data kaafi ho tabhi budget, band ya chalu karne ki manzoori maango. Agla ad kya ho, uski ek copy likho.' },
  { at: '16:00', who: 'pratham', title: 'Technician follow-up', brief: 'Aaj ki calls mein kaunsi abhi tak khuli hain aur kis technician ke paas? Purani latki calls mein se sabse zaroori chuno. Zaroorat ho to us technician ko bhejne ke liye saaf, izzat wala message banakar manzoori maango.' },
  { at: '18:00', who: 'varun', title: 'Din ka hisaab', brief: 'Aaj ka collection, technician ke hisaab se, aur band calls jinka payment darj nahi hai. Pichhle dinon se farak ho to wajah dhoondo. Kis technician se kya poochna hai uski list banao. Lakshya se kitna peeche hain, sach likho.' },
  { at: '19:00', who: 'prerna', title: 'Shaam ki team meeting', meeting: true },
  { at: '21:00', who: 'saloni', title: 'Purane customer aur data', brief: 'Jin customers ki dobara service ka samay ho gaya hai unme se kal phone karne layak sabse achhe 10 chuno, wajah ke saath. Data ki naye wali gadbad (galat phone, duplicate) alag se likho.' },
];
const mins = (hm) => +hm.slice(0, 2) * 60 + +hm.slice(3);

export async function tick(now = new Date()) {
  const day = istDay(now), t = mins(istHM(now));
  for (const j of SCHEDULE) {
    const late = t - mins(j.at), key = `job.${j.at}`;
    if (late < 0 || late > (j.meeting ? 60 : 240) || kvGet(key)?.value === day) continue; // computer der se khula ho to bhi kaam ho, par bahut purana nahi
    kvSet(key, day);
    await refresh();
    if (j.meeting) standup(j.title).catch((e) => log('prerna', `${j.title} poori nahi hui: ${e.message}`));
    else if (aiReady()) queueDuty(j.who, j.title, j.brief);
    else log(j.who, `${j.title}: nahi hua, Claude juda nahi hai`);
    emit('snapshot', snapshot());
  }
  if (aiReady()) for (const r of dueRoutines(now)) runRoutine(r, routineWork).catch((e) => console.error('[roz]', e.message));
}
/** Turant hunkaar ki awaz pehle se bani rahe (ek hi baar banti hai). */
const prepareVoices = () => { if (aiReady()) warm(quick(Object.keys(TEAM))); else if (!config.eleven.key && !config.sarvam.key) warm(common(Object.keys(TEAM))); };
export function start() {
  let busy = false;
  const safe = (fn) => async () => { if (busy) return; busy = true; try { await fn(); } catch (e) { console.error('[schedule]', e.message); } finally { busy = false; } };
  setInterval(safe(tick), 30_000);
  setInterval(() => workQueue().catch((e) => console.error('[kaam]', e.message)), 45_000);
  setInterval(safe(async () => { await refresh(); emit('snapshot', snapshot()); prepareVoices(); }), 5 * 60_000);
  setInterval(prune, 6 * 3600_000);
  safe(async () => { await refresh(); emit('snapshot', snapshot()); prepareVoices(); await tick(); })();
}
