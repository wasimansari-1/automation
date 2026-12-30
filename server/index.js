import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { config } from './config.js';
import { all, get, run } from './db.js';
import { emit, log, subscribe } from './bus.js';
import { actionList, arrive, command, decideAndSay } from './commands.js';
import { autoTypes, pending, recover, setAuto } from './actions.js';
import { TEAM, checkClaude, getReady, recoverTasks } from './agents.js';
import { KEYS, key, saveKeys } from './keys.js';
import { refresh, refreshOld, snapshot } from './facts.js';
import { finishLogin as claudeCode, startLogin } from './claudelogin.js';
import { cancelRoutine, listRoutines } from './routines.js';
import { SCHEDULE, start } from './scheduler.js';
import { audioType, warmVoice, casting, castVoices, elevenVoices, sarvam, setCast, speak } from './tts.js';
import { mcp, planOn, planPossible, setPlan } from './plan.js';
import { finishLogin, loginUrl } from './crmlogin.js';
import { qrBusy, qrShot, stopQr } from './metapay.js';
import { keepTab } from './chrome.js';
import { boardNow, boardPic, closeBoard } from './web.js';
import { goodLink, leaveMeet, meetNow, sayInMeet } from './meet.js';

if (config.production && config.password.length < 10) {
  console.error('OFFICE_PASSWORD kam se kam 10 akshar ka .env mein bharein. Iske bina office internet par nahi chalega.');
  process.exit(1);
}
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((req, res, next) => {
  res.set({
    'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'permissions-policy': 'microphone=(self), camera=(), geolocation=()',
    'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  });
  next();
});
app.use(express.json({ limit: '32kb' }));

const sha = (s) => createHash('sha256').update(s).digest();
const cookie = (req) => /(?:^|;\s*)office=([\w-]+)/.exec(req.headers.cookie ?? '')?.[1];
const signedIn = (req) => {
  if (!config.password) return !req.headers['x-forwarded-for'] && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '');
  const c = cookie(req);
  return Boolean(c && get('SELECT 1 FROM sessions WHERE hash = ? AND expires > ?', sha(c).toString('hex'), Date.now()));
};
const fails = new Map();
app.get('/api/session', (req, res) => res.json({ signedIn: signedIn(req), needsPassword: Boolean(config.password) }));
app.post('/api/login', (req, res) => {
  const now = Date.now(), f = fails.get(req.ip);
  if (f && f.until > now && f.n >= 5) return res.status(429).json({ error: '5 baar galat password. 15 minute baad koshish karein.' });
  if (!config.password || !timingSafeEqual(sha(String(req.body?.password ?? '')), sha(config.password))) {
    if (fails.size > 5000) fails.clear();
    fails.set(req.ip, { n: (f && f.until > now ? f.n : 0) + 1, until: now + 15 * 60_000 });
    return res.status(401).json({ error: 'Password galat hai' });
  }
  fails.delete(req.ip);
  const token = randomBytes(32).toString('base64url');
  run('DELETE FROM sessions WHERE expires < ?', now); run('INSERT INTO sessions VALUES (?,?)', sha(token).toString('hex'), now + 12 * 3600_000); // browser band ya 12 ghante: phir password
  res.cookie('office', token, { httpOnly: true, sameSite: 'strict', secure: req.secure }).json({ ok: true });
});
app.post('/mcp/:token', mcp);
app.get('/api/health', (req, res) => res.json({ ok: true }));

// CRM se lautne par office ki cookie nahi aati (SameSite=Strict), isliye yahan pehchan login ke gupt state se hoti hai.
app.get('/api/crm/callback', async (req, res) => {
  let bad = ''; try { await finishLogin(req.query); log('ceo', 'Setup: CRM login se juda'); refresh().then((s) => emit('snapshot', s), () => {}); } catch (e) { bad = e.message; }
  res.redirect(`/#crm=${encodeURIComponent(bad || 'ok')}`);
});
app.use('/api', (req, res, next) => {
  if (!signedIn(req)) return res.status(401).json({ error: 'Login karein' });
  if (req.method === 'POST' && !req.is('application/json')) return res.status(415).json({ error: 'JSON chahiye' });
  next();
});
app.post('/api/logout', (req, res) => { const c = cookie(req); if (c) run('DELETE FROM sessions WHERE hash = ?', sha(c).toString('hex')); res.clearCookie('office').json({ ok: true }); });

const BUILD = existsSync('dist/index.html') ? sha(readFileSync('dist/index.html')).toString('hex').slice(0, 12) : ''; // naya build = khule page khud taaza
const tasks = () => all('SELECT id, title, owner, due, status, result, at FROM tasks ORDER BY done, id DESC LIMIT 60');
const activity = () => all('SELECT at, who, text FROM activity ORDER BY id DESC LIMIT 60');
app.get('/api/state', (req, res) => res.json({
  snapshot: snapshot(), approvals: pending(), activity: activity(), auto: autoTypes(), actions: actionList(), ceo: config.ceoName, tasks: tasks(), meet: meetNow(), board: boardNow(), build: BUILD, keys: Object.fromEntries(['MEET_URL', 'RECALL_API_KEY'].map((k) => [k, Boolean(key(k))])), plan: { on: planOn(), can: planPossible() },
  routines: listRoutines(), schedule: SCHEDULE.map(({ at, who, title, meeting }) => ({ at, who, title, meeting: Boolean(meeting) })),
  team: Object.fromEntries(Object.entries(TEAM).map(([k, { name, role, f, hi }]) => [k, { name, role, f, hi }])),
}));
app.get('/api/events', (req, res) => {
  res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' });
  res.flushHeaders(); res.write('retry: 3000\n\n'); subscribe(res);
});
/** Jawab tukdon mein: har line ek JSON. { say } bante hi, aakhir mein { end }. */
async function streamed(res, work) {
  const quit = new AbortController(); res.on('close', () => quit.abort());
  res.set({ 'content-type': 'application/x-ndjson', 'cache-control': 'no-cache', 'x-accel-buffering': 'no' }); res.flushHeaders();
  const put = (o) => { if (!res.writableEnded && !res.destroyed) res.write(`${JSON.stringify(o)}\n`); };
  try { put({ end: await work((say) => put({ say }), quit.signal) }); } catch (e) { put({ end: { error: e.message } }); }
  res.end();
}
app.post('/api/command', async (req, res) => {
  const text = String(req.body?.text ?? '').trim().slice(0, 1000);
  if (!text) return res.status(400).json({ error: 'Kuch suna nahi' });
  const ok = (k) => typeof k === 'string' && Object.hasOwn(TEAM, k);
  await streamed(res, (onSay, signal) => command(text, { focus: Number(req.body.focus) || null, here: Array.isArray(req.body.here) ? req.body.here.filter(ok) : [], active: ok(req.body.active) ? req.body.active : null, signal }, onSay));
});
app.post('/api/approvals/:id', async (req, res) => res.json(await decideAndSay(Number(req.params.id), req.body?.yes === true)));
app.post('/api/auto', (req, res) => { setAuto(String(req.body?.type), req.body?.on === true); res.json({ auto: autoTypes() }); });
app.post('/api/routines/off', (req, res) => res.json(cancelRoutine(Number(req.body?.id))));
app.get('/api/tasks', (req, res) => res.json({ tasks: tasks() }));
app.post('/api/keys', async (req, res) => {
  const change = {};
  for (const [k, v] of Object.entries(req.body ?? {})) if (Object.hasOwn(KEYS, k) && typeof v === 'string' && v.trim()) {
    if (v.trim().length > 1000 || /\s/.test(v.trim())) throw new Error(`${KEYS[k]} sahi nahi lag rahi`);
    change[k] = v.trim();
  }
  if (!Object.keys(change).length) throw new Error('Pehle key paste karein');
  if (change.CRM_MCP_URL && !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(change.CRM_MCP_URL)) throw new Error('CRM ka address https:// se shuru hona chahiye');
  if (change.ANTHROPIC_API_KEY) await checkClaude(change.ANTHROPIC_API_KEY).catch((e) => { throw new Error(e.status === 401 ? 'Claude ne ye key nahi maani. Dobara copy karein.' : `Claude check nahi hua (${e.status ?? 'internet'})`); });
  if (change.SARVAM_API_KEY) await sarvam('जी सर।', config.sarvam.voices.prerna, change.SARVAM_API_KEY);
  if (change.MEET_URL && !goodLink(change.MEET_URL)) throw new Error('Meet ka link https://meet.google.com/abc-defg-hij jaisa hona chahiye');
  if (change.RECALL_REGION && !/^(us-east-1|us-west-2|eu-central-1|ap-northeast-1)$/.test(change.RECALL_REGION)) throw new Error('Region us-east-1, us-west-2, eu-central-1 ya ap-northeast-1 hona chahiye');
  if (change.ELEVENLABS_API_KEY) { const v = await elevenVoices(change.ELEVENLABS_API_KEY); if (!v.length) throw new Error('ElevenLabs account mein koi awaz nahi mili'); setCast(castVoices(v)); }
  if (change.CRM_MCP_KEY) change.CRM_REFRESH = '';
  saveKeys(change); if (change.ANTHROPIC_API_KEY) await setPlan(false); log('ceo', `Setup: ${Object.keys(change).filter((k) => KEYS[k]).map((k) => KEYS[k]).join(', ')} jodi`);
  const s = await refresh(); emit('snapshot', s); res.json(s);
});
app.post('/api/plan', async (req, res) => { await setPlan(req.body?.on === true); log('ceo', `Setup: Claude plan ${planOn() ? 'joda' : 'hataya'}`); const s = snapshot(); emit('snapshot', s); res.json(s); });
app.post('/api/claude/login', async (req, res) => res.json(await startLogin()));
app.post('/api/claude/code', async (req, res) => { await claudeCode(req.body?.code); log('ceo', 'Setup: Claude login hua'); const s = snapshot(); emit('snapshot', s); res.json(s); });
app.post('/api/crm/login', async (req, res) => res.json({ url: await loginUrl(`${req.protocol}://${req.get('host')}`) }));
app.post('/api/refresh', async (req, res) => { const s = await refresh('CEO ne kaha'); emit('snapshot', s); res.json(s); });

const isTeam = (k) => typeof k === 'string' && Object.hasOwn(TEAM, k);
app.post('/api/tts', async (req, res) => {
  const who = req.body?.who, text = String(req.body?.text ?? '').trim().slice(0, 600);
  if (!isTeam(who) || !text) return res.status(400).json({ error: 'Galat request' });
  const quit = new AbortController(); res.on('close', () => { if (!res.writableEnded) quit.abort(); });
  const b = await speak(who, text, quit.signal); res.type(audioType(b)).send(b);
});
app.post('/api/arrive', async (req, res) => { if (!isTeam(req.body?.who)) throw new Error('Galat request'); await streamed(res, (onSay, signal) => arrive(req.body.who, req.body.all === true, onSay, signal)); });
app.post('/api/ready', (req, res) => { getReady(isTeam(req.body?.who) ? req.body.who : 'prerna'); warmVoice(); refreshOld(); res.json({ ok: true }); });
app.get('/api/voices', async (req, res) => res.json({ voices: config.eleven.key ? await elevenVoices() : [], cast: casting() }));
app.post('/api/voices', (req, res) => { const { who, id } = req.body ?? {}; if (!isTeam(who) || !/^[\w-]{5,60}$/.test(id ?? '')) throw new Error('Galat awaz'); setCast({ [who]: id }); res.json({ cast: casting() }); });
app.get('/api/qr.png', (req, res) => { const b = qrShot(); if (!b) return res.status(404).json({ error: 'QR nahi hai' }); res.set('cache-control', 'no-store').type('image/png').send(b); });
app.post('/api/qr/close', (req, res) => { stopQr(); res.json({ ok: true }); });
app.get('/api/board/:key', (req, res) => { const p = boardPic(req.params.key); if (!p) return res.status(404).json({ error: 'Photo nahi hai' }); res.set('cache-control', 'private, max-age=3600').type(p.type).send(p.body); });
app.post('/api/board/close', (req, res) => { closeBoard(); res.json({ ok: true }); });
app.post('/api/meet/say', async (req, res) => { await sayInMeet(req.body?.who, String(req.body?.text ?? '').slice(0, 600)); res.json({ ok: true }); });
app.post('/api/meet/leave', async (req, res) => { await leaveMeet(); res.json({ ok: true }); });
app.use('/api', (req, res) => res.status(404).json({ error: 'Nahi mila' }));

app.use('/assets', express.static('dist/assets', { immutable: true, maxAge: '1y' }));
app.use('/people', express.static('dist/people', { maxAge: '7d' }));
app.use(express.static('dist'));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.end();
  res.status(err.status ?? 400).json({ error: err.message });
});

recover(); recoverTasks(); keepTab(qrBusy);
// Hamesha sirf is machine par sunta hai. Internet par Caddy (HTTPS) ke through aata hai.
const server = app.listen(config.port, '127.0.0.1', () => { console.log(`Office taiyaar: http://localhost:${config.port}`); start(); });
server.on('error', (e) => { console.error(e.message); process.exit(1); });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
