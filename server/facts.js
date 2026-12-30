import { config } from './config.js';
import { all, kvGet, kvSet } from './db.js';
import { crmReady, fetchRaw } from './crm.js';
import { fetchAds, metaReady } from './meta.js';
import { ageDays, daysInMonth, istDay, monthStart } from './time.js';
import { km, locate, orderStops } from './geo.js';
import { emit, log, watching, working } from './bus.js';
import { planOn } from './plan.js';
import { casting, localReady, voiceError } from './tts.js';

const STALE_DAYS = 7;
const total = (rows = [], k = 'n') => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
const first = (rows) => rows?.[0]?.n ?? 0;

/** Raw CRM data -> office ke numbers. Pure function: yahin saari ginti hoti hai, AI nahi karta. */
export function computeCrm(raw, now = Date.now()) {
  const win = (w) => ({
    received: total(raw.calls[`received_${w}`]), closed: total(raw.calls[`closed_${w}`]),
    closedValue: total(raw.calls[`closed_${w}`], 'value'), canceled: total(raw.calls[`canceled_${w}`]),
    online: total(raw.payments[w], 'online'), cash: total(raw.payments[w], 'cash'),
    collection: total(raw.payments[w], 'online') + total(raw.payments[w], 'cash'),
  });
  const known = new Map(raw.techs.map((t) => [t.username.toLowerCase(), t]));
  const open = raw.open.map((c) => {
    const age = ageDays(c.createdAt, now), geo = locate(c.address);
    return { id: c._id, address: c.address, area: geo?.area ?? null, geo, type: c.type, price: Number(c.price) || 0, tech: c.techName,
      slot: c.timeZone || '', status: c.status, age, stale: age >= STALE_DAYS, orphan: !known.has(String(c.techName).toLowerCase()) };
  });
  const month = win('month');
  const techs = raw.techs.map((t) => {
    const by = (rows) => rows?.find((r) => r._id === t.username);
    const pay = by(raw.payments.month);
    return { name: t.username, open: open.filter((c) => c.tech === t.username).length, closed: by(raw.calls.closed_month)?.n ?? 0,
      canceled: by(raw.calls.canceled_month)?.n ?? 0, collection: (pay?.online ?? 0) + (pay?.cash ?? 0) };
  }).sort((a, b) => b.collection - a.collection);
  return {
    day: raw.day, today: win('today'), yesterday: win('yesterday'), month, open, techs,
    routes: planRoutes(open, raw.techs.map((t) => t.username)),
    cancelAlert: worstCanceler(techs),
    unpaid: { n: total(raw.unpaid), value: total(raw.unpaid, 'value'), byTech: raw.unpaid.map((r) => ({ name: r._id, n: r.n, value: r.value })) },
    quality: { checked: first(raw.quality.total), badPhone: first(raw.quality.badPhone), shortAddress: first(raw.quality.shortAddress),
      zeroPrice: first(raw.quality.zeroPrice), openDuplicates: first(raw.quality.openDuplicates), repeatCustomers: first(raw.quality.repeatCustomers),
      orphans: open.filter((c) => c.orphan).length, stale: open.filter((c) => c.stale).length },
  };
}

/** Jiska cancel rate team se kaafi zyada ho (kam se kam 20 calls par). Wajah pata karne ka ishaara, ilzaam nahi. */
function worstCanceler(techs) {
  const rate = (t) => t.canceled / (t.closed + t.canceled || 1);
  const team = rate({ closed: total(techs, 'closed'), canceled: total(techs, 'canceled') });
  const w = techs.filter((t) => t.closed + t.canceled >= 20).sort((a, b) => rate(b) - rate(a))[0];
  return w && rate(w) > team * 1.4 ? { name: w.name, canceled: w.canceled, of: w.closed + w.canceled, rate: Math.round(rate(w) * 100), team: Math.round(team * 100) } : null;
}

export function planRoutes(open, techNames) {
  const fresh = open.filter((c) => !c.stale);
  const routes = techNames.map((name) => {
    const mine = fresh.filter((c) => c.tech === name);
    const r = orderStops(mine.filter((c) => c.geo));
    return { tech: name, stops: r.stops, km: r.km, unclear: mine.filter((c) => !c.geo) };
  }).filter((r) => r.stops.length || r.unclear.length);
  // Koi aur technician kaafi paas ho to call badalne ka sujhav
  const swaps = [];
  for (const c of fresh.filter((x) => x.geo)) {
    const near = (name) => Math.min(...fresh.filter((o) => o.tech === name && o !== c && o.geo).map((o) => km(c.geo, o.geo)));
    const mine = near(c.tech);
    let best = null;
    for (const r of routes) if (r.tech !== c.tech) { const d = near(r.tech); if (!best || d < best.d) best = { tech: r.tech, d }; }
    if (best && best.d < 6 && mine - best.d > 8) swaps.push({ id: c.id, area: c.area, from: c.tech, to: best.tech, savesKm: Number.isFinite(mine) ? Math.round(mine - best.d) : null });
  }
  return { routes, swaps };
}

export function growth(crm, spend, target = config.target) {
  const d = Number(crm.day.slice(8)), dim = daysInMonth(crm.day), m = crm.month;
  const ticket = m.closed ? Math.round(m.closedValue / m.closed) : 0;
  const finished = m.closed + m.canceled;
  return {
    target, projected: Math.round((m.collection / d) * dim), percent: +((m.collection / target) * 100).toFixed(1), ticket,
    cancelRate: finished ? Math.round((m.canceled / finished) * 100) : 0,
    callsNeededPerDay: ticket ? Math.ceil(target / ticket / dim) : null, closedPerDay: +(m.closed / d).toFixed(1),
    canceledValue: ticket * m.canceled, adSpend: spend,
  };
}

export function expensesFor(day) {
  const rows = all('SELECT category, SUM(amount) amount FROM expenses WHERE voided = 0 AND day BETWEEN ? AND ? GROUP BY category', monthStart(day), day);
  const today = all('SELECT COALESCE(SUM(amount),0) a FROM expenses WHERE voided = 0 AND day = ?', day)[0].a;
  return { today, month: total(rows, 'amount'), byCategory: rows.map((r) => ({ ...r })) };
}

let state = { crmError: null, metaError: null };
export function snapshot() {
  const raw = kvGet('crm.raw'), ads = kvGet('meta.ads'), day = istDay();
  const crm = raw ? computeCrm(raw.value) : null;
  const expenses = expensesFor(day);
  const spend = ads?.value.month.spend ?? null;
  return {
    day, crm, crmAt: raw?.at ?? null, ads: ads?.value ?? null, adsAt: ads?.at ?? null, expenses,
    growth: crm ? growth(crm, spend) : null,
    connections: {
      crm: crmReady() ? (state.crmError ? 'error' : 'live') : 'off', crmError: state.crmError,
      meta: metaReady() ? (state.metaError ? 'error' : 'live') : 'off', metaError: state.metaError,
      claude: planOn() || config.claude.enabled ? 'live' : 'off', voice: config.eleven.key && casting().prerna ? 'eleven' : config.sarvam.key ? 'sarvam' : localReady() ? 'local' : 'browser', voiceError: voiceError(),
    },
  };
}

let inflight = null;
/** Baat karte waqt purana data na bolein: 90 second se purana ho to abhi laao. */
export async function live() {
  const old = (k) => Date.now() - Date.parse(kvGet(k)?.at ?? 0) > 90_000;
  if ((crmReady() && old('crm.raw')) || (metaReady() && old('meta.ads'))) await refresh();
  return snapshot();
}
/** Peeche se taaza karo, baat ko mat roko. */
export function refreshOld() { live().then(() => emit('snapshot', snapshot()), () => {}); }
setInterval(() => { if (watching()) refreshOld(); }, 100_000).unref();
export function refresh(reason = 'check') {
  return (inflight ??= doRefresh(reason).finally(() => { inflight = null; }));
}
async function doRefresh(reason) {
  const day = istDay(), jobs = [];
  if (crmReady()) {
    working('pratham', 'CRM check');
    jobs.push(fetchRaw(day).then((r) => { kvSet('crm.raw', r); state.crmError = null; }, (e) => {
      if (state.crmError !== e.message) log('pratham', `CRM check fail: ${e.message}`);
      state.crmError = e.message;
    }).finally(() => working('pratham', null)));
  }
  if (metaReady()) {
    working('wasim', 'Ads check');
    jobs.push(fetchAds().then((r) => { kvSet('meta.ads', r); state.metaError = null; }, (e) => {
      if (state.metaError !== e.message) log('wasim', `Meta check fail: ${e.message}`);
      state.metaError = e.message;
    }).finally(() => working('wasim', null)));
  }
  await Promise.all(jobs);
  if (reason !== 'check' && jobs.length) log('prerna', `Data refresh: ${reason}`);
  return snapshot();
}
