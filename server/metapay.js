// Meta mein paisa dalne ka QR: CEO ke apne Chrome mein (jahan Meta pehle se login hai) naya tab khulta hai, QR ki photo office ki screen par aati hai.
// Paisa sirf CEO dalta hai, apne phone se QR scan karke. Yahan se card ya UPI ID se payment kabhi nahi hoti.
import { config } from './config.js';
import { emit, log } from './bus.js';
import { openTab } from './chrome.js';
import { checkUpi, readQr } from './upi.js';

const START = (id) => (process.env.META_BILLING_URL || `https://adsmanager.facebook.com/adsmanager/billing_hub/payment_settings?payment_account_id=${id}&asset_id=`) + id;
const ALLOWED = (process.env.META_BILLING_HOSTS || 'facebook.com,meta.com').split(',');
const okHost = (u) => { try { const h = new URL(u).hostname; return ALLOWED.some((a) => h === a || h.endsWith(`.${a}`)); } catch { return false; } };
const LOGIN = /\/(login|loginpage|checkpoint|two_step_verification|two_factor)|\/login\.php/i, TWOFA = /\/security\/twofactor/i;
const CARD = /visa|master ?card|rupay|amex|american express|debit|credit card|••|\*{4}|ending in/i, UPI_ON = /(radio|option|checkbox|tab|menuitemradio|button)[^\n]*(upi|qr)[^\n]*\[(checked|selected|active|pressed)/i;
const MONEY = /pay|confirm|submit|make|next|continue|add (funds|money)|proceed|भुगतान|पेमेंट|जारी|आगे|पुष्टि|जोड़/i;

/** Kya is button ko dabana theek hai? Card se paisa katne ka zara bhi khatra ho to nahi. */
export function safeClick(name, seen) {
  if (/save|default|remove|delete|auto.?(pay|reload)|हटाएं/i.test(name)) return 'Card ya payment ki setting nahi badalni';
  const form = /\b(dialog|spinbutton|textbox)\b/.test(seen);
  if (MONEY.test(name) && form && CARD.test(seen) && !UPI_ON.test(seen)) return 'Page par card dikh raha hai aur UPI/QR chuna hua nahi hai. Pehle UPI ya QR chuno, warna card se paisa kat sakta hai';
  return null;
}

// Page par jo sach mein dikh raha hai: kya chuna hua hai, likha kya hai, aur QR jaisi chaukor tasveer kahan hai
const STATE = `(() => { const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; }, name = (e) => (e.getAttribute('aria-label') || (e.closest('label') || e.labels?.[0] || e).innerText || e.value || '').trim().slice(0, 60);
const on = [...document.querySelectorAll('input:checked,[aria-checked=true],[aria-selected=true],[aria-pressed=true]')].filter((e) => vis(e) || (e.closest('label') && vis(e.closest('label')))).map(name).filter(Boolean).slice(0, 10);
const form = [...document.querySelectorAll('[role=dialog],dialog[open]')].some(vis);
const qr = [...document.querySelectorAll('img,canvas,svg')].filter(vis).map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width >= 90 && r.width <= 700 && Math.abs(r.width - r.height) < r.width * 0.12).sort((a, b) => b.r.width - a.r.width).slice(0, 5);
const box = (q) => [q.r.left, q.r.top, q.r.right, q.r.bottom].map(Math.round), inView = (q) => q.r.top >= 0 && q.r.left >= 0 && q.r.bottom <= innerHeight && q.r.right <= innerWidth;
return JSON.stringify({ host: location.hostname, path: location.pathname, on, form, qr: qr.filter(inView).map(box), bahar: qr.length - qr.filter(inView).length, size: [innerWidth, innerHeight] }); })()`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const SCROLL = `(() => { const q = [...document.querySelectorAll('[role=dialog] img,[role=dialog] canvas,[role=dialog] svg,dialog img,dialog canvas,dialog svg,img,canvas')].filter((e) => { const r = e.getBoundingClientRect(); return r.width >= 90 && r.width <= 700 && Math.abs(r.width - r.height) < r.width * 0.12 && (r.top < 0 || r.bottom > innerHeight); })[0]; q?.scrollIntoView({ block: 'center' }); return String(Boolean(q)); })()`;
/** Page par sach mein padha ja sakne wala QR. Chaukor tasveer hona kaafi nahi: icon ya khaali dabba bhi chaukor hota hai. */
async function scan(tab) {
  const s = await state(tab), pad = 24;
  for (const q of s.qr) { const r = readQr(await tab.shot([Math.max(0, q[0] - pad), Math.max(0, q[1] - pad), Math.min(s.size[0], q[2] + pad), Math.min(s.size[1], q[3] + pad)])); if (r) return r; }
  const all = readQr(await tab.shot()); if (all) return all;
  if (s.bahar) await tab.run(SCROLL).catch(() => {});
  return null;
}

let job = null, shot = null; // ek waqt mein ek hi QR
export const qrShot = () => shot;
export const qrBusy = () => Boolean(job);
const state = async (tab) => { for (let i = 0; ; i++) { try { return await tab.run(STATE); } catch (e) { if (i >= 3) throw e; await wait(1500); } } }; // page badal raha ho to thoda ruko
/** Meta khud login ya 2FA maange to wo kadam CEO ka hai. Tab wahin khula rehta hai, hote hi kaam aage badhta hai. */
async function inside(tab, url, signal) {
  await tab.goto(url); await wait(2500);
  const end = Date.now() + 10 * 60_000; let told = '';
  while (!signal.aborted) {
    const s = await state(tab), need = TWOFA.test(s.path) ? 'twofactor' : LOGIN.test(s.path) ? 'login' : '';
    if (!need) { if (!okHost(`https://${s.host}`)) { if (Date.now() > end || !told) throw new Error('Meta ka page nahi khula'); } else { if (told) { await tab.hide(); emit('qr', { state: 'working' }); await tab.goto(url); await wait(2500); const n = await state(tab); if (LOGIN.test(n.path) || TWOFA.test(n.path)) { await wait(5000); continue; } } return; } }
    if (need && need !== told) { told = need; await tab.show(); emit('qr', { state: need }); log('wasim', need === 'login' ? 'Chrome mein Meta ka login khatam hai' : 'Meta ne two-factor (2FA) on karne ko kaha hai'); }
    if (Date.now() > end) throw Object.assign(new Error(told === 'twofactor' ? 'Meta mein two-factor abhi on nahi hua' : 'Meta mein login nahi hua'), { keep: true });
    await wait(4000);
  }
}

/** drive: Claude jo page dekh kar tools se aage badhta hai. */
export function getQr({ amount, account }, drive) {
  const id = String(account || config.metaFundAccount).replace(/^act_/, ''), rs = Math.round(Number(amount));
  if (!/^\d{6,20}$/.test(id)) throw new Error('Ad account ka number nahi pata');
  if (!(rs >= 1 && rs <= 50_000)) throw new Error('Kitne rupaye dalne hain, ye chahiye');
  job?.quit.abort(); shot = null;
  const me = (job = { quit: new AbortController() }), signal = me.quit.signal, info = { amount: rs, account: id };
  const tellCeo = (d) => { if (!signal.aborted) emit('qr', { ...info, ...d }); };
  tellCeo({ state: 'working' }); log('wasim', `Meta QR nikal raha hai: ₹${rs}, account ${id}`);
  (async () => {
    let tab = null, found = null, why = '', keep = false;
    try {
      tab = await openTab(); await inside(tab, START(id), signal); if (signal.aborted) return;
      let refs = '', seen = '';
      const look = async () => {
        if (signal.aborted) throw new Error('CEO ne band kar diya'); await wait(1200);
        const s = await state(tab); if (!okHost(`https://${s.host}`)) throw new Error('Meta se bahar ka page khul gaya');
        refs = await tab.read(); const text = (await tab.text().catch(() => '')) || 'card (page ka likha padha nahi gaya)';
        seen = `${s.form ? 'dialog\n' : ''}${s.on.map((n) => `radio "${n.replace(/\s+/g, ' ')}" [checked]`).join('\n')}\n${refs}\n${text}`; // safeClick isi ko dekhta hai
        return { page: s.path, chuna_hua: s.on, chaukor_tasveer_dikh_rahi: s.qr.length + s.bahar > 0, dabane_wali_cheezein: refs.slice(0, 9000), likha_hua: text };
      };
      const lineOf = (ref) => { const l = /^ref_\d+$/.test(ref) && refs.split('\n').find((x) => x.includes(`[${ref}]`)); if (!l) throw new Error('Ye ref abhi page par nahi hai, page_look karo'); return l; };
      await drive(info, {
        look,
        click: async ({ ref }) => { const l = lineOf(ref); await look(); if (lineOf(ref) !== l) throw new Error('Page badal gaya, page_look karo'); const no = safeClick(l, seen); if (no) throw new Error(no); await tab.click(ref); return look(); },
        amount: async ({ ref }) => { lineOf(ref); await tab.fill(ref, rs); return look(); }, // sirf CEO ki boli rakam likh sakta hai
        found: async () => { // QR banne mein kuch second lag sakte hain
          for (let i = 0; i < 6; i++) { if (signal.aborted) throw new Error('CEO ne band kar diya'); const r = await scan(tab); if (r) { const ok = checkUpi(r.data, rs); found = { ...r, ...ok }; return { ok: true }; } await wait(1500); }
          throw new Error('Page par padha ja sakne wala QR nahi hai. page_look karo aur QR code tak pahuncho'); },
        fail: async ({ reason }) => { why = String(reason).slice(0, 300); return { ok: true }; },
      });
      if (signal.aborted) return;
      if (!found) throw new Error(why || 'QR tak nahi pahunch paye');
      const ready = (q) => { shot = q.png; tellCeo({ state: 'ready', payee: q.payee, rakam: q.rakam, n: Date.now() }); };
      ready(found); log('wasim', `QR padh kar jaancha, screen par hai: ₹${found.rakam}, ${found.payee}, account ${id}`);
      // Payment hone tak page khula rehna chahiye. QR badle to naya bhi jaanch kar hi dikhta hai; hat jaye to purana turant hat jata hai.
      let last = found.data, gone = 0;
      for (let i = 0; i < 90 && !signal.aborted; i++) {
        await wait(6000); if (signal.aborted) break; const r = await scan(tab); if (signal.aborted) break;
        if (r) { gone = 0; if (r.data !== last) { ready({ ...r, ...checkUpi(r.data, rs) }); last = r.data; } }
        else if (++gone === 2) { last = ''; const pic = await tab.shot().catch(() => null); if (signal.aborted) break; shot = pic; tellCeo({ state: 'after', n: Date.now() }); }
        if (gone > 20) break;
      }
      tellCeo({ state: 'off' });
    } catch (e) {
      keep = Boolean(e.keep);
      if (!signal.aborted) { console.error('[qr]', e.message); shot = await tab?.shot().catch(() => null) ?? null; log('wasim', `QR nahi nikla: ${e.message}`); tellCeo({ state: 'failed', why: e.message.split('\n')[0].slice(0, 200), pic: Boolean(shot), n: Date.now() }); }
    } finally { if (keep) tab?.leave(); else await tab?.close(); if (job === me) job = null; }
  })();
  return info;
}
export function stopQr() { job?.quit.abort(); shot = null; emit('qr', { state: 'off' }); }
