// Website se Claude login: asli Claude Code ka apna "auth login" chalta hai. Office sirf uska link dikhata hai aur CEO ka diya code usi ko deta hai.
// Login ki chaabi Claude Code khud apne ghar mein rakhta hai; office use na padhta hai na bhejta hai.
import { spawn } from 'node:child_process';
import { claudeBin, claudeEnv, planPossible, setPlan } from './plan.js';

let now = null; // { p, url, done }
const stop = () => { if (now) { clearTimeout(now.t); now.p.kill(); now = null; } };
export async function startLogin() {
  if (!planPossible()) throw new Error('Is server par Claude Code nahi mila');
  stop();
  const p = spawn(claudeBin(), ['auth', 'login', '--claudeai'], { env: { ...claudeEnv(), BROWSER: 'true' } }), me = { p, out: '' }; now = me;
  me.t = setTimeout(() => { if (now === me) stop(); }, 10 * 60_000); me.t.unref();
  me.done = new Promise((ok) => { p.on('close', (c) => ok(c)); p.on('error', () => ok(-1)); });
  p.stdin.on('error', () => {});
  const url = await new Promise((ok) => {
    const t = setTimeout(() => ok(null), 20_000), see = (d) => { me.out = (me.out + d).slice(-4000); const m = /https:\/\/(?:claude\.(?:ai|com)|platform\.claude\.com|console\.anthropic\.com)\/\S+(?=\s)/.exec(me.out); if (m) { clearTimeout(t); ok(m[0]); } };
    p.stdout.on('data', see); p.stderr.on('data', see); me.done.then(() => { clearTimeout(t); ok(null); });
  });
  if (!url) { if (now === me) stop(); throw new Error('Claude ka login link nahi bana. Ek baar phir dabayein.'); }
  return { url };
}
export async function finishLogin(code) {
  code = String(code ?? '').trim(); const me = now;
  if (!me) throw new Error('Login ka samay nikal gaya. "Claude mein login karein" phir dabayein.');
  if (!/^[\w#~.+/=-]{8,1000}$/.test(code)) throw new Error('Code poora copy nahi hua. Claude ke page se dobara copy karein.');
  me.p.stdin.write(`${code}\n`);
  const c = await Promise.race([me.done, new Promise((f) => { setTimeout(() => f('der'), 30_000).unref(); })]);
  if (now === me) stop();
  if (c !== 0) throw new Error('Claude ne code nahi maana. Login phir se shuru karein aur naya code dalein.');
  await setPlan(true);
}
