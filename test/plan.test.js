// Nakla Claude Code: plan wala raasta, tools ka rasta, aur keys ka bahar na jana.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(`${tmpdir()}/office-`), bin = `${dir}/claude`;
writeFileSync(bin, `#!${process.execPath}
const a = process.argv.slice(2);
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })); process.exit(); }
if (a.includes('stream-json')) { let n = 0; require('node:readline').createInterface({ input: process.stdin }).on('line', (l) => { if (JSON.parse(l).type === 'control_request') return console.log(JSON.stringify({ type: 'result', is_error: true, subtype: 'error_during_execution' })); n++; const q = JSON.parse(l).message.content, p = (o) => console.log(JSON.stringify(o));
  if (q.includes('LAMBI')) return p({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'आधी बात' } } });
  if (q.includes('LIMIT')) return p({ type: 'result', is_error: true, result: "You've hit your limit" });
  for (const t of ['पहला वाक्य। ', 'दूसरा']) p({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: t } } });
  p({ type: 'result', is_error: false, result: process.pid + '|' + n + '|' + q.includes('pehle ki baat') }); }); return; }
let s = ''; process.stdin.on('data', (d) => { s += d; }).on('end', async () => {
  if (s.includes('LIMIT')) return console.log(JSON.stringify({ is_error: true, result: "You've hit your limit" }));
  const url = JSON.parse(a[a.indexOf('--mcp-config') + 1]).mcpServers.office.url;
  const rpc = async (method, params) => (await (await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
  const list = await rpc('tools/list'), r = await rpc('tools/call', { name: 'jod', arguments: { a: 2 } });
  console.log(JSON.stringify({ is_error: false, result: [list.tools[0].name, r.content[0].text, s.includes('pehli baat'), a[a.indexOf('--tools') + 1] === '', process.env.ANTHROPIC_API_KEY ?? 'key nahi', url].join('|') }));
});`, { mode: 0o755 });
Object.assign(process.env, { DATA_DIR: dir, CLAUDE_BIN: bin, ANTHROPIC_API_KEY: 'gupt', PORT: '4197', OFFICE_PASSWORD: '' });
const { askAgent, askPlan, hasAgent, mcp, planOn, setPlan, sleep, talkPlan } = await import('../server/plan.js');
const express = (await import('express')).default, app = express(); app.use(express.json()); app.post('/mcp/:token', mcp);
const server = await new Promise((r) => { const s = app.listen(4197, '127.0.0.1', () => r(s)); });
after(() => { sleep(); server.close(); server.closeAllConnections(); });

test('Claude plan: tools chalte hain, pichhli baat yaad, key bahar nahi, pata baad mein band', async () => {
  assert.equal(planOn(), false); await setPlan(true); assert.equal(planOn(), true);
  const r = await askPlan('sys', [{ role: 'user', content: 'pehli baat' }, { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }, { role: 'user', content: 'ab?' }], [{ name: 'jod', description: 'd', input_schema: { type: 'object' }, run: async ({ a }) => String(a + 1) }]);
  const [name, out, past, noTools, key, url] = r.text.split('|'); assert.deepEqual([name, out, past, noTools, key], ['jod', '3', 'true', 'true', 'key nahi']);
  assert.equal(r.history.length, 4); assert.equal((await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"id":1}' })).status, 404);
  await assert.rejects(askPlan('sys', [{ role: 'user', content: 'LIMIT' }], []), /लिमिट/);
});
test('jaga hua Claude: ek hi process, shabd bante hi milte hain, sone ke baad pichhli baat likh kar di jati hai', async () => {
  const got = [], u = (c) => ({ role: 'user', content: c }), ask = (m) => talkPlan('prerna', 'sys', m, [], (t) => got.push(t));
  const a = await ask([u('pehle ki baat')]), b = await ask([...a.history, u('ab')]); const [p1, n1] = a.text.split('|'), [p2, n2, again] = b.text.split('|');
  assert.equal(p1, p2); assert.deepEqual([n1, n2, again], ['1', '2', 'false']); assert.equal(got.join(''), 'पहला वाक्य। दूसरापहला वाक्य। दूसरा');
  sleep('prerna'); const c = await ask([...b.history, u('phir')]); assert.notEqual(c.text.split('|')[0], p1); assert.equal(c.text.split('|')[2], 'true');
  await assert.rejects(ask([...c.history, u('LIMIT')]), /लिमिट/); assert.match((await ask([...c.history, u('theek')])).text, /true/);
});
test('awaz ke tukde: pehla jaldi, number nahi toote, kuch chhoota nahi', async () => {
  const { sentences } = await import('../server/commands.js'); const out = [], s = sentences((t) => out.push(t));
  for (const t of ['जी सर, आज अब तक चार कॉल ', 'आई हैं, और 1', ',500 रुपये आए। ', 'कल छह थीं', '।']) s.add(t); s.end();
  assert.deepEqual(out, ['जी सर, आज अब तक चार कॉल आई हैं,', 'और 1,500 रुपये आए।', 'कल छह थीं।']);
});
test('beech mein tokne par wahin rukta hai, Claude jaga rehta hai aur baat yaad rehti hai', async () => {
  const quit = new AbortController(), got = [], one = await talkPlan('varun', 'sys', [{ role: 'user', content: 'ek' }], [], () => {});
  const r = await talkPlan('varun', 'sys', [...one.history, { role: 'user', content: 'LAMBI' }], [], (t) => { got.push(t); quit.abort(); }, quit.signal);
  assert.match(r.text, /आधी बात.*toka/); const next = await talkPlan('varun', 'sys', [...r.history, { role: 'user', content: 'ab' }], [], () => {}); assert.equal(next.text.split('|')[0], one.text.split('|')[0]);
});
test('asli team: .claude/agents ka karmchari sirf apne padhne wale tools aur office ke tools se chalta hai', async () => {
  assert.equal(hasAgent('prerna'), false); assert.equal(hasAgent('wasim'), true);
  const out = await askAgent('wasim', 'ads dekho', [{ name: 'jod', description: 'd', input_schema: { type: 'object' }, run: async ({ a }) => String(a + 1) }]);
  assert.match(out, /^jod\|3\|/); assert.match(out, /key nahi/); await assert.rejects(askAgent('wasim', 'LIMIT', []), /लिमिट/);
  const { readFileSync } = await import('node:fs');
  for (const k of ['wasim', 'varun', 'pratham', 'saloni']) { const t = /^tools: (.+)$/m.exec(readFileSync(`.claude/agents/${k}.md`, 'utf8'))[1].split(', ');
    assert.ok(t.every((x) => x === 'mcp__office' || /__(ads_)?(get|list|search|query|count|aggregate|insights)_/.test(x)), k); }
});
