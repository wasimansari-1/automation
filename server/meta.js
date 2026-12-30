import { config } from './config.js';
import { claudeMeta, idOf, metaCalls, problems } from './metacall.js';
import { kvGet, kvSet } from './db.js';

export const metaReady = () => Boolean(config.meta.token && config.meta.account);
const CHAT = 'onsite_conversion.messaging_conversation_started_7d';
const LEADS = ['onsite_conversion.lead_grouped', 'lead'];

async function graph(path, params = {}, method = 'GET') {
  if (!metaReady()) throw new Error('Meta Ads connected nahi hai (META_ACCESS_TOKEN / META_AD_ACCOUNT_ID .env mein bharein)');
  const url = new URL(path.startsWith('https://') ? path : `https://graph.facebook.com/${config.meta.version}/${path}`);
  if (url.hostname !== 'graph.facebook.com') throw new Error('Meta URL galat hai');
  const body = new URLSearchParams(params);
  if (method === 'GET') for (const [k, v] of body) url.searchParams.set(k, v);
  const res = await fetch(url, { method, headers: { authorization: `Bearer ${config.meta.token}` }, body: method === 'GET' ? undefined : body, signal: AbortSignal.timeout(30_000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Meta: ${json.error?.error_user_msg || json.error?.message || res.status}`);
  return json;
}
async function pages(path, params) {
  const out = [];
  let r = await graph(path, { limit: 200, ...params });
  for (let i = 0; ; i++) {
    out.push(...r.data);
    if (!r.paging?.next) return out;
    if (i >= 20) throw new Error('Meta: bahut zyada records, poora total nahi nikla');
    const next = new URL(r.paging.next);
    next.searchParams.delete('access_token');
    r = await graph(next.href);
  }
}

const rupees = (minor) => (minor == null ? null : Number(minor) / 100);
export function parseInsight(r = {}) {
  const act = (t) => Number(r.actions?.find((a) => a.action_type === t)?.value ?? 0);
  const spend = Number(r.spend ?? 0), chats = act(CHAT), forms = LEADS.map(act).find(Boolean) ?? 0, results = chats || forms;
  return { spend, impressions: Number(r.impressions ?? 0), clicks: Number(r.clicks ?? 0), ctr: +Number(r.ctr ?? 0).toFixed(2), chats, forms, costPerResult: results ? +(spend / results).toFixed(2) : null };
}
export async function insights(date_preset, level = 'account') {
  const rows = await pages(`act_${config.meta.account}/insights`, { level, date_preset, fields: `${level === 'account' ? '' : 'campaign_id,campaign_name,'}spend,impressions,clicks,ctr,actions` });
  return rows.map((r) => ({ id: r.campaign_id, name: r.campaign_name, ...parseInsight(r) }));
}
let seen = null; // Claude ke raaste ka dhaancha, thodi der yaad
const money = (v) => Number(v?.value ?? v) || null, LEVEL = { campaign: 'campaign', adset: 'ad_set' };
async function claudeStructure() {
  if (seen && Date.now() - seen.at < 45_000) return seen.s;
  const f = ['id', 'name', 'status', 'daily_budget', 'lifetime_budget'], acc = config.metaAccounts;
  const out = await metaCalls(acc.flatMap((a) => [{ tool: 'ads_get_ad_entities', input: { ad_account_id: a, level: 'campaign', fields: f, limit: 300 } }, { tool: 'ads_get_ad_entities', input: { ad_account_id: a, level: 'adset', fields: [...f, 'campaign_id'], limit: 300 } }]));
  const rows = (kind) => out.flatMap((r, i) => { if ((i % 2 ? 'adset' : 'campaign') !== kind) return []; if (!Array.isArray(r.ad_entities) || r.pagination?.next_cursor) throw new Error('Meta ka poora hisaab nahi aaya'); return r.ad_entities.map((o) => ({ kind, account: acc[i >> 1], id: String(o.id), name: o.name, status: o.status, campaignId: o.campaign_id ? String(o.campaign_id) : null, daily: money(o.daily_budget), lifetime: money(o.lifetime_budget) })); });
  const s = { campaigns: rows('campaign'), adsets: rows('adset') }; seen = { at: Date.now(), s }; return s;
}
let blocked = false; // office ka apna Meta token band: kaam Claude ke raaste se, thoda dheere
export const slowMeta = () => claudeMeta() && (blocked || !metaReady());
export async function structure() {
  try { const s = await tokenStructure(); blocked = false; return s; } catch (e) { if (!claudeMeta()) throw e; blocked = true; return claudeStructure(); }
}
async function tokenStructure() {
  const f = 'id,name,status,effective_status,daily_budget,lifetime_budget';
  const [campaigns, adsets] = await Promise.all([
    pages(`act_${config.meta.account}/campaigns`, { fields: `${f},objective` }),
    pages(`act_${config.meta.account}/adsets`, { fields: `${f},campaign_id` }),
  ]);
  const clean = (kind) => (o) => ({ kind, id: o.id, name: o.name, status: o.status, campaignId: o.campaign_id ?? null, daily: rupees(o.daily_budget) || null, lifetime: rupees(o.lifetime_budget) || null });
  return { campaigns: campaigns.map(clean('campaign')), adsets: adsets.map(clean('adset')) };
}

/** Badlaav ke baad sab chalu ads ka roz ka total budget. Budget campaign par hai to adset ka nahi ginte. */
export function dailyTotal({ campaigns, adsets }, change = null) {
  const ap = (o) => (change && o.id === change.id ? { ...o, ...change } : o);
  let sum = 0;
  for (const c of campaigns.map(ap)) {
    if (c.status !== 'ACTIVE') continue;
    const own = c.daily || c.lifetime;
    const live = own ? [c] : adsets.map(ap).filter((a) => a.campaignId === c.id && a.status === 'ACTIVE');
    for (const o of live) {
      if (o.lifetime && !o.daily) throw new Error(`"${o.name}" lifetime budget par chal raha hai, uska daily limit check nahi ho sakta. Ye badlaav Ads Manager se karein.`);
      sum += o.daily || 0;
    }
  }
  return Math.round(sum * 100) / 100;
}
export function checkCap(s, change, cap = config.meta.maxDaily) {
  const after = dailyTotal(s, change);
  if (after > cap) throw new Error(`Is badlaav se roz ka total ad budget ₹${after} ho jayega, jo limit ₹${cap} se zyada hai. Limit .env ke MAX_DAILY_AD_BUDGET se badalti hai.`);
  return after;
}
export async function findObject(id) {
  const s = await structure();
  const o = [...s.campaigns, ...s.adsets].find((x) => x.id === String(id));
  if (!o) throw new Error(`Ad object ${id} is account mein nahi mila`);
  return { s, o };
}
const nap = (ms) => new Promise((f) => setTimeout(f, ms)), draftOf = async (account, ids) => (await metaCalls([{ tool: 'ads_get_ad_entities', input: { ad_account_id: account, object_state: 'draft', object_ids: ids } }]))[0];
/** Badlaav Meta par sach mein dikhe tabhi "ho gaya". */
async function seenLive(id, good, what) {
  for (let i = 0; i < 5; i++) { if (i) await nap(8000); seen = null; const { o } = await findObject(id); if (good(o)) return o; }
  throw new Error(`Meta par ${what} abhi nahi dikha. Ads Manager mein check karein.`);
}
async function claudeChange(o, fields) {
  const d = await draftOf(o.account, [o.id]); // CEO ka Ads Manager mein adhoora badlaav saath mein live na ho jaye
  if (!Array.isArray(d.ad_drafts) || d.ad_drafts.length) throw new Error('Ads Manager mein is ad ka ek adhoora badlaav pada hai. Pehle use publish ya discard karein.');
  const base = { ad_account_id: o.account, entity_id: o.id, entity_type: LEVEL[o.kind] };
  const [r] = await metaCalls([{ tool: 'ads_update_entity', input: { ...base, fields: JSON.stringify(fields), hide_ui: true } }]);
  if (/"is_draft":\s*true/.test(JSON.stringify(r).replaceAll('\\"', '"'))) await metaCalls([{ tool: 'ads_activate_entity', input: { ...base, object_ids: [o.id] } }]);
}
export async function setBudget(id, amount) {
  const was = (await findObject(id)).o;
  if (was.account) { await claudeChange(was, { daily_budget: Math.round(amount * 100) }); return seenLive(id, (o) => o.daily === amount, 'naya budget'); }
  await graph(id, { daily_budget: Math.round(amount * 100) }, 'POST');
  const { o } = await findObject(id);
  if (o.daily !== amount) throw new Error(`Meta ne budget ₹${o.daily} dikhaya, ₹${amount} nahi. Ads Manager mein check karein.`);
  return o;
}
export async function setStatus(id, status) {
  const was = (await findObject(id)).o;
  if (was.account) {
    const base = { ad_account_id: was.account, entity_id: was.id, entity_type: LEVEL[was.kind] };
    if (status === 'PAUSED') await metaCalls([{ tool: 'ads_update_entity', input: { ...base, fields: '{"status":"PAUSED"}', hide_ui: true } }]);
    else { const d = await draftOf(was.account, [was.id]); if (!Array.isArray(d.ad_drafts) || d.ad_drafts.length) throw new Error('Ads Manager mein is ad ka ek adhoora badlaav pada hai. Pehle use publish ya discard karein.'); await metaCalls([{ tool: 'ads_activate_entity', input: base }]); }
    return seenLive(id, (o) => o.status === status, 'badlaav');
  }
  await graph(id, { status }, 'POST');
  const { o } = await findObject(id);
  if (o.status !== status) throw new Error(`Meta ne status ${o.status} dikhaya, ${status} nahi. Ads Manager mein check karein.`);
  return o;
}
export async function copyCampaign(id) {
  if ((await findObject(id)).o.account) throw new Error('Copy is raaste se nahi banti. Uski video lekar naya campaign banao (propose_create_campaign).');
  const r = await graph(`${id}/copies`, { deep_copy: 'true', status_option: 'PAUSED' }, 'POST');
  return { id: r.copied_campaign_id };
}
export async function fetchAds() {
  const [today, yesterday, month, last30, s] = await Promise.all([insights('today'), insights('yesterday'), insights('this_month'), insights('last_30d', 'campaign'), structure()]);
  const active = s.campaigns.filter((c) => c.status === 'ACTIVE');
  let dailyBudget = null;
  try { dailyBudget = dailyTotal(s); } catch { /* lifetime budget: total nahi bata sakte */ }
  return { today: today[0] ?? parseInsight(), yesterday: yesterday[0] ?? parseInsight(), month: month[0] ?? parseInsight(), campaigns: last30.sort((a, b) => b.spend - a.spend),
    active: active.map((c) => ({ id: c.id, name: c.name, daily: c.daily })), dailyBudget };
}

// ---------- Naya campaign. Meta mein pehle draft banta hai: kharcha tab tak nahi jab tak CEO live karne ko na bole. ----------
const media = (c) => { const o = c.object_story_spec ?? {}, v = o.video_data ?? {}, l = o.link_data ?? {}; return { page: c.page_id ?? o.page_id, insta: c.instagram_user_id ?? o.instagram_user_id, video: v.video_id ?? c.video_id ?? null, image: v.image_hash ?? l.image_hash ?? c.image_hash ?? null }; };
/** Pehle chal chuke ads ki photo / video, unke 30 din ke nateeje ke saath. */
export async function adMedia() {
  const old = kvGet('meta.media'); if (old && Date.now() - Date.parse(old.at) < 6 * 3600_000) return old.value;
  const a = config.metaFundAccount;
  const [ads] = await metaCalls([{ tool: 'ads_get_ad_entities', input: { ad_account_id: a, level: 'ad', date_preset: 'last_30d', limit: 40, fields: ['id', 'name', 'creative_id', 'effective_status', 'results', 'cost_per_result', 'amount_spent'] } }]);
  const rows = (ads.ad_entities ?? []).filter((x) => x.creative_id); if (!rows.length) throw new Error('Is account mein koi purana ad nahi mila jiski photo ya video le sakein');
  const [cr] = await metaCalls([{ tool: 'ads_get_creatives', input: { creative_ids: rows.map((x) => String(x.creative_id)), fields: ['name', 'body', 'title', 'image_hash', 'video_id', 'page_id', 'instagram_user_id', 'object_story_spec'] } }]);
  const list = rows.map((r) => { const c = cr.ad_creatives?.find((x) => String(x.id) === String(r.creative_id)); return c && { creative_id: String(c.id), ad: r.name, status: r.effective_status, spend: money(r.amount_spent), chats: Number(r.results?.values?.[0]?.value) || 0, perChat: money(r.cost_per_result), title: c.title, text: c.body, ...media(c) }; }).filter((x) => x && x.page && (x.video || x.image));
  kvSet('meta.media', list); return list;
}
export const drafts = () => kvGet('meta.drafts')?.value ?? {};
export async function createCampaign(p) {
  const a = p.account, stop = (step, r) => { throw new Error(`${step} nahi bana: ${problems(r) || JSON.stringify(r).slice(0, 200)}. Jo hissa bana wo draft mein hai, kharcha nahi hoga.`); };
  const one = async (tool, input) => (await metaCalls([{ tool, input: { ad_account_id: a, ...input } }]))[0];
  let r = await one('ads_create_campaign', { campaign_name: p.name, objective: 'OUTCOME_LEADS', buying_type: 'AUCTION', campaign_daily_budget: Math.round(p.daily * 100), special_ad_categories: '[]', hide_ui: true });
  const id = idOf(r, 'campaign_id', 'id') ?? stop('Campaign', r);
  kvSet('meta.drafts', { ...drafts(), [id]: { name: p.name, daily: p.daily, account: a } });
  r = await one('ads_create_ad_set', { campaign_id: id, ad_set_name: `${p.name} | ${p.areas}`.slice(0, 120), billing_event: 'IMPRESSIONS', optimization_goal: 'CONVERSATIONS', destination_type: 'WHATSAPP', promoted_object: JSON.stringify({ page_id: p.media.page }), targeting: JSON.stringify(p.targeting), hide_ui: true });
  const set = idOf(r, 'ad_set_id', 'adset_id') ?? stop('Area aur audience', r); let bad = problems(r);
  r = await one('ads_create_creative', { name: p.name, page_id: p.media.page, ...(p.media.insta ? { instagram_user_id: p.media.insta } : {}), ...(p.media.video ? { video_id: p.media.video } : {}), ...(p.media.image ? { image_hash: p.media.image } : {}), primary_texts: p.texts, headlines: p.headlines, call_to_action_type: 'WHATSAPP_MESSAGE', link_url: 'https://api.whatsapp.com/send' });
  const cr = idOf(r, 'creative_id', 'ad_creative_id', 'id') ?? stop('Ad ki tasveer aur likhawat', r);
  r = await one('ads_create_ads', { ads: [{ ad_set_id: set, ad_name: p.headlines[0].slice(0, 80), creative: JSON.stringify({ creative_id: cr }) }] });
  const ad = idOf(r, 'ad_id') ?? stop('Ad', r); bad ||= problems(r);
  kvSet('meta.drafts', { ...drafts(), [id]: { name: p.name, daily: p.daily, account: a, set, ad } });
  const d = await draftOf(a, [id]), t = JSON.stringify(d); if (![id, set, ad].every((x) => t.includes(x))) throw new Error('Draft Meta par poora nahi dikha. Ads Manager mein check karein.');
  if (draftBudget(d, id) !== p.daily) throw new Error('Draft mein budget wahi nahi dikha jo tay hua tha. Live mat karna, Ads Manager mein dekhein.');
  return { id, warn: bad };
}
/** Draft mein likha roz ka budget (rupaye). Na padha jaye to null. */
export function draftBudget(d, id) {
  const all = []; (function walk(x) { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (String(x.ad_object_id) === id) all.push(x); Object.values(x).forEach(walk); } })(d.ad_drafts);
  for (const x of all) { const v = x.values?.daily_budget?.new; if (v != null && Number(v) > 0) return Number(v) / 100; } return null;
}
export async function readDraft(id) {
  const k = drafts()[id]; if (!k?.ad) throw new Error('Ye draft office ka banaya hua nahi hai ya adhoora hai. Ads Manager se live karein.');
  const d = await draftOf(k.account, [id]), daily = draftBudget(d, id); if (!daily) throw new Error('Draft nahi mila ya uska budget nahi padha gaya. Ads Manager mein dekhein.');
  const s = await structure(), total = Math.round((dailyTotal(s) + daily) * 100) / 100;
  if (total > config.meta.maxDaily) throw new Error(`Ise live karne se roz ka total ₹${total} ho jayega, limit ₹${config.meta.maxDaily} hai.`);
  return { ...k, id, daily, total };
}
export async function publishDraft(p) {
  const now = await readDraft(p.id); if (now.daily !== p.daily) throw new Error(`Draft ka budget is beech ₹${now.daily} ho gaya, isliye roka.`);
  const act = (entity_id, entity_type, more = {}) => metaCalls([{ tool: 'ads_activate_entity', input: { ad_account_id: p.account, entity_id, entity_type, ...more } }]);
  await act(p.id, 'campaign', { object_ids: [p.id, p.set, p.ad], publish_as_active: true });
  const read = async () => (await metaCalls([['campaign', p.id], ['adset', p.set], ['ad', p.ad]].map(([level, x]) => ({ tool: 'ads_get_ad_entities', input: { ad_account_id: p.account, level, object_ids: [x], fields: ['id', 'name', 'status', 'effective_status'] } })))).map((r) => r.ad_entities?.[0]?.status);
  const woke = new Set();
  for (let i = 0; i < 6; i++) {
    await nap(10_000); const st = await read(); seen = null;
    if (st.every((x) => x === 'ACTIVE')) return;
    if (st.every(Boolean)) for (const [n, x, t] of [[0, p.id, 'campaign'], [1, p.set, 'ad_set'], [2, p.ad, 'ad']]) if (st[n] === 'PAUSED' && !woke.has(x)) { woke.add(x); await act(x, t); }
  }
  throw new Error('Publish bheja, par Meta par abhi poora chalu nahi dikha. 10 minute baad Ads Manager mein dekhein.');
}
