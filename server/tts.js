import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { pronounce } from './pronounce.js';
import { kvGet, kvSet } from './db.js';

const dir = process.env.VOICE_DIR || 'voices';
// Kokoro v1.0 (Apache-2.0) ki Hindi voices. 53 = scripts/get-voices.js ka banaya mishran, taaki teesra purush alag lage.
const VOICES = { prerna: [31, 1.03], wasim: [33, 1.04], varun: [34, 0.97], pratham: [53, 1.05], saloni: [32, 1.03] };
export const localReady = () => existsSync(join(dir, 'ready'));
const cacheDir = join(config.dataDir, 'voice-cache');
const IDLE = (Number(process.env.VOICE_IDLE_MIN) || 5) * 60_000, MAX_CACHE = (Number(process.env.VOICE_CACHE_MB) || 150) * 1e6;

let child = null, timer = null, seq = 0;
const waiting = new Map(), inflight = new Map();
function stop() { child?.kill(); child = null; }
function worker() {
  if (child) return child;
  const c = fork(fileURLToPath(new URL('./tts-worker.js', import.meta.url)), [dir], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'], execArgv: [] });
  c.on('message', ({ id, wav, error }) => { const w = waiting.get(id); if (!w) return; waiting.delete(id); error ? w.reject(new Error(error)) : w.resolve(Buffer.from(wav)); });
  const gone = () => { if (child === c) child = null; for (const [id, w] of waiting) if (w.c === c) { waiting.delete(id); w.reject(new Error('voice engine band hua')); } };
  c.on('exit', gone); c.on('error', gone);
  return (child = c);
}
function synth(text, sid, speed, signal) {
  clearTimeout(timer);
  return new Promise((resolve, reject) => { const id = ++seq, c = worker(); waiting.set(id, { resolve, reject, c }); c.ref(); c.channel?.ref(); c.send({ id, text, sid, speed }); signal?.addEventListener('abort', () => { if (waiting.has(id)) c.send({ drop: id }, () => {}); }, { once: true }); })
    .finally(() => { clearTimeout(timer); if (!waiting.size) { child?.unref(); child?.channel?.unref(); timer = setTimeout(stop, IDLE); timer.unref(); } });
}
function trim() {
  const files = readdirSync(cacheDir).map((n) => { const p = join(cacheDir, n), s = statSync(p); return { p, size: s.size, at: s.mtimeMs }; }).sort((a, b) => b.at - a.at);
  let sum = 0; for (const f of files) if ((sum += f.size) > MAX_CACHE) unlinkSync(f.p);
}
let trouble = null;
export const voiceError = () => trouble;
/** Sarvam AI: Hindi ke liye bani insaani awaz. */
export async function sarvam(text, speaker, key = config.sarvam.key) {
  const r = await fetch(config.sarvam.url, {
    method: 'POST', headers: { 'api-subscription-key': key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000),
    body: JSON.stringify({ text, language_code: 'hi-IN', speaker, model: config.sarvam.model, speech_sample_rate: 24000, output_audio_codec: 'mp3', temperature: 0.7 }),
  });
  if (!r.ok) throw new Error(r.status === 402 ? 'Sarvam ka credit khatam hai' : [401, 403].includes(r.status) ? 'Sarvam ki key galat hai' : `Sarvam error ${r.status}`);
  const b = Buffer.from((await r.json()).audios?.[0] ?? '', 'base64');
  if (b.length < 100) throw new Error('Sarvam se khaali awaz aayi');
  return b;
}
// ---------- ElevenLabs: har kirdaar ki apni insaani awaz ----------
const FEMALE = { prerna: true, saloni: true };
const el = async (path, o = {}, key = config.eleven.key) => {
  const r = await fetch(`${config.eleven.url}${path}`, { ...o, headers: { 'xi-api-key': key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (r.ok) return r;
  const d = await r.json().catch(() => ({})), why = String(d.detail?.status ?? d.detail?.code ?? d.detail ?? '');
  throw Object.assign(new Error(/quota|credit/i.test(why) ? 'ElevenLabs ke credit khatam hain' : r.status === 401 ? 'ElevenLabs ki key galat hai ya usme permission nahi' : `ElevenLabs error ${r.status} ${why.slice(0, 80)}`), { status: r.status });
};
/** Account ki saari awazein. Hindi / Indian sabse upar. */
export async function elevenVoices(key) {
  const { voices = [] } = await (await el('/v2/voices?page_size=100', {}, key)).json();
  const score = (v) => (v.labels?.language === 'hi' || v.verified_languages?.some((l) => l.language === 'hi') ? 2 : 0) + (/indian|hindi/i.test(`${v.labels?.accent} ${v.name} ${v.description}`) ? 3 : 0);
  return voices.map((v) => ({ id: v.voice_id, name: v.name, f: /^f/i.test(v.labels?.gender ?? ''), m: /^m/i.test(v.labels?.gender ?? ''), hindi: score(v) > 0, score: score(v) })).sort((a, b) => b.score - a.score);
}
/** Khud alag-alag awaz baant deta hai; Setup mein badli ja sakti hai. */
export function castVoices(list) {
  const used = new Set(), cast = {};
  for (const k of Object.keys(VOICES)) { const same = list.filter((v) => (FEMALE[k] ? v.f : v.m)), v = same.find((x) => !used.has(x.id)) ?? same[0] ?? list[0]; if (v) { cast[k] = v.id; used.add(v.id); } }
  return cast;
}
export const casting = () => ({ ...kvGet('eleven.cast')?.value, ...Object.fromEntries(Object.entries(config.eleven.voices).filter(([, v]) => v)) });
export const setCast = (c) => kvSet('eleven.cast', { ...kvGet('eleven.cast')?.value, ...c });
async function eleven(text, voice) {
  const go = (body) => el(`/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_128`, { method: 'POST', body: JSON.stringify({ text, ...body }) });
  const r = await go({ model_id: config.eleven.model, language_code: 'hi' }).catch((e) => { if (e.status === 401 || /credit/.test(e.message)) throw e; return go({ model_id: 'eleven_multilingual_v2' }); }); // plan mein naya model na ho to
  return Buffer.from(await r.arrayBuffer());
}
/** Ek vaakya ki awaz (cloud: mp3, local: wav). Ek baar bani awaz disk se turant milti hai. */
export async function speak(who, text, signal) {
  const say = pronounce(text);
  if (!/[\p{L}\p{N}]/u.test(say)) throw new Error('bolne layak text nahi');
  const ev = config.eleven.key && casting()[who], sv = config.sarvam.key && config.sarvam.voices[who];
  for (const [id, make] of [ev && [`e|${config.eleven.model}|${ev}|${say}`, () => eleven(say, ev)], sv && [`s2|${config.sarvam.model}|${sv}|${say}`, () => sarvam(say, sv)]].filter(Boolean)) {
    try { const b = await stored(id, make); trouble = null; return b; } catch (e) { trouble = e.message; console.error('[tts]', e.message); }
  }
  if (!localReady()) throw new Error(trouble ?? 'Awaz set nahi hai (npm run voices)');
  const [sid, speed] = VOICES[who];
  return stored(`v1|${sid}|${speed}|${say}`, () => synth(say, sid, speed, signal));
}
/** Local awaz ka engine pehle se chalu, taaki pehla vaakya der na kare. */
export const warmVoice = () => { if (!config.eleven.key && !config.sarvam.key && localReady() && !child) synth('जी', ...VOICES.prerna).catch(() => {}); };
export const audioType = (b) => (b.toString('latin1', 0, 4) === 'RIFF' ? 'audio/wav' : 'audio/mpeg');
async function stored(id, make) {
  const key = createHash('sha256').update(id).digest('hex').slice(0, 32), file = join(cacheDir, `${key}.wav`);
  if (existsSync(file)) { const now = new Date(); utimesSync(file, now, now); return readFileSync(file); }
  if (!inflight.has(key)) inflight.set(key, make().then((b) => {
    mkdirSync(cacheDir, { recursive: true }); writeFileSync(`${file}.tmp`, b); renameSync(`${file}.tmp`, file); if (Math.random() < 0.05) trim(); return b;
  }).finally(() => inflight.delete(key)));
  return inflight.get(key);
}
export const sentences = (t) => (t.match(/[^।!?]+[।!?]?/g) ?? [t]).map((s) => s.trim()).filter(Boolean);
let warming = false;
/** Report ki lines pehle se bana kar rakhta hai, taaki bulane par turant bole. */
export async function warm(items) {
  if (warming || !(localReady() || config.sarvam.key)) return;
  warming = true;
  try { for (const [who, text] of items) for (const s of sentences(text)) { if (waiting.size) await new Promise((r) => setTimeout(r, 1500)); await speak(who, s).catch(() => {}); } } finally { warming = false; }
}
process.on('exit', stop);
