// Meta par kaam Claude ke apne Meta connection se (office ka token na chale tab bhi). Claude sirf darwaza hai: kya bhejna hai ye code tay karta hai (meta-guard.js).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from './config.js';
import { claudeBin, claudeEnv, planOn } from './plan.js';

const M = 'mcp__claude_ai_Meta_Ads_Manager__', q = (s) => `'${s.replaceAll("'", "'\\''")}'`;
export const claudeMeta = () => planOn();
/** calls: [{ tool, input }]. Jawab usi kram mein. Koi ek bhi na ho to error. */
export async function metaCalls(calls, ms = 150_000) {
  if (!planOn()) throw new Error('Meta ke liye Claude plan juda hona chahiye');
  const dir = mkdtempSync(join(tmpdir(), 'office-meta-')), talk = randomBytes(10).toString('hex');
  const list = calls.map((c) => ({ tool: M + c.tool, input: { ...c.input, client_conversation_id: talk } }));
  writeFileSync(join(dir, 'calls.json'), JSON.stringify(list), { mode: 0o600 });
  // --allowedTools jaan-boojhkar nahi diya: hook na chale to Claude Code khud mana kar deta hai
  const hook = `${q(process.execPath)} ${q(join(import.meta.dirname, 'meta-guard.js'))} ${q(dir)}`;
  const names = [...new Set(list.map((c) => c.tool))], p = spawn(claudeBin(), ['-p', '--model', config.claude.chatModel, '--effort', 'low', '--system-prompt', 'Tum sirf bataye hue tool chalate ho. Input office khud bharta hai. Kabhi dobara koshish nahi.', '--tools', 'ToolSearch',
    '--setting-sources', '', '--settings', JSON.stringify({ hooks: { PreToolUse: [{ matcher: 'mcp__.*', hooks: [{ type: 'command', command: hook, timeout: 20 }] }] } }), '--no-session-persistence', '--disable-slash-commands', '--verbose', '--output-format', 'stream-json'],
  { env: { ...claudeEnv(), MCP_CONNECTION_NONBLOCKING: '0' }, cwd: dir, timeout: ms });
  try {
    return await new Promise((ok, no) => {
      let buf = '', err = ''; const got = new Map();
      const check = () => {
        const out = list.map((_, i) => { try { return got.get(readFileSync(join(dir, `${i}.id`), 'utf8')); } catch { return undefined; } });
        const bad = out.find((x) => x?.bad); if (bad) return no(new Error(`Meta: ${reason(bad.text)}`));
        if (out.every(Boolean)) ok(out.map((x) => parse(x.text)));
      };
      p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => {
        buf += d; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          let j; try { j = JSON.parse(buf.slice(0, i)); } catch { j = {}; } buf = buf.slice(i + 1);
          if (j.type === 'user') for (const c of Array.isArray(j.message?.content) ? j.message.content : []) if (c.type === 'tool_result') { got.set(c.tool_use_id, { bad: c.is_error, text: typeof c.content === 'string' ? c.content : (c.content ?? []).map((x) => x.text ?? '').join('') }); check(); }
          if (j.type === 'result' && j.is_error) err = String(j.result ?? j.subtype);
        }
      });
      p.stderr.on('data', (d) => { err = (err + d).slice(-300); }); p.on('error', no); p.stdin.on('error', () => {});
      p.on('close', () => no(new Error(/limit/i.test(err) ? 'क्लॉड प्लान की लिमिट अभी पूरी है' : `Meta se pakka jawab nahi aaya ${err.slice(0, 150)}`)));
      p.stdin.end(`Ye tool chalao, har line ek baar, ek saath, kisi bhi input ke saath (office sahi input bhar dega):\n${list.map((c) => c.tool).join('\n')}\nPehle ToolSearch se select:${names.join(',')} lo. Phir sirf ok likho.`);
    });
  } finally { p.kill(); rmSync(dir, { recursive: true, force: true }); }
}
const parse = (t) => { try { const o = JSON.parse(t); for (const k of ['ad_entities', 'ad_drafts', 'result']) if (typeof o[k] === 'string') { try { o[k] = JSON.parse(o[k]); } catch { /* saada shabd */ } } if (o.error || o.error_category || o.success === false) throw Object.assign(new Error(`Meta: ${reason(t)}`), { meta: true }); return o; } catch (e) { if (e.meta) throw e; return { text: t }; } };
const reason = (t) => { const o = (() => { try { return JSON.parse(t); } catch { return null; } })(); return String(o?.error_user_msg ?? o?.error?.message ?? o?.error_message ?? o?.message ?? (typeof o?.error === 'string' ? o.error : null) ?? t).slice(0, 300); };
/** Jawab mein kahin bhi ho, pehli ID nikalo. */
export function idOf(o, ...keys) {
  for (const k of keys) { const m = new RegExp(`"${k}"\\s*:\\s*"?(\\d{6,})`).exec(JSON.stringify(o).replaceAll('\\"', '"')); if (m) return m[1]; }
  return null;
}
export const problems = (o) => { const m = /"active_errors"\s*:\s*(\[[^\]]{3,}\])/.exec(JSON.stringify(o).replaceAll('\\"', '"')); return m ? m[1].slice(0, 300) : ''; };
