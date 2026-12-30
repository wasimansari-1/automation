// Google Meet: har employee alag participant bankar aata hai (Recall.ai) aur apni awaz mein bolta hai.
// Sunna CEO ke khule office page ke mic se hota hai, isliye public server ya alag transcription nahi chahiye.
import { readFileSync } from 'node:fs';
import { key } from './keys.js';
import { kvGet, kvSet } from './db.js';
import { emit, log } from './bus.js';
import { TEAM } from './agents.js';
import { speak } from './tts.js';

const base = () => process.env.RECALL_URL || `https://${key('RECALL_REGION') || 'us-east-1'}.recall.ai/api/v1`;
const SILENCE = Buffer.concat(Array.from({ length: 12 }, () => { const f = Buffer.alloc(104); f.writeUInt32BE(0xfffb10c4); return f; })).toString('base64'); // Recall ko shuru mein koi mp3 chahiye hoti hai
let on = kvGet('meet')?.value ?? null; // { url, bots: { prerna: id } }
const set = (v) => { on = v; kvSet('meet', v); emit('meet', meetNow()); };
export const meetNow = () => (on ? { who: Object.keys(on.bots) } : null);
async function call(path, body) {
  const r = await fetch(`${base()}/${path}`, { method: 'POST', headers: { authorization: key('RECALL_API_KEY'), 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error([401, 403].includes(r.status) ? 'Recall ki key galat hai' : r.status === 402 ? 'Recall ka balance khatam hai' : r.status === 507 ? 'Recall par abhi jagah nahi hai, thodi der baad' : `Recall error ${r.status}`);
  return r.json().catch(() => ({}));
}
const picture = (k) => { for (const d of ['dist', 'web/public']) { try { return readFileSync(`${d}/people/${k}.jpg`).toString('base64'); } catch { /* agla */ } } return null; };

export const goodLink = (u) => /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}(\?.*)?$/.test(u);
export async function joinMeet(who, url = key('MEET_URL')) {
  if (!key('RECALL_API_KEY')) throw new Error('Setup mein Google Meet jodein (Recall key)');
  if (!(key('ELEVENLABS_API_KEY') || key('SARVAM_API_KEY'))) throw new Error('Meet mein bolne ke liye pehle ElevenLabs ya Sarvam ki awaz jodein');
  if (!goodLink(url)) throw new Error('Setup mein Google Meet ka link daalein');
  if (on && on.url !== url) await leaveMeet();
  const bots = { ...on?.bots }, fresh = who.filter((k) => !bots[k]);
  const r = await Promise.allSettled(fresh.map(async (k) => {
    const pic = picture(k);
    const b = await call('bot/', {
      meeting_url: url, bot_name: `${TEAM[k].name} (AI ${TEAM[k].role})`,
      automatic_audio_output: { in_call_recording: { data: { kind: 'mp3', b64_data: SILENCE } } },
      ...(pic ? { automatic_video_output: { in_call_recording: { kind: 'jpeg', b64_data: pic } } } : {}),
      // Kharcha roko: koi bhool jaye to bhi 1 ghante mein sab nikal jate hain
      automatic_leave: { waiting_room_timeout: 300, noone_joined_timeout: 300, in_call_recording_timeout: 3600, silence_detection: { timeout: 900, activate_after: 300 }, bot_detection: { using_participant_names: { matches: ['(AI'], timeout: 60, activate_after: 120 } } },
    });
    bots[k] = b.id;
  }));
  if (Object.keys(bots).length) set({ url, bots });
  const bad = r.find((x) => x.status === 'rejected');
  if (bad && r.every((x) => x.status === 'rejected')) throw bad.reason;
  log('prerna', `Google Meet: ${Object.keys(bots).map((k) => TEAM[k].name).join(', ')} bheje${bad ? ` (kuch nahi ja paye: ${bad.reason.message})` : ''}`);
  return Object.keys(bots);
}
export async function leaveMeet(who) {
  if (!on) return;
  const go = Object.keys(on.bots).filter((k) => !who?.length || who.includes(k)), bots = { ...on.bots };
  await Promise.allSettled(go.map((k) => call(`bot/${bots[k]}/leave_call/`))); // pehle hi nikal chuka ho to bhi theek
  for (const k of go) delete bots[k];
  log('prerna', 'Google Meet se nikle'); set(Object.keys(bots).length ? { url: on.url, bots } : null);
}
export async function sayInMeet(who, text) {
  const id = on?.bots[who]; if (!id) throw new Error('Ye Meet mein nahi hai');
  const b = await speak(who, text); if (b.toString('latin1', 0, 4) === 'RIFF') throw new Error('Meet ke liye ElevenLabs ya Sarvam ki awaz chahiye');
  await call(`bot/${id}/output_audio/`, { kind: 'mp3', b64_data: b.toString('base64') });
}
