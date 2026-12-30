// Bahar ki duniya badalne wala har kaam yahin se guzarta hai. AI sirf PROPOSE kar sakta hai; chalta tabhi hai jab CEO "haan" kahe
// (ya CEO ne us kaam ko khud "auto" par rakha ho).
import { all, get, kvGet, kvSet, run } from './db.js';
import { crm } from './crm.js';
import * as meta from './meta.js';
import { refresh, snapshot } from './facts.js';
import { emit, log } from './bus.js';
import { rs } from './speech.js';
import { config } from './config.js';
import { locate } from './geo.js';

const str = (v, name, max = 300) => {
  const s = String(v ?? '').trim();
  if (!s || s.length > max) throw new Error(`${name} sahi nahi hai`);
  return s;
};
const techBy = async (name) => {
  const { technicians } = await crm('list_technicians');
  const t = technicians.find((x) => x.id === name || x.username.toLowerCase() === String(name).trim().toLowerCase());
  if (!t) throw new Error(`Technician "${name}" nahi mila. Log: ${technicians.map((x) => x.username).join(', ')}`);
  return { id: t.id, name: t.username };
};
const push = async (tech, title, body) => {
  const r = await crm('send_push_notification', { target: 'specific', techId: tech.id, title, body });
  return r.sent;
};
const pushLine = (name, sent) => (sent ? `${name} को मोबाइल नोटिफिकेशन पहुंच गया।` : `लेकिन ${name} के फ़ोन पर नोटिफिकेशन नहीं पहुंचा, उसे फ़ोन कर लीजिए।`);
const callBy = async (id) => {
  const r = await crm('get_call', { callId: str(id, 'callId', 60) });
  const c = r.call ?? r.item ?? r;
  if (!c?._id) throw new Error('Call nahi mili');
  return c;
};
const statusHi = { Pending: 'पेंडिंग', 'In Process': 'चालू', Completed: 'पूरी', Closed: 'बंद', Canceled: 'कैंसिल' };

const NCR = { delhi: [1023040, 'Delhi'], noida: [2678292, 'Noida'], ghaziabad: [1025436, 'Ghaziabad'], faridabad: [1024627, 'Faridabad'], 'greater noida': [2678255, 'Greater Noida'], loni: [1033334, 'Loni'] }; // Meta ke apne city number, chal chuke ads se
/** "Rohini, Dwarka" -> asli jagah. Jo na mile uska naam batao, andaza nahi. */
export function geoFor(areas, radius = 5) {
  const list = (Array.isArray(areas) ? areas : [areas]).map((x) => String(x).trim()).filter(Boolean), km = Math.min(25, Math.max(2, Number(radius) || 5)), cities = new Map(), spots = new Map(), lost = [];
  const add = (k) => cities.set(k, { key: String(NCR[k][0]) });
  for (const a of list) {
    const k = a.toLowerCase().replace(/^new delhi$/, 'delhi');
    if (/\bncr\b/.test(k)) { Object.keys(NCR).forEach(add); const g = locate('Gurugram'); if (g) spots.set('Gurugram', { latitude: g.lat, longitude: g.lng, radius: 15, distance_unit: 'kilometer' }); }
    else if (NCR[k]) add(k);
    else { const g = locate(a); if (g) spots.set(g.area, { latitude: g.lat, longitude: g.lng, radius: km, distance_unit: 'kilometer' }); else lost.push(a); }
  }
  if (!list.length) throw new Error('Kis ilaake mein ad chalana hai ye nahi bataya');
  if (lost.length) throw new Error(`Ye ilaake pehchane nahi: ${lost.join(', ')}. Delhi NCR ka saaf naam do.`);
  return { ...(cities.size ? { cities: [...cities.values()] } : {}), ...(spots.size ? { custom_locations: [...spots.values()] } : {}) };
}
const lines = (v, name, max, each) => { const l = (Array.isArray(v) ? v : [v]).map((x) => str(x, name, each)); if (!l.length || l.length > max || new Set(l).size !== l.length) throw new Error(`${name}: 1 se ${max}, sab alag`); return l; };

/** prepare: input jaanchta hai + jo dikhaya jayega wahi payload freeze karta hai. run: sirf frozen payload chalata hai. */
export const ACTIONS = {
  set_budget: {
    who: 'wasim', label: 'Ad budget badalna', slow: () => meta.slowMeta(), schema: { id: 'string', amount: 'number' }, required: ['id', 'amount'],
    desc: 'Campaign ya adset ka daily budget (rupees) badlo. id get_ads se lo.',
    async prepare({ id, amount }) {
      amount = Math.round(Number(amount));
      if (!(amount >= 94)) throw new Error('Daily budget kam se kam ₹94 hona chahiye');
      const { s, o } = await meta.findObject(id);
      if (!o.daily) throw new Error(`"${o.name}" par apna daily budget nahi hai, budget ${o.kind === 'campaign' ? 'adset' : 'campaign'} level par hai`);
      const after = meta.checkCap(s, { id: o.id, daily: amount });
      return { payload: { id: o.id, name: o.name, from: o.daily, amount }, summary: `${o.name}: daily budget ₹${o.daily} → ₹${amount} (sab ads ka total ₹${after}/din)`,
        speech: `"${o.name}" का रोज़ का बजट ${rs(o.daily)} से ${rs(amount)} करना है।` };
    },
    async run(p) {
      const { s, o } = await meta.findObject(p.id);
      if (o.daily !== p.from) throw new Error(`Budget is beech ₹${o.daily} ho chuka hai, isliye roka. Dobara bolein.`);
      meta.checkCap(s, { id: p.id, daily: p.amount });
      await meta.setBudget(p.id, p.amount);
      return `"${p.name}" का बजट अब ${rs(p.amount)} है। मैंने मेटा पर दोबारा देखकर पक्का किया।`;
    },
  },
  set_ad_status: {
    who: 'wasim', label: 'Ad chalu / band karna', slow: () => meta.slowMeta(), schema: { id: 'string', status: ['ACTIVE', 'PAUSED'] }, required: ['id', 'status'],
    desc: 'Campaign ya adset ko chalu (ACTIVE) ya band (PAUSED) karo.',
    async prepare({ id, status }) {
      if (!['ACTIVE', 'PAUSED'].includes(status)) throw new Error('status galat hai');
      const { s, o } = await meta.findObject(id);
      const after = status === 'ACTIVE' ? meta.checkCap(s, { id: o.id, status }) : null;
      return { payload: { id: o.id, name: o.name, status }, summary: `${o.name}: ${status === 'ACTIVE' ? `CHALU karna (total ₹${after}/din)` : 'BAND karna'}`,
        speech: `"${o.name}" ऐड ${status === 'ACTIVE' ? 'चालू' : 'बंद'} करना है।` };
    },
    async run(p) {
      if (p.status === 'ACTIVE') { const { s } = await meta.findObject(p.id); meta.checkCap(s, { id: p.id, status: p.status }); }
      await meta.setStatus(p.id, p.status);
      return `"${p.name}" ${p.status === 'ACTIVE' ? 'चालू' : 'बंद'} हो गया।`;
    },
  },
  copy_campaign: {
    who: 'wasim', label: 'Achhe campaign ki copy banana', schema: { id: 'string' }, required: ['id'],
    desc: 'Achhe campaign ki copy banao (ads, targeting samet). Copy hamesha PAUSED banti hai, kharcha nahi hota.',
    async prepare({ id }) {
      const { o } = await meta.findObject(id);
      if (o.kind !== 'campaign') throw new Error('Copy sirf campaign ki banti hai');
      return { payload: { id: o.id, name: o.name }, summary: `${o.name}: nayi copy banana (PAUSED)`, speech: `"${o.name}" की एक नई कॉपी बनानी है। वो बंद रहेगी, खर्च शुरू नहीं होगा।` };
    },
    async run(p) { await meta.copyCampaign(p.id); return `"${p.name}" की कॉपी बन गई है और अभी बंद है।`; },
  },
  create_campaign: {
    who: 'wasim', label: 'Naya campaign banana (draft)', slow: () => true, required: ['name', 'daily', 'areas', 'headlines', 'texts', 'creative_id', 'why'],
    schema: { name: 'string', daily: 'number', areas: { type: 'array', items: { type: 'string' } }, radius_km: 'number', age_min: 'number', headlines: { type: 'array', items: { type: 'string' } }, texts: { type: 'array', items: { type: 'string' } }, creative_id: 'string', why: 'string' },
    desc: 'Naya WhatsApp lead campaign Meta mein DRAFT banao: kharcha nahi hota, live alag se hota hai. areas: ["Delhi NCR"] ya khaas ilaake ["Rohini","Dwarka"]. radius_km: khaas ilaake ka gol ghera (2-25, aam taur par 5). headlines 3-5, texts 3-5 alag angle ke. creative_id get_ad_media se. daily rupaye mein; CEO ne na bola ho to pehle poocho. why: ek vaakya mein wajah.',
    async prepare(a) {
      const daily = Math.round(Number(a.daily)), age = Math.min(25, Math.max(18, Math.round(Number(a.age_min)) || 25));
      if (!(daily >= 94)) throw new Error('Roz ka budget kam se kam ₹94 hona chahiye');
      if (daily > config.meta.maxDaily) throw new Error(`Roz ki limit ₹${config.meta.maxDaily} hai`);
      const m = (await meta.adMedia()).find((x) => x.creative_id === String(a.creative_id)); if (!m) throw new Error('creative_id get_ad_media ki list se do');
      const areas = (Array.isArray(a.areas) ? a.areas : [a.areas]).join(', '), geo = geoFor(a.areas, a.radius_km);
      const payload = { name: str(a.name, 'Naam', 80), daily, areas, account: config.metaFundAccount, media: { page: m.page, insta: m.insta, video: m.video, image: m.image }, targeting: { age_min: age, geo_locations: geo }, headlines: lines(a.headlines, 'Headline', 5, 80), texts: lines(a.texts, 'Text', 5, 700) };
      return { payload, summary: `Naya campaign (DRAFT): ${payload.name}\nRoz ₹${daily} | ${areas} | umar ${age}+ | WhatsApp chat\nVideo/photo: "${m.ad}" wali\nHeadline: ${payload.headlines.join(' / ')}\nText: ${payload.texts.join('\n---\n')}\nWajah: ${str(a.why, 'Wajah', 400)}`,
        speech: `"${payload.name}" का ड्राफ्ट बनाना है: ${areas}, रोज़ ${rs(daily)}। अभी सिर्फ़ ड्राफ्ट बनेगा, खर्च शुरू नहीं होगा।` };
    },
    async run(p) { const r = await meta.createCampaign(p); return `"${p.name}" का ड्राफ्ट मेटा में बन गया है, रोज़ ${rs(p.daily)}। अभी बंद है, आप कहेंगे तब लाइव करूंगा।${r.warn ? ' मेटा ने एक कमी बताई है, लाइव करने से पहले ठीक करनी होगी।' : ''}`; },
  },
  publish_campaign: {
    who: 'wasim', label: 'Draft campaign live karna', always: true, slow: () => true, schema: { id: 'string' }, required: ['id'],
    desc: 'Office ka banaya draft campaign LIVE karo: asli kharcha shuru hota hai. Sirf jab CEO saaf bole ki live karo. id get_ad_media ke drafts se.',
    async prepare({ id }) {
      const d = await meta.readDraft(String(id));
      return { payload: { id: d.id, name: d.name, daily: d.daily, account: d.account, set: d.set, ad: d.ad }, summary: `LIVE karna: ${d.name}, ₹${d.daily}/din (sab ads ka total ₹${d.total}/din). Asli kharcha shuru hoga.`, speech: `"${d.name}" को लाइव करना है। रोज़ ${rs(d.daily)} का असली खर्च शुरू हो जाएगा।` };
    },
    async run(p) { await meta.publishDraft(p); return `"${p.name}" लाइव हो गया है। मेटा की जांच के बाद दिखना शुरू होगा।`; },
  },
  create_call: {
    who: 'pratham', label: 'Nayi call daalna', required: ['clientName', 'phone', 'address', 'tech', 'type'],
    schema: { clientName: 'string', phone: 'string', address: 'string', tech: 'string', type: 'string', price: 'number', slot: 'string', notes: 'string', company: ['CHIMNEY_SOLUTIONS', 'TKS'] },
    desc: 'CRM mein nayi service call banao aur technician ko do. company CHIMNEY_SOLUTIONS ho to customer ko WhatsApp bhi jata hai.',
    async prepare(a) {
      const phone = String(a.phone ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
      if (!/^[6-9]\d{9}$/.test(phone)) throw new Error('Phone number 10 ank ka hona chahiye');
      const t = await techBy(a.tech), company = a.company === 'TKS' ? 'TKS' : 'CHIMNEY_SOLUTIONS', price = Math.max(0, Number(a.price) || 0);
      const payload = { clientName: str(a.clientName, 'Naam', 80), phone, address: str(a.address, 'Address'), techId: t.id, chooseCall: company, type: str(a.type, 'Service', 100), price, timeZone: String(a.slot ?? '').slice(0, 60), notes: String(a.notes ?? '').slice(0, 500) };
      return { payload, summary: `Nayi call: ${payload.clientName}, ${phone}, ${payload.address} | ${payload.type} ₹${price} | ${t.name} | ${company}${company === 'TKS' ? '' : ' (customer ko WhatsApp jayega)'}`,
        speech: `${payload.clientName} की नई कॉल ${t.name} को देनी है, नंबर ${phone.split('').join(' ')}।${company === 'TKS' ? '' : ' ग्राहक को व्हाट्सऐप भी जाएगा।'}` };
    },
    async run(p) { const r = await crm('assign_new_call', p); return `कॉल दर्ज हो गई। ${pushLine(r.techName, r.notifiedDevices)}`; },
  },
  reassign_call: {
    who: 'pratham', label: 'Call dusre technician ko dena', schema: { callId: 'string', tech: 'string' }, required: ['callId', 'tech'],
    desc: 'Khuli call dusre technician ko do aur usko notification bhejo.',
    async prepare({ callId, tech }) {
      const [c, t] = await Promise.all([callBy(callId), techBy(tech)]);
      if (!['Pending', 'In Process'].includes(c.status)) throw new Error(`Call ${c.status} hai, khuli nahi`);
      if (c.techName === t.name) throw new Error(`Call pehle se ${t.name} ke paas hai`);
      return { payload: { callId: c._id, techId: t.id, tech: t.name, from: c.techName, client: c.clientName, address: c.address, type: c.type }, summary: `${c.clientName} (${c.address}): ${c.techName} → ${t.name}`, speech: `${c.clientName} की कॉल ${c.techName} से लेकर ${t.name} को देनी है।` };
    },
    async run(p) {
      const c = await callBy(p.callId);
      if (c.techName !== p.from || !['Pending', 'In Process'].includes(c.status)) throw new Error(`Call is beech badal gayi (${c.techName}, ${c.status}), isliye roka`);
      await crm('reassign_call_technician', { callId: p.callId, newTech: p.techId });
      const sent = await push({ id: p.techId }, `Nayi call: ${p.client}`, `${p.type} • ${p.address}`).catch(() => 0); // CRM ka reassign khud push nahi bhejta
      return `कॉल अब ${p.tech} के पास है। ${pushLine(p.tech, sent)}`;
    },
  },
  update_call: {
    who: 'pratham', label: 'Call ka status / rate badalna', required: ['callId'],
    schema: { callId: 'string', status: ['Pending', 'In Process', 'Closed', 'Canceled'], price: 'number', slot: 'string' },
    desc: 'Call ka status, price ya samay (slot) badlo.',
    async prepare(a) {
      const c = await callBy(a.callId), change = {}, parts = [], hi = [];
      if (a.status) { if (!statusHi[a.status]) throw new Error('status galat hai'); change.status = a.status; parts.push(`status ${c.status} → ${a.status}`); hi.push(`स्टेटस ${statusHi[a.status]}`); }
      if (a.price != null) { const n = Number(a.price); if (!(n >= 0)) throw new Error('price galat hai'); change.price = n; parts.push(`rate ₹${c.price} → ₹${n}`); hi.push(`रेट ${rs(n)}`); }
      if (a.slot) { change.timeZone = str(a.slot, 'Samay', 60); parts.push(`samay ${change.timeZone}`); hi.push(`समय ${change.timeZone}`); }
      if (!parts.length) throw new Error('Kya badalna hai ye nahi bataya');
      return { payload: { callId: c._id, change, was: c.status, client: c.clientName }, summary: `${c.clientName} (${c.address}): ${parts.join(', ')}`, speech: `${c.clientName} की कॉल में ${hi.join(' और ')} करना है।` };
    },
    async run(p) {
      const c = await callBy(p.callId);
      if (c.status !== p.was) throw new Error(`Call ka status is beech ${c.status} ho gaya, isliye roka`);
      await crm('update_call', { callId: p.callId, ...p.change });
      return `${p.client} की कॉल अपडेट हो गई।`;
    },
  },
  notify_technician: {
    who: 'pratham', label: 'Technician ko message', schema: { tech: 'string', message: 'string' }, required: ['tech', 'message'],
    desc: 'Technician ke CRM app par notification bhejo.',
    async prepare({ tech, message }) {
      const t = await techBy(tech), m = str(message, 'Message', 400);
      return { payload: { tech: t, message: m }, summary: `${t.name} ko notification: "${m}"`, speech: `${t.name} को ये मैसेज भेजना है: ${m}` };
    },
    async run(p) { return pushLine(p.tech.name, await push(p.tech, 'Office se message', p.message)); },
  },
  send_routes: {
    who: 'pratham', label: 'Aaj ke route bhejna', schema: {}, required: [],
    desc: 'Har technician ko uski taaza calls ka order wala route notification par bhejo.',
    async prepare() {
      const s = await refresh();
      if (s.connections.crm !== 'live') throw new Error('CRM live nahi hai, purana route nahi bhejenge');
      const { technicians } = await crm('list_technicians');
      const routes = s.crm.routes.routes.map((r) => ({
        tech: { id: technicians.find((t) => t.username === r.tech)?.id, name: r.tech },
        text: [...r.stops.map((c, i) => `${i + 1}. ${c.area}`), ...r.unclear.map(() => '? pata adhoora, customer ko phone karein')].join(', '),
      })).filter((r) => r.tech.id);
      if (!routes.length) throw new Error('Bhejne ke liye koi taaza call nahi hai');
      return { payload: { routes }, summary: routes.map((r) => `${r.tech.name}: ${r.text}`).join('\n'), speech: `${routes.length} टेक्नीशियन को आज का रूट भेजना है: ${routes.map((r) => r.tech.name).join(', ')}।` };
    },
    async run(p) {
      const ok = [], no = [];
      for (const r of p.routes) ((await push(r.tech, 'Aaj ka route', r.text).catch(() => 0)) ? ok : no).push(r.tech.name);
      return [ok.length ? `रूट पहुंच गया: ${ok.join(', ')}।` : null, no.length ? `इनके फ़ोन पर नहीं पहुंचा: ${no.join(', ')}। इन्हें फ़ोन कर लीजिए।` : null].filter(Boolean).join(' ');
    },
  },
};

export const autoTypes = () => kvGet('auto')?.value ?? [];
export function setAuto(type, on) {
  if (!ACTIONS[type]) throw new Error('Unknown action');
  if (ACTIONS[type].always) throw new Error('Is kaam mein asli kharcha shuru hota hai, har baar aapki haan lagegi');
  const s = new Set(autoTypes());
  if (on) s.add(type); else s.delete(type);
  kvSet('auto', [...s]);
  log('prerna', `"${ACTIONS[type].label}" ab ${on ? 'bina pooche chalega' : 'poochkar chalega'}`);
}
const view = (r) => ({ id: r.id, at: r.at, who: r.who, type: r.type, label: ACTIONS[r.type]?.label, summary: r.summary, speech: r.speech, status: r.status, result: r.result });
export const pending = () => all("SELECT * FROM approvals WHERE status = 'pending' ORDER BY id").map(view);

export async function propose(type, input) {
  const a = ACTIONS[type];
  if (!a) throw new Error('Ye kaam available nahi hai');
  const { payload, summary, speech } = await a.prepare(input ?? {});
  const dup = get("SELECT * FROM approvals WHERE status = 'pending' AND type = ? AND payload = ?", type, JSON.stringify(payload));
  if (dup) return { status: 'pending', approval: view(dup) };
  const { lastInsertRowid } = run('INSERT INTO approvals (at, who, type, payload, summary, speech) VALUES (?,?,?,?,?,?)', new Date().toISOString(), a.who, type, JSON.stringify(payload), summary, speech);
  const id = Number(lastInsertRowid);
  if (autoTypes().includes(type)) return { status: 'executed', approval: await decide(id, true) };
  log(a.who, `Manzoori chahiye: ${summary}`);
  emit('approvals', pending());
  return { status: 'pending', approval: view(get('SELECT * FROM approvals WHERE id = ?', id)) };
}

export async function decide(id, yes) {
  const row = get('SELECT * FROM approvals WHERE id = ?', id);
  if (!row) throw new Error('Manzoori nahi mili');
  if (yes && Date.now() - Date.parse(row.at) > 12 * 3600_000) yes = false; // purani manzoori par kaam nahi
  // Atomic: do baar "haan" se kaam do baar nahi chalega
  const claimed = run("UPDATE approvals SET status = ?, decided_at = ? WHERE id = ? AND status = 'pending'", yes ? 'running' : 'rejected', new Date().toISOString(), id);
  if (!claimed.changes) throw new Error('Is par faisla pehle ho chuka hai');
  if (yes && ACTIONS[row.type].slow?.()) { // minute bhar ka kaam: CEO ko roko mat, peeche karo, nateeja agli baar batao
    finish(row, true, true).catch((e) => console.error('[kaam]', e.message));
    return { ...view(row), status: 'running', result: 'ठीक है सर, अभी करता हूं। एक-दो मिनट लगेंगे।' };
  }
  return finish(row, yes);
}
async function finish(row, yes, later = false) {
  const id = row.id; let status = 'rejected', result = 'ठीक है सर, ये काम नहीं करेंगे।';
  if (yes) {
    try { result = await ACTIONS[row.type].run(JSON.parse(row.payload)); status = 'done'; }
    catch (e) { status = 'failed'; result = `काम पूरा होने की पुष्टि नहीं हुई। ${e.message}`; }
  }
  run('UPDATE approvals SET status = ?, result = ? WHERE id = ?', status, result, id);
  log(row.who, `${status === 'done' ? 'Ho gaya' : status === 'failed' ? 'FAIL' : 'Mana kiya'}: ${row.summary}`);
  const task = get('SELECT id, title FROM tasks WHERE approval = ?', id);
  if (task) run('UPDATE tasks SET status = ?, done = ?, result = ? WHERE id = ?', status === 'done' ? 'done' : status === 'failed' ? 'failed' : 'rejected', status === 'failed' ? 0 : 1, result, task.id);
  if (later) { // told = 0: bulane par karmchari khud nateeja batata hai
    if (task) run('UPDATE tasks SET told = 0, giver = ? WHERE id = ?', row.who, task.id);
    else run("INSERT INTO tasks (title, owner, at, status, done, result, giver, told) VALUES (?,?,?,?,?,?,?,0)", ACTIONS[row.type].label, row.who, new Date().toISOString(), status, status === 'done' ? 1 : 0, result, row.who);
    emit('tasks', {}); emit('news', { who: row.who, title: ACTIONS[row.type].label, status });
  }
  emit('approvals', pending()); if (task) emit('tasks', {});
  if (yes) refresh().then(() => emit('snapshot', snapshot()), () => {});
  return view(get('SELECT * FROM approvals WHERE id = ?', id));
}
/** Server band hone par adhoore reh gaye kaam: dobara khud se nahi chalate. */
export function recover() {
  run("UPDATE approvals SET status = 'failed', result = 'सर्वर बीच में बंद हुआ, कृपया जांच लें कि काम हुआ या नहीं।' WHERE status = 'running'");
}
