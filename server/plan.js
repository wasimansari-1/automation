// Claude plan (Pro/Max) se dimaag: isi computer par login kiya hua asli Claude Code chalta hai, alag API key ya paisa nahi.
// Sirf malik ke apne computer par, malik ke apne login se. VPS / internet par API key hi chalegi.
import { execFile, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { kvGet, kvSet } from './db.js';

function find() {
  if (process.env.CLAUDE_BIN) return process.env.CLAUDE_BIN;
  const h = homedir(), ext = join(h, '.vscode/extensions');
  const code = (existsSync(ext) ? readdirSync(ext) : []).filter((d) => d.startsWith('anthropic.claude-code-')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).reverse().map((d) => join(ext, d, 'resources/native-binary/claude'));
  return [join(h, '.local/bin/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude', ...code].find((p) => existsSync(p)) ?? null; // har baar dhoondo: VS Code update par jagah badalti hai
}
// Saaf mahaul: office ki keys Claude Code tak na jayein, warna plan ki jagah API ka paisa kat sakta hai
const env = () => ({ ...Object.fromEntries(['HOME', 'USER', 'LOGNAME', 'PATH', 'LANG', 'TMPDIR', 'CLAUDE_CONFIG_DIR'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])), CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1', MCP_TOOL_TIMEOUT: '200000' });
let room; const cwd = () => (room ??= mkdtempSync(join(tmpdir(), 'office-claude-')));

export const claudeBin = find, claudeEnv = env;
// Server (VPS) par: malik khud wahan Claude Code mein apne login se andar aaye ho tabhi (.env: CLAUDE_PLAN_ON_SERVER=1)
export const planPossible = () => (!config.production || process.env.CLAUDE_PLAN_ON_SERVER === '1') && Boolean(find());
export const planOn = () => kvGet('claude.plan')?.value === true && planPossible();
export async function setPlan(on) {
  if (on) {
    if (!planPossible()) throw new Error('Is computer par Claude Code nahi mila');
    const s = await new Promise((res) => execFile(find(), ['auth', 'status'], { env: env(), cwd: cwd(), timeout: 15_000 }, (e, out) => { try { res(JSON.parse(out)); } catch { res({}); } }));
    if (!s.loggedIn || s.authMethod !== 'claude.ai') throw new Error('Pehle Claude Code mein apne Claude plan se login karein');
  }
  kvSet('claude.plan', on); if (!on) sleep();
}

// ---------- Office ke tools Claude Code tak: sirf isi sawal ke liye bana gupt pata ----------
const doors = new Map();
export async function mcp(req, res) {
  const tools = doors.get(req.params.token), m = req.body ?? {};
  if (!tools) return res.status(404).end();
  if (m.id === undefined) return res.status(202).end();
  const reply = (result) => res.json({ jsonrpc: '2.0', id: m.id, result });
  if (m.method === 'initialize') return reply({ protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'office', version: '1' } });
  if (m.method === 'ping') return reply({});
  if (m.method === 'tools/list') return reply({ tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema })) });
  if (m.method === 'tools/call') {
    const t = tools.find((x) => x.name === m.params?.name), say = (text, isError = false) => reply({ content: [{ type: 'text', text }], isError });
    if (!t) return say('Aisa tool nahi hai', true);
    try { return say(String(await t.run(m.params.arguments ?? {}))); } catch (e) { return say(e.message, true); }
  }
  res.json({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'nahi hai' } });
}

const fail = (e) => {
  console.error('[plan]', e.message);
  return new Error(/limit/i.test(e.message) ? 'आपके क्लॉड प्लान की लिमिट अभी पूरी हो गई है, थोड़ी देर में खुद खुल जाएगी।' : /log ?in|auth|oauth/i.test(e.message) ? 'क्लॉड का लॉगिन खत्म हो गया है, क्लॉड कोड में दोबारा लॉगिन कीजिए।' : 'क्लॉड से जवाब नहीं आया, एक बार फिर बोलिए।');
};
const args = (system, token, model) => ['-p', '--model', model, '--effort', config.claude.effort, '--system-prompt', system, '--tools', '', '--allowedTools', 'mcp__office', '--strict-mcp-config',
  '--mcp-config', JSON.stringify({ mcpServers: { office: { type: 'http', url: `http://127.0.0.1:${config.port}/mcp/${token}` } } }), '--setting-sources', '', '--no-session-persistence', '--disable-slash-commands'];

// ---------- Jaga hua Claude: aamne-saamne ki baat ke liye. Har sawal par naya chalu karne ke 1.5 second bachte hain. ----------
const awake = new Map(); // who -> { p, token, turns, ask }
const MAX_AWAKE = Number(process.env.CLAUDE_MAX_AWAKE) || 3, SLEEP = 30 * 60_000;
export function sleep(who) { for (const [k, w] of awake) if (!who || k === who) { awake.delete(k); doors.delete(w.token); clearTimeout(w.nap); w.p.kill(); w.ask?.no(new Error('band hua')); } }
export function wake(who, system, tools) {
  let w = awake.get(who);
  if (w) { doors.set(w.token, tools); return w; }
  for (const [k, o] of awake) if (awake.size >= MAX_AWAKE && !o.ask) sleep(k);
  const token = randomBytes(32).toString('base64url'); doors.set(token, tools);
  const p = spawn(find(), [...args(system, token, config.claude.chatModel), '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json', '--include-partial-messages'], { env: env(), cwd: cwd() });
  w = { p, token, turns: 0, ask: null, nap: null }; awake.set(who, w);
  let buf = '', err = '';
  const gone = (e) => { if (awake.get(who) === w) { awake.delete(who); doors.delete(token); } clearTimeout(w.nap); w.ask?.no(e ?? new Error(`Claude Code band hua: ${err.slice(-200)}`)); };
  p.on('error', gone); p.on('close', () => gone()); p.stdin.on('error', () => {}); p.stderr.on('data', (d) => { err = (err + d).slice(-500); });
  p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      let j; try { j = JSON.parse(buf.slice(0, i)); } catch { j = {}; } buf = buf.slice(i + 1);
      if (j.type === 'stream_event' && !j.parent_tool_use_id) { if (j.event?.delta?.type === 'text_delta') w.ask?.onText(j.event.delta.text); else if (j.event?.type === 'content_block_stop') w.ask?.onText('\n'); }
      if (j.type === 'result') { if (j.is_error || typeof j.result !== 'string') w.ask?.no(new Error(String(j.result ?? j.subtype))); else w.ask?.ok(j.result.trim()); }
    }
  });
  const nap = () => { clearTimeout(w.nap); w.nap = setTimeout(() => { if (!w.ask) sleep(who); }, SLEEP); w.nap.unref(); }; w.rest = nap; nap();
  return w;
}
/** messages: poori baatcheet. Jaga hua Claude pichhli baat khud yaad rakhta hai, naya ho to likh kar di jati hai. */
export async function talkPlan(who, system, messages, tools, onText, signal) {
  if (messages.length === 1 && awake.get(who)?.turns) sleep(who); // naya din / nayi baatcheet
  const w = wake(who, system, tools), prompt = w.turns ? plain(messages.at(-1).content) : withPast(messages);
  let t, cut = false, part = '';
  // CEO ne beech mein toka: wahin ruk jao. Baatcheet yaad rehti hai, bas ye jawab adhoora chhoot jata hai.
  const stop = () => { if (cut || !w.ask) return; cut = true; w.p.stdin.write(`${JSON.stringify({ type: 'control_request', request_id: randomBytes(6).toString('hex'), request: { subtype: 'interrupt' } })}\n`); clearTimeout(t); t = setTimeout(() => w.ask?.no(new Error('ruka nahi')), 3000); };
  try {
    const text = await new Promise((ok, no) => { w.ask = { ok, no: (e) => (cut && awake.get(who) === w && e.message !== 'ruka nahi' ? ok(`${part.trim()} (CEO ne beech mein toka)`) : no(e)), onText: (x) => { part += x; if (!cut) onText(x); } }; t = setTimeout(() => no(new Error('bahut der lagi')), 150_000); w.p.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`); if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true }); });
    w.turns++; w.ask = null; w.rest(); return { text, history: [...messages, { role: 'assistant', content: text }] };
  } catch (e) { w.ask = null; if (awake.get(who) === w) sleep(who); throw fail(e); } finally { clearTimeout(t); signal?.removeEventListener('abort', stop); }
}

// ---------- Asli team: .claude/agents/ ke log, Claude ke apne CRM aur Meta connection ke saath. Office unhe sirf order deta hai. ----------
const ROOT = resolve(import.meta.dirname, '..');
const card = (who) => join(process.env.AGENTS_DIR || join(ROOT, '.claude/agents'), `${who}.md`);
export const hasAgent = (who) => planOn() && existsSync(card(who));
export async function askAgent(who, prompt, tools) {
  const token = randomBytes(32).toString('base64url'); doors.set(token, tools);
  const own = /^tools: *(.+)$/m.exec(readFileSync(card(who), 'utf8'))?.[1].split(',').map((x) => x.trim()).filter((x) => x.startsWith('mcp__')) ?? [];
  try {
    const out = await new Promise((ok, no) => {
      const p = spawn(find(), ['-p', '--agent', who, '--setting-sources', 'project', '--no-session-persistence', '--disable-slash-commands', '--allowedTools', [...own, 'mcp__office'].join(','),
        '--mcp-config', JSON.stringify({ mcpServers: { office: { type: 'http', url: `http://127.0.0.1:${config.port}/mcp/${token}` } } }), '--output-format', 'json'],
      { env: { ...env(), MCP_CONNECTION_NONBLOCKING: '0' }, cwd: ROOT, timeout: 600_000 });
      let o = '', err = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('error', no); p.on('close', () => { try { ok(JSON.parse(o)); } catch { no(new Error(`Claude Code: ${(err || 'jawab nahi aaya').slice(0, 200)}`)); } });
      p.stdin.on('error', () => {}); p.stdin.end(prompt);
    });
    if (out.is_error || typeof out.result !== 'string') throw new Error(String(out.result ?? out.subtype ?? 'jawab nahi aaya').slice(0, 300));
    return out.result.trim();
  } catch (e) { throw fail(e); } finally { doors.delete(token); }
}

/** Net par khoj: Claude ke apne WebSearch / WebFetch se. Office ka koi tool ya data iske paas nahi hota. */
export async function askWeb(prompt, { ms = 60_000 } = {}) {
  const system = 'Tum ek research sahayak ho. Net se dekh kar sach batao, andaza nahi. Sirf maanga hua jawab likho, koi bhoomika nahi.';
  if (!planOn()) return apiWeb(system, prompt, ms);
  try {
    const out = await new Promise((ok, no) => {
      const p = spawn(find(), ['-p', '--model', config.claude.chatModel, '--effort', 'low', '--system-prompt', system, '--tools', 'WebSearch,WebFetch', '--allowedTools', 'WebSearch,WebFetch', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--disable-slash-commands', '--output-format', 'json'], { env: env(), cwd: cwd(), timeout: ms });
      let o = '', err = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('error', no); p.on('close', () => { try { ok(JSON.parse(o)); } catch { no(new Error(`Net ki khoj: ${(err || 'bahut der lagi').slice(0, 200)}`)); } });
      p.stdin.on('error', () => {}); p.stdin.end(prompt);
    });
    if (out.is_error || typeof out.result !== 'string') throw new Error(String(out.result ?? out.subtype ?? 'jawab nahi aaya').slice(0, 300));
    return out.result.trim();
  } catch (e) { throw fail(e); }
}
async function apiWeb(system, prompt, ms) {
  const c = new Anthropic({ timeout: ms, ...(config.claude.key ? { apiKey: config.claude.key } : {}) }), messages = [{ role: 'user', content: prompt }];
  for (let i = 0; i < 5; i++) {
    const r = await c.messages.create({ model: config.claude.chatModel, max_tokens: 8000, system, messages, output_config: { effort: 'low' }, tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 6 }, { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 6 }] });
    if (r.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: r.content }); continue; }
    if (r.stop_reason !== 'end_turn') throw new Error(`Net ka jawab adhoora (${r.stop_reason})`);
    return r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
  }
  throw new Error('Net par bahut der lagi');
}

const plain = (c) => (typeof c === 'string' ? c : c.filter((b) => b.type === 'text').map((b) => b.text).join(' '));
function withPast(messages) {
  const past = messages.slice(0, -1).map((m) => [m.role, plain(m.content)]).filter(([, t]) => t).map(([r, t]) => `${r === 'user' ? 'UNHONE' : 'TUMNE'}: ${t}`).join('\n');
  return `${past ? `<pichhli_baatcheet>\n${past}\n</pichhli_baatcheet>\n\n` : ''}${plain(messages.at(-1).content)}`;
}
export async function askPlan(system, messages, tools, model = config.claude.model) {
  const token = randomBytes(32).toString('base64url'); doors.set(token, tools);
  const prompt = withPast(messages);
  try {
    const out = await new Promise((res, rej) => {
      const p = spawn(find(), [...args(system, token, model), '--output-format', 'json'], { env: env(), cwd: cwd(), timeout: 240_000 });
      let o = '', err = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { err += d; });
      p.on('error', rej); p.on('close', () => { try { res(JSON.parse(o)); } catch { rej(new Error(`Claude Code: ${(err || 'jawab nahi aaya').slice(0, 200)}`)); } });
      p.stdin.on('error', () => {}); p.stdin.end(prompt);
    });
    if (out.is_error || typeof out.result !== 'string') throw new Error(String(out.result ?? out.subtype ?? 'jawab nahi aaya').slice(0, 300));
    return { text: out.result.trim(), history: [...messages, { role: 'assistant', content: out.result.trim() }] };
  } catch (e) { throw fail(e);
  } finally { doors.delete(token); }
}
