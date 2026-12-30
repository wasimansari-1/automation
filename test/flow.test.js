// Nakli CRM, nakli Meta aur nakla Claude: poora raasta test hota hai, asli system ko chhue bina.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';

const seen = { crm: [], meta: [], claude: [], tts: [], el: [], recall: [] };
let elNew = true, recallBad = false;
let ttsOk = true;
let script = [], budget = 30600, callTech = 'Anil', pushed = 1;
const body = async (req) => { let s = ''; for await (const c of req) s += c; return s; };
const server = http.createServer(async (req, res) => {
  const b = await body(req), json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.url.startsWith('/crm')) {
    const { name, arguments: a } = JSON.parse(b).params; seen.crm.push([name, a, req.headers.authorization]);
    const out = { get_call: () => ({ _id: a.callId, clientName: 'Test', address: 'Rohini', type: 'Service', price: 999, status: 'Pending', techName: callTech }), list_technicians: () => ({ technicians: [{ id: 't1', username: 'Anil' }, { id: 't2', username: 'Mukesh' }] }),
      reassign_call_technician: () => ({ ok: true }), send_push_notification: () => ({ ok: true, sent: pushed }), aggregate_collection: () => ({ items: a.pipeline.some((x) => x.$facet) ? [{}] : [] }) }[name]();
    return json({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: JSON.stringify(out) }], isError: false } });
  }
  if (req.url.includes('/models/')) return (req.headers.authorization === 'Bearer good' || req.headers['x-api-key'] === 'good') ? json({ id: 'm' }) : json({ type: 'error', error: { type: 'authentication_error', message: 'x' } }, 401);
  if (req.url === '/tts') { seen.tts.push([JSON.parse(b), req.headers['api-subscription-key']]); return ttsOk ? json({ audios: [Buffer.alloc(200, 1).toString('base64')] }) : json({}, 402); }
  if (req.url.startsWith('/el/v2/voices')) return req.headers['xi-api-key'] === 'ek' ? json({ voices: [{ voice_id: 'aaaaaa', name: 'Adam', labels: { gender: 'male', language: 'en' } }, { voice_id: 'bbbbbb', name: 'Raju', labels: { gender: 'male', accent: 'indian', language: 'hi' } }, { voice_id: 'cccccc', name: 'Anika', labels: { gender: 'female', language: 'hi' } }, { voice_id: 'dddddd', name: 'Sarah', labels: { gender: 'female', language: 'en' } }, { voice_id: 'eeeeee', name: 'Bill', labels: { gender: 'male', language: 'en' } }] }) : json({ detail: { status: 'invalid_api_key' } }, 401);
  if (req.url.startsWith('/el/v1/text-to-speech/')) { const q = JSON.parse(b); seen.el.push([req.url, q]); if (q.model_id === 'eleven_v4_turbo' && !elNew) return json({ detail: { status: 'model_not_allowed' } }, 403); res.writeHead(200, { 'content-type': 'audio/mpeg' }); return res.end(Buffer.alloc(300, 2)); }
  if (req.url.startsWith('/recall/')) { seen.recall.push([req.url, b ? JSON.parse(b) : null, req.headers.authorization]); if (recallBad) return json({}, 402); return json({ id: `bot${seen.recall.length}` }); }
  seen.claude.push(JSON.parse(b));
  json({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 }, ...script.shift() });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
Object.assign(process.env, { DATA_DIR: mkdtempSync(`${tmpdir()}/office-`), CRM_MCP_URL: `${base}/crm`, CRM_MCP_KEY: 'k', META_ACCESS_TOKEN: 'secret', META_AD_ACCOUNT_ID: '1', MAX_DAILY_AD_BUDGET: '1000', ANTHROPIC_API_KEY: 'x', ANTHROPIC_BASE_URL: base, CLAUDE_MODEL: '', SARVAM_URL: `${base}/tts`, ELEVENLABS_URL: `${base}/el`, RECALL_URL: `${base}/recall`, VOICE_DIR: '/nahi' });
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = new URL(url instanceof Request ? url.url : url);
  if (u.hostname !== 'graph.facebook.com') return realFetch(url, o);
  seen.meta.push([o.method, u.pathname, String(o.body ?? ''), u.search]);
  assert.equal(o.headers.authorization, 'Bearer secret'); assert.ok(!u.search.includes('secret'));
  if (o.method === 'POST') { budget = Number(new URLSearchParams(o.body).get('daily_budget')); return Response.json({ success: true }); }
  if (u.pathname.endsWith('/campaigns')) return Response.json({ data: [{ id: '9', name: 'Ad', status: 'ACTIVE', daily_budget: String(budget) }] });
  return Response.json({ data: [] });
};
const { arrive, command, decideAndSay, parse, whoLeaves } = await import('../server/commands.js');
const { standup } = await import('../server/agents.js');
const { subscribe } = await import('../server/bus.js');
const { all } = await import('../server/db.js');
const { speak, elevenVoices, castVoices, setCast } = await import('../server/tts.js');
const { joinMeet, meetNow, sayInMeet, goodLink } = await import('../server/meet.js');
const { checkClaude } = await import('../server/agents.js');
const { saveKeys } = await import('../server/keys.js');
const events = []; subscribe({ on() {}, write(m) { const x = /^event: (\w+)\ndata: (.*)\n/.exec(m); if (x) events.push([x[1], JSON.parse(x[2])]); } });
const until = async (f) => { for (let i = 0; i < 200; i++) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 10)); } throw new Error('intezaar khatam'); };
const text = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }] }), use = (name, input) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu${Math.random()}`, name, input }] });
const { decide, pending, propose, setAuto } = await import('../server/actions.js');
const metaWrites = () => seen.meta.filter(([m]) => m === 'POST');
const crmWrites = () => seen.crm.filter(([n]) => /assign|update|send|delete/.test(n));

test('AI budget sirf propose karta hai; "haan" par ek hi baar chalta hai', async () => {
  script = [
    { stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'tool_use', id: 'tu1', name: 'propose_set_budget', input: { id: '9', amount: 700 } }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'बजट 700 करना है, मंज़ूरी दीजिए।' }] },
  ];
  const r = await command('वसीम चालू ऐड का बजट 700 कर दो');
  assert.equal(r.lines[0].who, 'wasim'); assert.equal(r.approval.type, 'set_budget'); assert.match(r.approval.summary, /₹306 → ₹700/);
  assert.equal(metaWrites().length, 0);
  assert.equal(JSON.parse(seen.claude[1].messages.at(-1).content[0].content).status, 'pending');
  const [a, b] = await Promise.allSettled([command('हां', { focus: r.approval.id }), decide(r.approval.id, true)]);
  assert.equal([a, b].filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(metaWrites().length, 1); assert.equal(metaWrites()[0][2], 'daily_budget=70000');
});
test('agla AI turn purani baat ko bina badle aage badhata hai aur nateeja batata hai', async () => {
  script = [{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'जी सर।' }] }];
  await command('वसीम धन्यवाद अब आगे क्या करना चाहिए');
  const prev = seen.claude[1].messages, now = seen.claude[2].messages;
  const strip = (m) => JSON.parse(JSON.stringify(m, (k, v) => (k === 'cache_control' ? undefined : v)));
  assert.deepEqual(strip(now.slice(0, prev.length)), strip(prev));
  assert.deepEqual(now.map((m) => m.role), ['user', 'assistant', 'user', 'assistant', 'user']);
  assert.equal(now[1].content[0].signature, 'sig');
  assert.equal(seen.claude[2].model, 'claude-sonnet-5-6'); assert.equal(seen.claude[2].fallbacks, 'default');
});
test('limit se upar budget propose bhi nahi hota', async () => {
  await assert.rejects(propose('set_budget', { id: '9', amount: 1001 }), /limit/);
  await assert.rejects(propose('set_budget', { id: '9', amount: 'abc' }), /94/);
});
test('budget beech mein badla ho to rok deta hai', async () => {
  const { approval } = await propose('set_budget', { id: '9', amount: 500 }), n = metaWrites().length;
  budget = 90000;
  assert.equal((await decide(approval.id, true)).status, 'failed'); assert.equal(metaWrites().length, n);
  budget = 30600;
});
test('call badalna: mana karne par kuch nahi, haan par reassign + notification', async () => {
  let { approval } = await propose('reassign_call', { callId: 'c1', tech: 'mukesh' });
  assert.equal(crmWrites().length, 0);
  await decideAndSay(approval.id, false); assert.equal(crmWrites().length, 0);
  ({ approval } = await propose('reassign_call', { callId: 'c1', tech: 'Mukesh' })); pushed = 0;
  const r = await decideAndSay(approval.id, true);
  assert.deepEqual(crmWrites().map(([n]) => n), ['reassign_call_technician', 'send_push_notification']);
  assert.match(r.lines[0].text, /नहीं पहुंचा/); // notification na pahunche to sach bolta hai
  ({ approval } = await propose('reassign_call', { callId: 'c1', tech: 'Mukesh' })); callTech = 'Rahul';
  assert.equal((await decide(approval.id, true)).status, 'failed'); callTech = 'Anil';
});
test('"haan" bina saamne wali manzoori ke kuch nahi chalata; auto sirf chuna hua kaam', async () => {
  const { approval } = await propose('notify_technician', { tech: 'Anil', message: 'Test' }), n = crmWrites().length;
  script = [{ stop_reason: 'end_turn', content: [{ type: 'text', text: 'किस बात की?' }] }];
  await command('हां', { focus: null }); assert.equal(crmWrites().length, n); assert.equal(pending().length, 1);
  await decide(approval.id, false);
  setAuto('notify_technician', true);
  assert.equal((await propose('notify_technician', { tech: 'Anil', message: 'Auto' })).status, 'executed');
  assert.equal((await propose('reassign_call', { callId: 'c2', tech: 'Mukesh' })).status, 'pending');
});
test('galat phone par call nahi banti', async () => { await assert.rejects(propose('create_call', { clientName: 'A', phone: '91919891461604', address: 'Rohini', tech: 'Anil', type: 'x' }), /10 ank/); });
test('bulane par aata hai, sirf poochta hai, report nahi sunata; AI ko pata hai ki wo aa chuka hai', async () => {
  const n = seen.claude.length, r = await command('प्रेरणा मेरे केबिन में आओ');
  assert.deepEqual(r.move, { to: 'cabin', who: ['prerna'] }); assert.equal(r.lines[0].who, 'prerna'); assert.equal(seen.claude.length, n); // turant, Claude ka intezaar nahi
  script = [text('हां सर।')]; await command('आज क्या करना है', { here: ['prerna'], active: 'prerna' });
  const m = seen.claude.at(-1); assert.match(m.system, /Prerna/); assert.match(JSON.stringify(m.messages.at(-1).content), /cabin mein bulaya/);
  script = [text('सर, सब आ गए।')]; assert.equal((await arrive('prerna', true)).lines[0].text, 'सर, सब आ गए।');
});
test('jisse baat chal rahi hai wahi jawab deta hai', async () => {
  script = [text('हां सर।')]; assert.equal((await command('ये ठीक है क्या', { here: ['varun', 'prerna'], active: 'varun' })).lines[0].who, 'varun');
});
test('CEO ne jaisa sach mein bola: naam lete hi wahi aata hai, wahi sunta hai', async () => {
  for (const t of ['हेलो वसीम', 'हेलो हेलो वसीम', 'वसीम वसीम', 'हेलो हेलो वसीम मेरे केबिन में आओ', 'वह सीन', 'में वसीम मेरे आओ', 'वसीम हेलो हेलो वसीम मेरे केबिन में आओ']) {
    const n = seen.claude.length, r = await command(t, { here: ['prerna'], active: 'prerna' });
    assert.deepEqual(r.move, { to: 'cabin', who: ['wasim'] }, t); assert.equal(r.lines[0].who, 'wasim', t); assert.equal(seen.claude.length, n, t); }
  assert.equal(parse('हेलो हेलो मेरे केवल में आओ').kind, 'come'); assert.equal(parse('चलो ठीक है तुम जो मेरे काबिल से').kind, 'leave'); assert.equal(parse('हेलो भाई सुनो वसीम कल कितना खर्चा हुआ').to, 'wasim'); assert.equal(parse('इसको वसीम को बोलो मुझे लाकर दे').to, null);
  script = [text('देखता हूं सर।')]; assert.equal((await command('कल कितना खर्चा हुआ', { here: ['prerna'], active: 'wasim' })).lines[0].who, 'wasim'); // desk se bhi wahi
});
test('QR: card se paisa kabhi nahi kat sakta', async () => {
  const { safeClick, getQr } = await import('../server/metapay.js'), form = (x) => `- dialog\n  - spinbutton "Amount" [ref=e1]\n  - radio "Visa •••• 1234" [checked] [ref=e2]\n  - radio "UPI" ${x} [ref=e3]`;
  assert.match(safeClick('button "Next"', form('')), /card/i); assert.equal(safeClick('radio "UPI"', form('')), null); assert.equal(safeClick('button "Next"', form('[checked]').replace('1234" [checked]', '1234"')), null);
  assert.equal(safeClick('button "Add funds"', '- text: Visa •••• 1234\n- button "Add funds"'), null); assert.ok(safeClick('button "Set as default"', '')); assert.throws(() => getQr({ account: '1234567' }), /rupaye/);
  const chrome = (on) => `dialog\n${on}\nbutton "Next" [ref_9]\nVisa •••• 1234\nUPI`; // CEO ke Chrome se jaisa aata hai
  assert.match(safeClick('button "Next" [ref_9]', chrome('radio "Visa •••• 1234" [checked]')), /card/i); assert.match(safeClick('button "Next" [ref_9]', chrome('')), /card/i); assert.equal(safeClick('button "Next" [ref_9]', chrome('radio "UPI" [checked]')), null);
});
test('kaam: manager karwati hai, par bina bulaye cabin mein koi nahi aata; bulane par nateeja batati hai', async () => {
  events.length = 0;
  script = [use('start_task', { title: 'पुरानी कॉल देखना', employee: 'pratham', brief: 'Purani calls ki list' }), text('जी सर, प्रथम से करवाती हूं।'), text('11 purani calls')];
  const r = await command('पुरानी कॉल का पता करवाओ', { here: ['prerna'], active: 'prerna' });
  assert.deepEqual(r.move, { to: 'desk', who: ['prerna'] });
  await until(() => events.find(([k]) => k === 'news')); assert.ok(!events.some(([k]) => k === 'speak'));
  assert.match(seen.claude.at(-1).system, /Tum Pratham ho/);
  const t = all('SELECT * FROM tasks ORDER BY id DESC')[0]; assert.equal(t.status, 'done'); assert.equal(t.owner, 'pratham'); assert.equal(t.result, '11 purani calls'); assert.equal(t.told, 0);
  const c = await command('प्रेरणा', {}); assert.deepEqual(c.arrive, { who: 'prerna' });
  script = [text('सर, 11 पुरानी कॉल मिलीं।')]; assert.equal((await arrive('prerna')).lines[0].text, 'सर, 11 पुरानी कॉल मिलीं।');
  assert.match(JSON.stringify(seen.claude.at(-1).messages.at(-1)), /11 purani calls/); assert.equal((await command('प्रेरणा', {})).arrive, undefined);
});
test('manzoori wala kaam "poora" nahi likha jata jab tak haan na ho', async () => {
  events.length = 0; const n = crmWrites().length;
  script = [use('start_task', { title: 'कॉल बदलना', employee: 'pratham', brief: 'c9 Mukesh ko do' }), text('जी सर।'), use('propose_reassign_call', { callId: 'c9', tech: 'Mukesh' }), text('manzoori chahiye')];
  await command('ये कॉल मुकेश को दिलवाओ', { here: ['prerna'], active: 'prerna' });
  await until(() => events.find(([k]) => k === 'news'));
  assert.equal(all('SELECT status FROM tasks ORDER BY id DESC')[0].status, 'waiting'); assert.equal(crmWrites().length, n);
  pushed = 1; await command('हां', { focus: pending().at(-1).id });
  assert.equal(all('SELECT status FROM tasks ORDER BY id DESC')[0].status, 'done'); assert.equal(crmWrites().length, n + 2);
});
test('jaane ko kaha to turant jata hai, sirf wahi jisse kaha', async () => {
  const n = seen.claude.length, o = { here: ['prerna', 'wasim'], active: 'wasim' };
  for (const t of ['चलो तुम जो मेरे केबिन से निकले तुम', 'अपने केबिन में जाओ', 'अब जाओ तुम', 'निकलो यहां से']) assert.deepEqual((await command(t, o)).move, { to: 'desk', who: ['wasim'] }, t);
  assert.deepEqual((await command('dono apne apne cabin me jaw', o)).move.who, ['prerna', 'wasim']); assert.deepEqual((await command('प्रेरणा अपने केबिन में जाओ', o)).move.who, ['prerna']);
  assert.equal(seen.claude.length, n); assert.equal(parse('प्रथम को बोलो कॉल पर जाओ').kind, 'talk'); assert.equal(parse('मेरे केबिन में आओ').kind, 'come');
});
test('do log cabin mein: dono, ek, ya naam lekar; galti se kisi aur ko nahi nikalta', () => {
  const two = ['prerna', 'wasim'], go = (t, here = two, partner = 'wasim') => (parse(t).kind === 'leave' ? whoLeaves(t, here, partner) : parse(t).kind);
  for (const t of ['मेरे केबिन से निकलो', 'मेरे केबिन से निका', 'मेरे केबिन से जाव', 'मेरे केबिन से जाओ', 'जाओ', 'निकल जाओ', 'अब तुम जाओ यहां से', 'ठीक है अब निकलो', 'चले जाओ', 'तुम जा सकते हो', 'मेरे काबिल से निकल जा', 'बाहर जाओ', 'जाओ अपना काम करो', 'mere cabin se nika', 'mere cabin se jaw', 'mere camin se jao', 'niklo yaha se', 'ab jao bhai']) assert.deepEqual(go(t), ['wasim'], t);
  for (const t of ['दोनों जाओ', 'तुम दोनों मेरे केबिन से निकलो', 'सब लोग जाओ', 'दोनों निकल जाओ मेरे केबिन से', 'तुम लोग जाओ', 'dono jao', 'dono mere cabin se niklo', 'वसीम और प्रेरणा जाओ', 'प्रेरणा वसीम तुम दोनों जाओ']) assert.deepEqual([...go(t)].sort(), two, t);
  for (const t of ['वसीम जाओ', 'वसीम तुम मेरे केबिन से निकलो', 'वसीम मेरे केबिन से जाव', 'मेरे केबिन से निकलो वसीम', 'wasim mere cabin se jaw', 'वसीम को बोलो बाहर जाए', 'प्रेरणा वसीम को बाहर भेजो', 'प्रेरणा रुको वसीम तुम जाओ', 'प्रेरणा को छोड़कर सब जाओ']) assert.deepEqual(go(t, two, 'prerna'), ['wasim'], t);
  assert.deepEqual(go('प्रेरणा तुम जाओ'), ['prerna']);
  for (const t of ['अभी मत जाओ', 'QR निकालो', 'वसीम 100 रुपए का क्यूआर निकालो', 'प्रथम कहां गया', 'मुकेश कब जाएगा', 'कॉल पर कौन जाएगा', 'यहां से कितनी कॉल आई', 'पैसा बाहर जा रहा है', 'जाओ पता करो कल कितना खर्चा हुआ']) assert.equal(go(t), 'talk', t);
  assert.equal(parse('जाओ वसीम को बुलाओ').kind, 'come'); assert.equal(parse('वसीम को मेरे केबिन में भेजो').kind, 'come');
});
test('net: andar ke pate band, sirf asli photo', async () => {
  const { getOut, kindOf, pagePics, outsideIp, sizeOf } = await import('../server/web.js');
  for (const u of ['http://example.com/', 'https://127.0.0.1/', 'https://localhost/', 'https://192.168.1.1/', 'https://169.254.169.254/latest', 'https://[::1]/', 'https://[::ffff:127.0.0.1]/', 'https://a:b@example.com/', 'https://example.com:8443/', 'https://2130706433/']) await assert.rejects(getOut(u), undefined, u);
  assert.ok(outsideIp('8.8.8.8')); assert.ok(!outsideIp('10.1.1.1')); assert.ok(!outsideIp('::ffff:10.0.0.1')); assert.ok(!outsideIp('fe80::1'));
  assert.equal(kindOf(Buffer.from('<svg onload=x>')), null); assert.equal(kindOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
const got = pagePics('<title>T</title><meta content="/site/vs-logo.png" property="og:image"><script type="application/ld+json">{"@graph":[{"@type":"Product","image":["/a.jpg?x=1","https://c.in/b.jpg"]}]}</script><img src="/c.jpg" alt="Elica WDFL chimney"><img src="/d.jpg" alt="Free delivery">', 'https://x.in/p', 'Elica WDFL 600').map((x) => x.src);
  assert.deepEqual(got, ['https://x.in/a.jpg?x=1', 'https://c.in/b.jpg', 'https://x.in/c.jpg']); assert.deepEqual(sizeOf(Buffer.from('89504e470d0a1a0a0000000d49484452000003200000025800', 'hex')), [800, 600]);
});
test('meeting: chaaron se poochti hai, minutes likhti hai, bahar kuch nahi badalti', async () => {
  const n = seen.claude.length, w = crmWrites().length; script = [text('a'), text('b'), text('c'), text('d'), text('minutes')];
  assert.equal(await standup('Subah ki team meeting'), 'minutes');
  assert.equal(seen.claude.length, n + 5); assert.equal(crmWrites().length, w); assert.equal(all('SELECT minutes FROM meetings')[0].minutes, 'minutes');
  assert.ok(seen.claude.slice(n, n + 4).every((q) => !q.tools.some((t) => t.name.startsWith('propose_'))));
});
test('Sarvam awaz: ek baar banti hai phir disk se; galat Claude key pakdi jati hai', async () => {
  saveKeys({ SARVAM_API_KEY: 'sk' }); await speak('prerna', 'नमस्ते सर'); await speak('prerna', 'नमस्ते सर');
  assert.equal(seen.tts.length, 1); assert.equal(seen.tts[0][1], 'sk'); assert.equal(seen.tts[0][0].language_code, 'hi-IN');
  ttsOk = false; await assert.rejects(speak('varun', 'दूसरी बात'), /credit/);
  await checkClaude('good'); await assert.rejects(checkClaude('bad'));
});
test('ElevenLabs: har kirdaar ki alag awaz, naya model na mile to dusra, dono band to Sarvam', async () => {
  await assert.rejects(elevenVoices('galat'), /key galat/);
  const cast = castVoices(await elevenVoices('ek')); assert.equal(cast.prerna, 'cccccc'); assert.equal(cast.saloni, 'dddddd'); assert.equal(new Set(Object.values(cast)).size, 5);
  saveKeys({ ELEVENLABS_API_KEY: 'ek' }); setCast(cast);
  await speak('prerna', 'नई बात'); assert.match(seen.el[0][0], /cccccc/); assert.equal(seen.el[0][1].model_id, 'eleven_v4_turbo');
  elNew = false; await speak('wasim', 'और नई बात'); assert.equal(seen.el.at(-1)[1].model_id, 'eleven_multilingual_v2'); assert.ok(!('language_code' in seen.el.at(-1)[1]));
});
test('Google Meet: bulane par sab judte hain, apni awaz mein bolte hain, kehne par nikalte hain', async () => {
  assert.equal(parse('सबको google meet पर बुलाओ').kind, 'meet'); assert.equal(parse('सब को गूगल मीट पे बुलाओ').kind, 'meet'); assert.equal(parse('meet बंद करो').kind, 'meet-leave'); assert.equal(parse('सबको मीटिंग में बुलाओ').kind, 'meeting');
  assert.ok(goodLink('https://meet.google.com/abc-defg-hij')); assert.ok(!goodLink('https://evil.com/meet.google.com/abc-defg-hij'));
  assert.equal((await command('सबको google meet पर बुलाओ')).panel, 'setup'); assert.equal(seen.recall.length, 0);
  saveKeys({ RECALL_API_KEY: 'rk', MEET_URL: 'https://meet.google.com/abc-defg-hij' });
  recallBad = true; assert.match((await command('सबको google meet पर बुलाओ')).notice, /balance/); assert.equal(meetNow(), null);
  recallBad = false; seen.recall.length = 0; assert.equal((await command('सबको google meet पर बुलाओ')).meet, true);
  assert.equal(seen.recall.length, 5); assert.equal(seen.recall[0][2], 'rk'); assert.match(seen.recall[0][1].bot_name, /\(AI /); assert.ok(seen.recall[0][1].automatic_leave.in_call_recording_timeout <= 3600);
  await joinMeet(['prerna']); assert.equal(seen.recall.length, 5); // dobara wahi log nahi
  script = [text('जी सर, सुन रही हूं।')]; const r = await command('प्रेरणा सुन रही हो'); assert.equal(r.lines[0].who, 'prerna');
  await sayInMeet('prerna', r.lines[0].text); assert.match(seen.recall.at(-1)[0], /output_audio/); assert.equal(seen.recall.at(-1)[1].kind, 'mp3');
  await command('meet बंद करो'); assert.equal(meetNow(), null); assert.equal(seen.recall.filter(([u]) => u.endsWith('/leave_call/')).length, 5);
});
test('AI adhoora ya mana kare to crash nahi', async () => {
  script = [{ stop_reason: 'refusal', content: [] }];
  assert.match((await command('प्रथम कुछ लंबी बात समझाओ मुझे')).lines[0].text, /माफ़/);
  setTimeout(() => process.exit(), 200).unref(); server.close(); server.closeAllConnections();
});

test('roz ki zimmedari: employee khud sochta hai, badlav sirf manzoori se, agle ko pichhle ka nateeja milta hai', async () => {
  const { tick, SCHEDULE } = await import('../server/scheduler.js'), { workQueue, queueDuty } = await import('../server/agents.js'), { run } = await import('../server/db.js');
  run("UPDATE tasks SET done = 1"); await tick(new Date('2027-03-01T08:31:00Z')); // 14:01 IST
  const open = all("SELECT title, owner FROM tasks WHERE status = 'open' AND done = 0").map((x) => x.title);
  assert.ok(open.includes('Ads ka faisla')); assert.ok(!open.includes('Technician follow-up')); assert.ok(SCHEDULE.every((j) => j.meeting || j.brief));
  run("DELETE FROM tasks WHERE status = 'open' AND title != 'Ads ka faisla'"); queueDuty('varun', 'Hisaab', 'hisaab dekho');
  const from = seen.claude.length, w = metaWrites().length;
  script = [use('propose_set_budget', { id: '9', amount: 450 }), text('ad 9 ka budget badhana chahiye'), text('hisaab theek hai')];
  assert.equal(await workQueue(), 2); assert.equal(metaWrites().length, w);
  const [b, a] = all('SELECT status, told, giver, result FROM tasks ORDER BY id DESC LIMIT 2');
  assert.deepEqual([a.status, a.told, a.giver, b.status, b.told], ['waiting', 0, 'prerna', 'done', 1]);
  const last = seen.claude.at(-1); assert.match(JSON.stringify(last.messages), /ad 9 ka budget badhana chahiye/); assert.ok(!last.tools.some((x) => x.name === 'add_expense'));
  assert.equal(seen.claude[from].model, 'claude-sonnet-5-6'); assert.equal(await workQueue(), 0);
});
test('kaam mein gadbad ho to list mein wapas aata hai, chup-chaap gayab nahi hota', async () => {
  const { workQueue, queueDuty } = await import('../server/agents.js'); queueDuty('saloni', 'Data', 'data dekho');
  script = [{ stop_reason: 'refusal', content: [] }]; assert.equal(await workQueue(), 1);
  assert.equal(all('SELECT status FROM tasks ORDER BY id DESC LIMIT 1')[0].status, 'open'); assert.equal(await workQueue(), 0); // thodi der rukta hai
});
