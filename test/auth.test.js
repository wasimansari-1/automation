import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
const boot = (env, port) => new Promise((res) => {
  const p = spawn(process.execPath, ['server/index.js'], { env: { PATH: process.env.PATH, DATA_DIR: mkdtempSync(`${tmpdir()}/office-`), PORT: port, ...env } });
  p.stdout.on('data', () => res(p)); p.on('exit', (code) => res({ code }));
});
const J = { 'content-type': 'application/json' };
test('production bina password ke nahi chalta', async () => { assert.equal((await boot({ NODE_ENV: 'production' }, 4191)).code, 1); });
test('login ke bina kuch nahi khulta; galat password par taala', async (t) => {
  const p = await boot({ NODE_ENV: 'production', OFFICE_PASSWORD: 'sahi-password-1' }, 4192), u = 'http://127.0.0.1:4192/api/'; t.after(() => p.kill());
  const login = (password) => fetch(`${u}login`, { method: 'POST', headers: J, body: JSON.stringify({ password }) });
  for (const x of ['state', 'events']) assert.equal((await fetch(u + x)).status, 401);
  assert.equal((await fetch(`${u}command`, { method: 'POST', headers: J, body: '{"text":"x"}' })).status, 401);
  const ok = await login('sahi-password-1'), cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Strict/);
  const c = { cookie: cookie.split(';')[0] };
  assert.equal((await fetch(`${u}state`, { headers: c })).status, 200);
  assert.equal((await fetch(`${u}command`, { method: 'POST', headers: { ...c, 'content-type': 'text/plain' }, body: 'x' })).status, 415);
  for (let i = 0; i < 5; i++) assert.equal((await login('galat')).status, 401);
  assert.equal((await login('sahi-password-1')).status, 429);
});
test('bina password wala local office proxy ke through nahi khulta', async (t) => {
  const p = await boot({}, 4193); t.after(() => p.kill());
  assert.equal((await fetch('http://127.0.0.1:4193/api/state')).status, 200);
  assert.equal((await fetch('http://127.0.0.1:4193/api/state', { headers: { 'x-forwarded-for': '1.2.3.4' } })).status, 401);
});
