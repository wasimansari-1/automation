import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
process.env.DATA_DIR = mkdtempSync(`${tmpdir()}/office-`);
const { parse } = await import('../server/commands.js');
const { dailyTotal, checkCap, parseInsight } = await import('../server/meta.js');
const { locate } = await import('../server/geo.js');
const { basic, rs } = await import('../server/speech.js');
const { istDay, addDays, daysInMonth } = await import('../server/time.js');

test('jisko bulaya wahi aata hai; aam baat par koi command nahi chalta', () => {
  for (const [t, kind, who, to] of [
    ['प्रेरणा मेरे केबिन में आओ', 'come', ['prerna']], ['manager mere cabin me aaye', 'come', ['prerna']], ['वसीम को बुलाओ', 'come', ['wasim']], ['saloni mere cabin me aaw', 'come', ['saloni']], ['डेटा मैनेजर को बुलाओ', 'come', ['saloni']],
    ['सबको मीटिंग में बुलाओ', 'meeting', []], ['वापस जाओ', 'leave', []], ['वसीम तुम जाओ', 'leave', ['wasim']], ['हाँ कर दो', 'yes', []], ['haan ji', 'yes', []], ['नहीं', 'no', []], ['कैसे हो वरुण', 'hello', ['varun'], 'varun'],
    ['प्रेरणा, वसीम को बोलो बजट कम करे', 'talk', ['prerna', 'wasim'], 'prerna'], ['वसीम को बोलो कि रिपोर्ट बनाए', 'talk', ['wasim'], null], ['मैंने कल प्रथम को बुलाया था', 'talk', ['pratham'], null],
    ['वसीम को बुलाओ और उससे पूछो बजट क्या है', 'talk', ['wasim'], null], ['आज मीटिंग में क्या हुआ', 'talk', []], ['ठीक है कल देखेंगे', 'talk', []], ['मैं सोच रहा हूं कॉल का क्या करें', 'talk', []], ['हां लेकिन पहले बजट 300 करो', 'talk', []],
  ]) { const p = parse(t); assert.equal(p.kind, kind, t); assert.deepEqual(p.who, who, t); if (to !== undefined) assert.equal(p.to, to, t); }
});
test('Claude ke bina: sirf poochhi baat ka chhota jawab, kabhi andaze se report nahi', () => {
  const w = (n) => ({ received: n, closed: n + 1, canceled: n + 2, collection: n * 1000 });
  const s = { day: '2026-12-22', crmAt: new Date().toISOString(), crm: { day: '2026-12-22', today: w(3), yesterday: w(5), month: w(9), open: [1, 2] }, ads: { today: { spend: 100, chats: 2, forms: 1 }, dailyBudget: 306 } };
  assert.equal(basic('आज कितनी कॉल आई', s).text, 'आज 3 नई कॉल आईं।'); assert.equal(basic('कल कितना कलेक्शन आया', s).text, 'सर, कल 5 हज़ार रुपये आए हैं।'); assert.equal(basic('ऐड का बजट कितना है', s).who, 'wasim'); assert.match(basic('कितनी कॉल पेंडिंग हैं', s).text, /2 कॉल पेंडिंग/);
  for (const t of ['मैं कॉल पर बात कर रहा हूं', 'आज मौसम कैसा है', 'पैसे भेज देना उसको', 'चलो बाद में देखते हैं']) assert.equal(basic(t, s), null, t);
});
test('ad budget limit', () => {
  const s = { campaigns: [{ id: 'a', status: 'ACTIVE', daily: 306 }, { id: 'b', status: 'ACTIVE' }, { id: 'c', status: 'PAUSED', daily: 900 }, { id: 'l', status: 'PAUSED', lifetime: 5000 }],
    adsets: [{ id: 'b1', campaignId: 'b', status: 'ACTIVE', daily: 200 }, { id: 'b2', campaignId: 'b', status: 'PAUSED', daily: 500 }, { id: 'a1', campaignId: 'a', status: 'ACTIVE', daily: 999 }] };
  assert.equal(dailyTotal(s), 506);
  assert.equal(checkCap(s, { id: 'a', daily: 800 }, 1000), 1000);
  assert.throws(() => checkCap(s, { id: 'a', daily: 801 }, 1000), /limit/);
  assert.throws(() => checkCap(s, { id: 'c', status: 'ACTIVE' }, 1000), /limit/);
  assert.throws(() => checkCap(s, { id: 'b2', status: 'ACTIVE' }, 1000), /limit/);
  assert.throws(() => checkCap(s, { id: 'l', status: 'ACTIVE' }, 1000), /lifetime/);
  assert.equal(parseInsight({ spend: '254.26', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '17' }] }).costPerResult, 14.96);
});
test('pata pehchanna', () => {
  for (const [a, area] of [['80 C , pocket A , Mayur Vihar Phase-3 , Delhi 96', 'Mayur Vihar Phase 3'], ['lagpat nagar', 'Lajpat Nagar'], ['Sector 53 , gurgaon', 'Gurugram Sector 53'], ['A-501 Noida sector 44 near', 'Noida Sector 44'],
    ['gali no 3 gazipur village new delhi 110096', 'Ghazipur'], ['dehli-6', 'Naya Bazar'], ['dehli-25', null], ['dehli', null], ['C 1501, Bestech Altura, Sector-79, Gurugram', 'Gurugram Sector 79']]) assert.equal(locate(a)?.area ?? null, area, a);
});
test('rakam aur tareekh', () => {
  assert.equal(rs(171785), '1 लाख 71 हज़ार 785 रुपये'); assert.equal(rs(0), '0 रुपये'); assert.equal(rs(1e7), '1 करोड़ रुपये'); assert.equal(rs(-1500), 'माइनस 1 हज़ार 500 रुपये');
  assert.equal(istDay(new Date('2026-12-21T18:31:00Z')), '2026-12-22'); assert.equal(addDays('2026-12-31', 1), '2027-01-01'); assert.equal(daysInMonth('2028-02-10'), 29);
});

test('QR: padha jaye, Meta ka ho aur rakam sahi ho tabhi chalega', async () => {
  const { readQr, checkUpi } = await import('../server/upi.js'), { PNG } = await import('pngjs');
  const good = readQr(Buffer.from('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', 'base64'));
  assert.equal(checkUpi(good.data, 100).rakam, 100); assert.ok(readQr(good.png), 'kaati hui photo bhi scan honi chahiye');
  const blank = new PNG({ width: 248, height: 248 }); blank.data.fill(255); assert.equal(readQr(PNG.sync.write(blank)), null);
  const u = (pn, am) => `upi://pay?pa=a@b&pn=${encodeURIComponent(pn)}&am=${am}&cu=INR`;
  assert.throws(() => checkUpi(u('RAMESH TRADERS', 100), 100), /Meta ke naam/); assert.throws(() => checkUpi(u('Facebook India', 1000), 100), /₹1000/); assert.throws(() => checkUpi('https://facebook.com', 100), /UPI/); assert.throws(() => checkUpi(u('Facebook India', ''), 100), /bina rakam/);
});
