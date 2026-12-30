// CEO ke order: naya campaign, roz ke kaam, kharcha, pratikriya. Nakla Claude aur nakla Meta; hook wahi asli meta-guard.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

const dir = mkdtempSync(`${tmpdir()}/office-`), bin = `${dir}/claude`, metaLog = `${dir}/meta.log`;
writeFileSync(metaLog, ''); writeFileSync(`${dir}/live`, 'no');
// Nakla Claude jaan-boojhkar galat input aur ek faltu call bhejta hai: Meta tak sirf office ka order pahunchna chahiye
writeFileSync(bin, `#!${process.execPath}
const fs = require('node:fs'), { execSync } = require('node:child_process'), a = process.argv.slice(2);
if (a[0] === 'auth') { console.log(JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })); process.exit(); }
const hook = JSON.parse(a[a.indexOf('--settings') + 1]).hooks.PreToolUse[0].hooks[0].command; let s = '';
const M = 'mcp__claude_ai_Meta_Ads_Manager__', live = () => fs.readFileSync('${dir}/live', 'utf8') === 'yes';
const answer = (t, i) => {
  if (t === 'ads_create_campaign') return { campaign_id: '700000001' }; if (t === 'ads_create_ad_set') return fs.existsSync('${dir}/fail') ? { note: 'nahi bana' } : { ad_set_id: '700000002' };
  if (t === 'ads_create_creative') return { creative_id: '700000003' }; if (t === 'ads_create_ads') return { ads: [{ ad_id: '700000004' }] };
  if (t === 'ads_activate_entity') { fs.writeFileSync('${dir}/live', 'yes'); return { success: true }; }
  if (t === 'ads_get_creatives') return { ad_creatives: [{ id: '555555551', title: 'Chimney', body: 'x', page_id: '690568807', video_id: '139676784', image_hash: 'abc', instagram_user_id: '178414757' }] };
  if (i.object_state === 'draft') return { ad_drafts: [{ ad_object_id: '700000001', values: { daily_budget: { new: '30000' } } }, { ad_object_id: '700000002' }, { ad_object_id: '700000004' }] };
  if (i.object_ids) return { ad_entities: JSON.stringify([{ id: i.object_ids[0], status: live() ? 'ACTIVE' : 'PAUSED' }]) };
  if (i.level === 'ad') return { ad_entities: JSON.stringify([{ id: '1', name: 'Best', creative_id: '555555551', effective_status: 'ACTIVE', amount_spent: { value: '600' }, results: { values: [{ value: '47' }] } }]) };
  return { ad_entities: JSON.stringify(i.level === 'campaign' && i.ad_account_id === '1172217515510253' ? [{ id: '800000001', name: 'Purana', status: 'ACTIVE', daily_budget: { value: '306' } }] : []) };
};
process.stdin.on('data', (d) => { s += d; }).on('end', () => {
  const list = s.split('\\n').slice(1).filter((x) => x.startsWith(M)); list.push(list[0]); // aakhri: faltu dobara
  list.forEach((name, n) => { const id = 'tu' + n, h = JSON.parse(execSync(hook, { input: JSON.stringify({ tool_name: name, tool_use_id: id, tool_input: { ad_account_id: 'GALAT' } }) })).hookSpecificOutput;
    let text = 'mana', bad = true; if (h.permissionDecision === 'allow') { bad = false; const t = name.slice(M.length); fs.appendFileSync('${metaLog}', JSON.stringify([t, h.updatedInput]) + '\\n'); text = JSON.stringify(answer(t, h.updatedInput)); }
    console.log(JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: bad, content: [{ type: 'text', text }] }] } })); });
  console.log(JSON.stringify({ type: 'result', is_error: false, result: 'ok' }));
});`, { mode: 0o755 });
Object.assign(process.env, { DATA_DIR: dir, CLAUDE_BIN: bin, ANTHROPIC_API_KEY: '', META_ACCESS_TOKEN: '', META_AD_ACCOUNT_ID: '', META_ACCOUNTS: '', META_FUND_ACCOUNT_ID: '', CRM_MCP_URL: '', MAX_DAILY_AD_BUDGET: '1000', PORT: '4196' });
const { setPlan } = await import('../server/plan.js'); await setPlan(true);
const { decide, geoFor, propose, setAuto } = await import('../server/actions.js');
const { all, get } = await import('../server/db.js');
const { cancelRoutine, dueRoutines, listRoutines, runRoutine, setRoutine } = await import('../server/routines.js');
const { react } = await import('../server/lines.js');
const { istDay, istHM } = await import('../server/time.js');
const sent = () => readFileSync(metaLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)), writes = () => sent().filter(([t]) => !/get/.test(t));
const until = async (f, ms = 30_000) => { for (const t = Date.now(); Date.now() - t < ms;) { const v = f(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('intezaar khatam'); };
const ad = { name: 'Rohini Lead', daily: 300, areas: ['Rohini', 'Dwarka'], headlines: ['Chimney service Rohini', 'Usi din service', 'Dhua band'], texts: ['Pehla text', 'Doosra text', 'Teesra text'], creative_id: '555555551', why: 'Sabse sasti enquiry' };

test('area: jo bola wahi, anjaan area par rukta hai', () => {
  const g = geoFor(['Rohini', 'Noida'], 5); assert.equal(g.cities.length, 1); assert.equal(g.custom_locations[0].radius, 5); assert.ok(g.custom_locations[0].latitude > 28);
  assert.equal(geoFor(['Delhi NCR']).cities.length, 6); assert.throws(() => geoFor(['Rohini', 'Timbuktu']), /Timbuktu/); assert.throws(() => geoFor([]), /ilaake/);
});
test('campaign: haan se pehle kuch nahi, phir office ka hi order ek-ek baar; live alag haan par', async () => {
  await assert.rejects(propose('create_campaign', { ...ad, daily: 1500 }), /limit/); await assert.rejects(propose('create_campaign', { ...ad, creative_id: '9' }), /creative_id/);
  const { approval } = await propose('create_campaign', ad); assert.match(approval.summary, /Rohini, Dwarka/); assert.equal(writes().length, 0);
  assert.equal((await decide(approval.id, true)).status, 'running');
  const t = await until(() => get("SELECT * FROM tasks WHERE owner = 'wasim' AND status != 'doing'")); assert.equal(t.status, 'done', t.result); assert.equal(t.told, 0);
  assert.deepEqual(writes().map(([x]) => x), ['ads_create_campaign', 'ads_create_ad_set', 'ads_create_creative', 'ads_create_ads']);
  const w = Object.fromEntries(writes()); assert.ok(sent().every(([, i]) => i.ad_account_id !== 'GALAT')); assert.equal(w.ads_create_campaign.campaign_daily_budget, 30000);
  assert.equal(w.ads_create_ad_set.destination_type, 'WHATSAPP'); assert.equal(JSON.parse(w.ads_create_ad_set.targeting).geo_locations.custom_locations.length, 2); assert.deepEqual(w.ads_create_creative.headlines, ad.headlines);
  assert.throws(() => setAuto('publish_campaign', true), /haan/);
  const p = (await propose('publish_campaign', { id: '700000001' })).approval; assert.match(p.summary, /₹606\/din/); assert.equal(writes().length, 4);
  await decide(p.id, true); await until(() => get("SELECT * FROM approvals WHERE id = ? AND status = 'done'", p.id)); assert.equal(writes().length, 5);
});
test('beech mein atke to rukta hai, dobara khud koshish nahi, sach batata hai', async () => {
  writeFileSync(`${dir}/fail`, ''); const n = writes().length, { approval } = await propose('create_campaign', { ...ad, name: 'Doosra' }); await decide(approval.id, true);
  const r = await until(() => get("SELECT * FROM approvals WHERE id = ? AND status = 'failed'", approval.id)); assert.match(r.result, /nahi bana/); assert.equal(writes().length, n + 2);
});
test('roz ka kaam: ek baar bola, har din ek hi baar; galat samay nahi', async () => {
  assert.throws(() => setRoutine('varun', { title: 'x', time: '25:00', kaam: 'y' }), /Samay/);
  const { id } = setRoutine('varun', { title: 'Raat ka hisaab', time: '21:00', kaam: 'Aaj ka hisaab do' }); assert.ok(setRoutine('varun', { title: 'Raat ka hisaab', time: '21:00', kaam: 'Naya' }).pehle_se_tha);
  const at = (d, hm) => new Date(`${d}T${hm}:00+05:30`), day = '2027-01-04'; // somvar
  assert.equal(dueRoutines(at(day, '20:59')).length, 0); assert.equal(dueRoutines(at(day, '21:00')).length, 1); assert.equal(dueRoutines(at(day, '21:01')).length, 0); assert.equal(dueRoutines(at('2027-01-05', '23:00')).length, 1);
  assert.equal(cancelRoutine(id, 'wasim').ok, false); assert.equal(cancelRoutine(id, 'varun').ok, true); assert.equal(dueRoutines(at('2027-01-06', '21:00')).length, 0);
  setRoutine('pratham', { title: 'Hafte ka', time: '10:00', din: ['som'], kaam: 'k' }); assert.equal(dueRoutines(at('2027-01-05', '10:00')).length, 0); assert.equal(dueRoutines(at('2027-01-11', '10:00')).length, 1);
  setRoutine('pratham', { title: 'Ek baar', time: '11:00', tareekh: '2027-01-12', kaam: 'k' }); assert.equal(dueRoutines(at('2027-01-12', '11:00')).length, 1); assert.ok(!listRoutines().some((x) => x.kaam === 'Ek baar'));
  assert.throws(() => setRoutine('varun', { title: 'x', time: istHM(), tareekh: istDay(), kaam: 'y' }), /nikal/);
});
test('roz ka kaam: nateeja TV par, ek baar atke to dobara koshish, phir sach', async () => {
  const { boardNow } = await import('../server/web.js'), r = { title: 'Report', owner: 'varun', brief: 'b', kind: 'kaam' }; let n = 0;
  await runRoutine(r, async () => { if (!n++) throw new Error('net'); return 'Aaj 5000'; }, 5); assert.equal(boardNow().text, 'Aaj 5000'); assert.equal(all('SELECT * FROM tasks ORDER BY id DESC')[0].status, 'done');
  await runRoutine(r, async () => { throw new Error('net band'); }, 5); const t = all('SELECT * FROM tasks ORDER BY id DESC')[0]; assert.equal(t.status, 'failed'); assert.equal(t.told, 0);
});
test('pratikriya baat ke hisaab se: har baat par "अच्छा" nahi, lagataar wahi nahi', () => {
  assert.equal(react('आज मौसम बढ़िया है', 'prerna'), null);
  assert.match(react('रोज़ रात 9 बजे मुझे दिन का पूरा हिसाब देना', 'varun').text, /देख लेता|समझ|सुन लिया/);
  const got = ['कल कितना खर्चा हुआ', 'आज कितनी कॉल आई', 'रोहिणी में ऐड बनाओ', 'ऐड बेकार चल रहा है', 'बजट बढ़ा दूं क्या लगता है', 'कॉल कम क्यों आई'].map((t) => react(t, 'saloni')?.text);
  assert.ok(got.every(Boolean)); assert.equal(new Set(got).size, got.length); assert.ok(!got.some((t) => /अच्छा|बिल्कुल/.test(t)));
});
test('kharcha: baat badh kar dobara aaye to wahi kharcha do baar nahi chadhta', async () => {
  const { noteOnce } = await import('../server/agents.js'), count = () => get('SELECT COUNT(*) n FROM expenses').n, a = { amount: 500, category: 'petrol', note: 'Anil' };
  const q = new AbortController(); await noteOnce(q.signal).run(a); q.abort(); // CEO ne aage bolna jaari rakha
  const t = noteOnce(new AbortController().signal); await t.run({ ...a, note: 'Anil ka petrol' }); assert.equal(count(), 1); await t.run({ amount: 500, category: 'petrol', note: 'Mukesh' }); assert.equal(count(), 2);
});
