// CEO ka apna khula Chrome, "Claude in Chrome" extension ke zariye (Claude Code ka apna MCP server).
// Yahan se koi password, cookie ya login nahi padha jata. Office sirf apna naya tab chalata hai aur kaam ke baad band karta hai.
import { execFile, spawn } from 'node:child_process';
import { claudeBin, claudeEnv } from './plan.js';
import { config } from './config.js';

// Kaam wali window CEO ko dikhni nahi chahiye. Chrome full screen mein ho to har nayi window apni alag screen le leti hai aur chhupane par wahan kaala bachta hai.
// Isliye ek hi chhupi window banti hai (jab CEO computer chhu na rahe hon), bante hi unki screen wapas, aur phir har baar wahi window kaam aati hai.
const jxa = (js, ...a) => new Promise((ok) => { if (process.platform !== 'darwin') return ok(''); execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('Cocoa'); function run(a) { const C = Application('Google Chrome'); ${js} }`, ...a.map(String)], { timeout: 25_000 }, (e, out, err) => { if (e) console.error('[chrome] window nahi chhupi:', String(err).trim().slice(0, 200) || (e.killed ? 'macOS ki ijazat ka intezaar' : e.message.slice(-120))); ok(String(out ?? '').trim()); }); });
// Pehle jo app aur window saamne thi, wahi wapas saamne
const BACK = 'const ws = $.NSWorkspace.sharedWorkspace, app = ws.frontmostApplication, top = C.windows().find((w) => w.visible())?.id(); const back = () => { if (top) C.windows.byId(top).index = 1; if (ObjC.unwrap(app.bundleIdentifier) === "com.google.Chrome") C.activate(); else { C.activate(); delay(0.15); app.activateWithOptions(2); } };';
const hideNew = () => jxa(`if (!C.running()) return ''; ${BACK} const old = C.windows.id(); for (let i = 0; i < 400; i++) { for (const id of C.windows.id().filter((x) => !old.includes(x))) { const w = C.windows.byId(id); if (w.tabs.length === 1) { w.visible = false; back(); for (const t of [0.8, 1, 1.5]) { delay(t); if (w.visible()) w.visible = false; if (top) C.windows.byId(top).index = 1; } return id; } } delay(0.015); } return '';`);
const hideOld = (id) => jxa(`${BACK} const w = C.windows.byId(a[0]); for (let i = 0; i < 4 && w.visible(); i++) { w.visible = false; const o = C.windows().find((x) => x.visible()); if (o) o.index = 1; delay(0.5); } return "ok"`, id);
const showWin = (id) => jxa('const w = C.windows.byId(a[0]); w.visible = true; w.index = 1; C.activate(); return "ok"', id);
const winOf = (tabId) => jxa('for (const w of C.windows()) if (w.tabs.id().map(String).includes(a[0])) return w.id() + ":" + w.tabs.length; return ""', tabId);
/** CEO ne kitne second se mouse/keyboard nahi chhua, aur Chrome chal raha hai ya nahi. */
const idle = async () => { const [run, s] = (await jxa('ObjC.import("CoreGraphics"); return C.running() + ":" + Math.round($.CGEventSourceSecondsSinceLastEventType(1, 4294967295))')).split(':'); return run === 'true' ? Number(s) || 0 : -1; };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function openTab() {
  if (process.platform === 'linux') throw new Error('QR aapke Mac ke Chrome se banta hai, VPS par nahi ban sakta');
  const bin = claudeBin(); if (!bin) throw new Error('Is computer par Claude Code nahi mila');
  const p = spawn(bin, ['--claude-in-chrome-mcp'], { env: claudeEnv() }), waiting = new Map();
  let buf = '', id = 0, dead = false;
  const gone = () => { dead = true; for (const w of waiting.values()) w.no(new Error('Chrome se connection toot gaya')); waiting.clear(); };
  p.on('error', gone); p.on('close', gone); p.stdin.on('error', () => {}); p.stderr.resume(); p.stdout.setEncoding('utf8');
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { let j; try { j = JSON.parse(buf.slice(0, i)); } catch { j = {}; } buf = buf.slice(i + 1); const w = waiting.get(j.id); if (w) { waiting.delete(j.id); if (j.error) w.no(new Error(j.error.message)); else w.ok(j.result); } } });
  const rpc = (method, params, ms = 45_000) => new Promise((ok, no) => {
    if (dead) return no(new Error('Chrome se connection toot gaya'));
    const n = ++id, t = setTimeout(() => { waiting.delete(n); no(new Error('Chrome ne jawab nahi diya')); }, ms);
    waiting.set(n, { ok: (r) => { clearTimeout(t); ok(r); }, no: (e) => { clearTimeout(t); no(e); } });
    p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
  });
  const call = async (name, args = {}) => { const r = await rpc('tools/call', { name, arguments: args }), text = r.content?.find((c) => c.type === 'text')?.text ?? ''; if (r.isError) throw new Error(text.slice(0, 200) || 'Chrome ne mana kiya'); return { text, image: r.content?.find((c) => c.type === 'image')?.data }; };
  try {
    await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'chimney-office', version: '1' } });
    p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    let tabId, win = '';
    const ids = (t) => { try { return JSON.parse(t).availableTabs.map((x) => x.tabId); } catch { return []; } };
    for (let i = 0; i < 5 && !tabId; i++) {
      try {
        const mine = ids((await call('tabs_context_mcp')).text), [id, n] = mine.length ? (await winOf(mine[0])).split(':') : [];
        if (id && Number(n) === mine.length) { tabId = mine[0]; win = id; await hideOld(id); } // pehle se bani chhupi window
        else if (mine.length) tabId = Number(/Tab ID: (\d+)/.exec((await call('tabs_create_mcp')).text)?.[1]);
        else {
          const hiding = hideNew(); await wait(350); tabId = ids((await call('tabs_context_mcp', { createIfEmpty: true })).text)[0]; const hid = await hiding;
          const [w, k] = tabId ? (await winOf(tabId)).split(':') : [];
          if (hid && (w !== hid || k !== '1')) await showWin(hid); else win = hid; // galti se CEO ki apni nayi window chhup gayi ho to wapas
        }
      } catch { /* abhi juda nahi */ }
      if (!tabId) { if (i === 0) execFile('/usr/bin/open', ['-ga', 'Google Chrome'], () => {}); await wait(3000); } // Chrome band tha to khol lo
    }
    if (!tabId) throw new Error('Chrome mein Claude extension juda nahi mila. Chrome khula rakhiye aur extension on rakhiye');
    const act = (action, more = {}) => call('computer', { tabId, action, ...more });
    return {
      goto: async (url) => {
        await call('navigate', { tabId, url, force: true });
        // Is tab mein sirf office ka apna bhara hua hota hai. "Leave site?" ka sawal window ko CEO ke saamne le aata hai, isliye yahan band.
        await call('javascript_tool', { tabId, action: 'javascript_exec', text: "addEventListener('beforeunload', (e) => e.stopImmediatePropagation(), true); 1" }).catch(() => {});
      }, read: async () => (await call('read_page', { tabId, filter: 'interactive' })).text,
      text: async () => (await call('get_page_text', { tabId })).text.split('\n---\n').slice(1).join('\n').slice(0, 6000), // javascript ka jawab 1000 akshar par kat jata hai
      run: async (js) => JSON.parse((await call('javascript_tool', { tabId, action: 'javascript_exec', text: js })).text),
      click: (ref) => act('left_click', { ref }), fill: (ref, value) => call('form_input', { tabId, ref, value }),
      shot: async (region) => { const { image } = await act(region ? 'zoom' : 'screenshot', region ? { region } : {}); if (!image) throw new Error('Page ki photo nahi aayi'); return Buffer.from(image, 'base64'); },
      // Window band nahi karte: halka khaali page laga kar chhupi chhod dete hain, taaki agli baar screen par kuch na hile
      close: async () => { if (win) { await call('navigate', { tabId, url: `http://localhost:${config.port}/api/health`, force: true }).catch(() => {}); await hideOld(win); } else await call('tabs_close_mcp', { tabId }).catch(() => {}); p.kill(); },
      show: () => (win ? showWin(win) : null), hide: () => (win ? hideOld(win) : null),
      leave: () => p.kill(), // tab CEO ke liye khula chhod do
    };
  } catch (e) { p.kill(); throw e; }
}

let ready = false;
/** CEO door hon tab chhupi window pehle se bana lo. Har minute ek halki jaanch. */
export function keepTab(busy) {
  if (process.platform !== 'darwin') return;
  setInterval(async () => {
    if (ready || busy()) return; ready = true;
    try { if (await idle() >= 90) { const have = await jxa(`return C.windows().some((w) => !w.visible() && w.tabs.url().every((u) => u.includes("localhost:${config.port}/api/health"))) ? "1" : ""`); if (!have) await (await openTab()).close(); } }
    catch (e) { console.error('[chrome]', e.message); } finally { ready = false; }
  }, 60_000).unref();
}
