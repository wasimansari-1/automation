// Nakli CRM ka login: PKCE, ek hi baar chalne wala state, aur token ka khud naya hona.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';

let challenge, good = 'A1', n = 1, refreshes = 0;
const server = http.createServer(async (req, res) => {
  let s = ''; for await (const c of req) s += c; const b = JSON.parse(s || '{}'), json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url === '/api/oauth/register') return json({ client_id: 'c1' }, 201);
  if (req.url === '/api/oauth/token') {
    if (b.grant_type === 'authorization_code' && (b.code !== 'code1' || createHash('sha256').update(b.code_verifier).digest('base64url') !== challenge)) return json({ error: 'invalid_grant' }, 400);
    if (b.grant_type === 'refresh_token') { refreshes++; if (b.refresh_token !== `R${n}`) return json({ error: 'invalid_grant' }, 400); n++; good = `A${n}`; }
    return json({ access_token: good, refresh_token: `R${n}`, expires_in: 2592000 });
  }
  if (req.headers.authorization !== `Bearer ${good}`) return json({}, 401);
  json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: '{"ok":true}' }] } });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => { server.close(); server.closeAllConnections(); });
const dir = mkdtempSync(`${tmpdir()}/office-`);
Object.assign(process.env, { DATA_DIR: dir, CRM_HOME: `http://127.0.0.1:${server.address().port}`, CRM_MCP_URL: '', CRM_MCP_KEY: '' });
const { finishLogin, loginUrl } = await import('../server/crmlogin.js');
const { crm } = await import('../server/crm.js');
const { saveKeys } = await import('../server/keys.js');

test('login se judta hai; galat, dobara ya mana kiya hua login nahi chalta', async () => {
  const u = new URL(await loginUrl('http://localhost:4100')); challenge = u.searchParams.get('code_challenge'); const state = u.searchParams.get('state');
  assert.equal(u.searchParams.get('redirect_uri'), 'http://localhost:4100/api/crm/callback'); assert.ok(!u.href.includes('verifier'));
  await assert.rejects(finishLogin({ code: 'code1', state: 'nakli' }), /purana/);
  await finishLogin({ code: 'code1', state }); assert.deepEqual(await crm('x'), { ok: true });
  await assert.rejects(finishLogin({ code: 'code1', state }), /purana/);
  assert.equal(statSync(`${dir}/keys.json`).mode & 0o777, 0o600);
  const no = new URL(await loginUrl('http://localhost:4100')).searchParams.get('state'); await assert.rejects(finishLogin({ error: 'access_denied', state: no }), /ijazat/);
});
test('token khud naya hota hai: 401 par aur khatam hone se pehle, saath mein aayi requests par ek hi baar', async () => {
  good = 'badal gaya'; assert.deepEqual(await Promise.all([crm('x'), crm('y'), crm('z')]), [{ ok: true }, { ok: true }, { ok: true }]); assert.equal(refreshes, 1);
  saveKeys({ CRM_EXPIRES: String(Date.now() + 86_400_000) }); await crm('x'); assert.equal(refreshes, 2); assert.equal(JSON.parse(readFileSync(`${dir}/keys.json`)).CRM_MCP_KEY, 'A3');
  saveKeys({ CRM_REFRESH: 'kharab' }); good = 'phir badla'; await assert.rejects(crm('x'), /dobara login/);
});
