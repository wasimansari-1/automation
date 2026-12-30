import { createRoot } from 'react-dom/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import '@fontsource/mukta/400.css'; import '@fontsource/mukta/600.css'; import '@fontsource/mukta/700.css';
import './style.css';
import { createOffice } from './scene.js';
import * as voice from './voice.js';

const api = async (path, body) => {
  const r = await fetch(`/api/${path}`, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Server se jawab nahi aaya'), { status: r.status });
  return j;
};
const inr = (n) => (n == null ? '-' : `₹${Math.round(n).toLocaleString('en-IN')}`);
const short = (n) => (n == null ? '-' : n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)}Cr` : `₹${+(n / 1e5).toFixed(2)}L`);
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const stamp = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** Itna suna ki team chup ho jaye: do shabd, ya rokne wala ek shabd. */
// Jawab ban raha ho aur CEO sirf awaz de ("हेलो हेलो"): banta hua jawab nahi rukta, bas "जी सर, देख रहा हूं"
const CALLING = (t) => /^((हेलो|हैलो|अरे|भाई|सुनो|हां|हाँ|क्या हुआ|जल्दी|बोलो|जी|hello|haan?|bhai|suno|bolo)[\s,।?!]*)+$/i.test(t.trim());
const STOP = (t) => (t.split(/\s+/).length > 1 && !NODDING(t)) || /^(रुको|रुकिए|रुक|बस|सुनो|सुनिए|चुप|नहीं|हां|हाँ|हेलो|हैलो|ruko|bas|suno|stop|hello|nahi|haan?)$/i.test(t) || /prerna|wasim|varun|pratham|saloni|प्रेरणा|वसीम|वरुण|प्रथम|सलोनी/i.test(t);
// Sunte hue insaan jo bolta hai ("हां", "अच्छा"): ye tokna nahi, team apni baat poori karti hai
const NODDING = (t) => /^((हां|हाँ|हम्म|हूं|अच्छा|ओके|ठीक|है|जी|सही|haan?|hmm+|ok(ay)?|accha|theek|hai|ji)[\s,।.?!]*)+$/i.test(t.trim());
/** Jawab tukdon mein aata hai: { say } bante hi, aakhir mein { end }. */
async function stream(path, body, onSay, signal) {
  const r = await fetch(`/api/${path}`, { signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error ?? 'Server se jawab nahi aaya'), { status: r.status });
  const rd = r.body.pipeThrough(new TextDecoderStream()).getReader(); let b = '', end = null;
  for (;;) { const { value, done } = await rd.read(); if (done) break; b += value; let i; while ((i = b.indexOf('\n')) >= 0) { const m = JSON.parse(b.slice(0, i)); b = b.slice(i + 1); if (m.say) onSay(m.say); if (m.end) end = m.end; } }
  if (!end || end.error) throw new Error(end?.error ?? 'Server se connection beech mein toota'); return end;
}

function Login({ onDone }) {
  useEffect(() => { for (const f of ['moves-m', 'moves-f', 'prerna', 'wasim', 'varun', 'pratham', 'saloni', 'vikrant']) { const l = document.createElement('link'); l.rel = 'prefetch'; l.href = `/people/${f}.glb`; l.as = 'fetch'; l.crossOrigin = 'anonymous'; document.head.append(l); } }, []); // password likhte-likhte team aa jati hai
  const [pw, setPw] = useState(''), [err, setErr] = useState('');
  return <form className="login" onSubmit={async (e) => { e.preventDefault(); try { await api('login', { password: pw }); onDone(); } catch (x) { setErr(x.message); } }}>
    <h1>Chimney Solutions</h1>
    <label>Password<input type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
    {err && <p className="err" role="alert">{err}</p>}<button className="go">Office kholein</button>
  </form>;
}

const Stat = ({ v, l, warn }) => <div className={warn ? 'stat warn' : 'stat'}><b>{v}</b><span>{l}</span></div>;

function Report({ s }) {
  const c = s.crm, g = s.growth, a = s.ads;
  return <>
    {!c && <p className="empty">CRM abhi connected nahi hai. .env mein CRM_MCP_URL aur CRM_MCP_KEY bharte hi yahan report aa jayegi.</p>}
    {c && <>
      <section><h3>Mahine ka lakshya</h3>
        <div className="goal"><b>{inr(c.month.collection)}</b><span>{g.percent}% of {short(g.target)}</span></div>
        <div className="bar"><i style={{ width: `${Math.max(0.8, Math.min(100, g.percent))}%` }} /></div>
        <p className="note">Is raftaar se {inr(g.projected)}. Lakshya ke liye roz {g.callsNeededPerDay ?? '-'} calls band karni hongi, abhi {g.closedPerDay} ho rahi hain (average {inr(g.ticket)}).</p>
      </section>
      <section><h3>Calls</h3><table><thead><tr><th /><th>Aaj</th><th>Kal</th><th>Mahina</th></tr></thead><tbody>
        {[['Nayi aayi', 'received'], ['Band hui', 'closed'], ['Cancel', 'canceled']].map(([l, k]) => <tr key={k}><th>{l}</th>{['today', 'yesterday', 'month'].map((w) => <td key={w}>{c[w][k]}</td>)}</tr>)}
        <tr><th>Collection</th>{['today', 'yesterday', 'month'].map((w) => <td key={w}>{inr(c[w].collection)}</td>)}</tr></tbody></table>
        <div className="stats"><Stat v={c.open.length} l="pending" /><Stat v={`${g.cancelRate}%`} l="cancel rate" warn={g.cancelRate >= 15} /><Stat v={inr(c.unpaid.value)} l={`${c.unpaid.n} calls ka payment darj nahi`} warn={c.unpaid.n > 0} /></div>
      </section>
      <section><h3>Technician, is mahine</h3><table><thead><tr><th>Naam</th><th>Band</th><th>Cancel</th><th>Baaki</th><th>Collection</th></tr></thead><tbody>
        {c.techs.map((t) => <tr key={t.name}><th>{t.name}</th><td>{t.closed}</td><td className={c.cancelAlert?.name === t.name ? 'bad' : ''}>{t.canceled}</td><td>{t.open}</td><td>{inr(t.collection)}</td></tr>)}</tbody></table></section>
    </>}
    {a && <section><h3>Meta Ads, 30 din</h3><table><thead><tr><th>Campaign</th><th>Kharcha</th><th>Enquiry</th><th>Ek ki keemat</th></tr></thead><tbody>
      {a.campaigns.filter((x) => x.spend > 0).map((x) => <tr key={x.id}><th>{a.active.some((y) => y.id === x.id) && <i className="on" title="Chalu" />}{x.name}</th><td>{inr(x.spend)}</td><td>{x.chats + x.forms}</td><td>{x.costPerResult ? `₹${x.costPerResult}` : '-'}</td></tr>)}</tbody></table>
      <p className="note">{a.dailyBudget != null && `Chalu ads ka roz ka budget ${inr(a.dailyBudget)}. `}{s.adsAt && `Data: ${stamp(s.adsAt)}`}</p></section>}
    {c && <p className="note">CRM data: {stamp(s.crmAt)}</p>}
  </>;
}

function Calls({ s, send }) {
  const c = s.crm; if (!c) return <p className="empty">CRM connect hone par calls yahan dikhengi.</p>;
  const old = c.open.filter((x) => x.stale), { routes, swaps } = c.routes;
  return <>
    <section><div className="row"><h3>Aaj ke route</h3><button onClick={() => send('नेहा, रूट भेज दो')}>Sabko bhejein</button></div>
      {routes.map((r) => <div className="route" key={r.tech}><h4>{r.tech}<span>{r.stops.length + r.unclear.length} calls{r.km ? `, lagbhag ${r.km} km` : ''}</span></h4>
        <ol>{r.stops.map((x) => <li key={x.id}><b>{x.area}</b> {x.type}, {inr(x.price)}<small>{x.address}</small></li>)}{r.unclear.map((x) => <li key={x.id} className="unclear"><b>Pata adhoora</b><small>{x.address}</small></li>)}</ol></div>)}
      {!routes.length && <p className="empty">Koi taaza call nahi.</p>}<p className="note">Doori seedhi line ka andaza hai, traffic shamil nahi.</p></section>
    {swaps.length > 0 && <section><h3>Badalne ka sujhav</h3><ul className="plain">{swaps.map((x) => <li key={x.id}>{x.area}: {x.from} ki jagah <b>{x.to}</b>{x.savesKm ? `, lagbhag ${x.savesKm} km bachenge` : ''}</li>)}</ul></section>}
    <section><h3>7 din se purani ({old.length})</h3><ul className="plain">{old.map((x) => <li key={x.id}><b>{x.area ?? x.address}</b>, {x.age} din, {x.tech}{x.orphan && <em> (technician ab list mein nahi)</em>}</li>)}</ul></section>
  </>;
}

const FORMS = [
  { id: 'claude', name: 'Claude', on: (n) => n.claude, why: 'Isi se team aapki har baat samajhti hai, sahi jawab deti hai aur kaam karti hai.', keys: [['ANTHROPIC_API_KEY', 'API key (sk-ant-...)']], link: ['https://platform.claude.com/settings/keys', 'Key yahan banti hai'] },
  { id: 'eleven', name: 'ElevenLabs awaz', on: (n) => (n.voice !== 'eleven' ? 'off' : n.voiceError ? 'error' : 'live'), err: (n) => n.voiceError, why: () => voice.hasNatural() ? 'Har employee ki apni awaz. Abhi Edge ki free natural awaz chal rahi hai.' : 'Har employee ki apni insaani awaz. Abhi computer ki banayi awaz chal rahi hai. Free mein behtar awaz: office Microsoft Edge mein kholein.', keys: [['ELEVENLABS_API_KEY', 'API key']], link: ['https://elevenlabs.io/app/settings/api-keys', 'Key yahan banti hai'] },
  { id: 'sarvam', name: 'Sarvam awaz', on: (n) => (n.voice === 'sarvam' ? (n.voiceError ? 'error' : 'live') : 'off'), err: (n) => n.voiceError, why: 'ElevenLabs ki jagah sasta Hindi option. Dono mein se ek kaafi hai.', keys: [['SARVAM_API_KEY', 'API key']], link: ['https://dashboard.sarvam.ai', 'Key yahan milti hai'] },
  { id: 'crm', name: 'CRM', on: (n) => n.crm, err: (n) => n.crmError, why: 'Taaza calls, collection aur technician. Aapki CRM ka login page khulega, wahan admin login karke "Allow Access" dabayein.', login: true, keys: [['CRM_MCP_URL', 'https://aapki-crm/api/mcp'], ['CRM_MCP_KEY', 'MCP_API_KEY']] },
  { id: 'meta', name: 'Meta Ads', on: (n) => n.meta, err: (n) => n.metaError, why: 'Ads ka data aur control.', keys: [['META_ACCESS_TOKEN', 'Access token'], ['META_AD_ACCOUNT_ID', 'Ad account ID']], link: ['https://business.facebook.com/settings/system-users', 'Token yahan banta hai'] },
  { id: 'meet', name: 'Google Meet', on: (n, k) => (k.RECALL_API_KEY && k.MEET_URL ? 'live' : 'off'), why: 'Team Meet mein alag-alag participant bankar aati hai.', keys: [['MEET_URL', 'https://meet.google.com/abc-defg-hij'], ['RECALL_API_KEY', 'Recall.ai key'], ['RECALL_REGION', 'Region (khaali: us-east-1)']], link: ['https://us-east-1.recall.ai/dashboard/developers/api-keys', 'Recall key yahan banti hai'] },
];
function Cast({ team }) {
  const [d, setD] = useState(null), [msg, setMsg] = useState('');
  useEffect(() => { api('voices').then(setD, (e) => setMsg(e.message)); }, []);
  const pick = async (who, id) => { try { const r = await api('voices', { who, id }); setD((x) => ({ ...x, cast: r.cast })); voice.stop(); await voice.say(who, `नमस्ते सर, मैं ${team[who].hi} बोल रह${team[who].f ? 'ी' : 'ा'} हूं।`); } catch (e) { setMsg(e.message); } };
  return <section><h3>Kiski kaunsi awaz</h3>{msg && <p className="err">{msg}</p>}{d?.voices.length > 0 && Object.entries(team).map(([k, t]) => <label className="cast" key={k}><span>{t.name}</span><select value={d.cast[k] ?? ''} onChange={(e) => pick(k, e.target.value)}>{d.voices.filter((v) => (t.f ? !v.m : !v.f)).map((v) => <option key={v.id} value={v.id}>{v.name}{v.hindi ? ' (Hindi)' : ''}</option>)}</select></label>)}<p className="note">ElevenLabs ki Voice Library se Hindi awaz "My Voices" mein jodenge to yahan dikhegi.</p></section>;
}
function KeyForm({ f, n, k, plan, onSaved }) {
  const st = f.on(n, k), [open, setOpen] = useState(false), [v, setV] = useState({}), [msg, setMsg] = useState(''), [wait, setWait] = useState(false);
  const save = async (e) => { e.preventDefault(); setWait(true); setMsg(''); try { onSaved(await api('keys', v)); setV({}); setOpen(false); } catch (x) { setMsg(x.message); } finally { setWait(false); } };
  const login = async () => { setWait(true); setMsg(''); try { location.href = (await api('crm/login', {})).url; } catch (x) { setMsg(x.message); setWait(false); } };
  const setPlan = async (on) => { setWait(true); setMsg(''); try { onSaved(await api('plan', { on }), on ? 'Claude plan jud gaya' : 'Claude plan hat gaya'); } catch (x) { setMsg(x.message); } finally { setWait(false); } };
  return <li className="conn"><i className={st} /><div><b>{f.name}</b> {st === 'live' ? 'juda hai' : st === 'error' ? 'mein gadbad' : 'juda nahi'}<small>{(st === 'error' && f.err?.(n)) || (st === 'live' ? (f.id === 'claude' && plan.on ? 'Aapke Claude plan se chal raha hai, alag paisa nahi. Limit wahi hai jo aapke Claude app ki hai.' : '') : typeof f.why === 'function' ? f.why() : f.why)}</small>
    {open ? <form onSubmit={save}>{f.keys.map(([q, ph]) => <input key={q} type={/URL|ID$|REGION/.test(q) ? 'text' : 'password'} autoComplete="off" placeholder={ph} aria-label={ph} value={v[q] ?? ''} onChange={(e) => setV({ ...v, [q]: e.target.value })} />)}{msg && <p className="err" role="alert">{msg}</p>}
      <div className="btns"><button className="go" disabled={wait}>{wait ? 'Check ho raha hai...' : 'Jodein'}</button><button type="button" onClick={() => setOpen(false)}>Rehne dein</button>{f.link && <a href={f.link[0]} target="_blank" rel="noreferrer">{f.link[1]}</a>}</div></form>
      : <>{f.id === 'claude' && plan.can && <><button className={plan.on ? 'small' : 'small go'} disabled={wait} onClick={() => setPlan(!plan.on)}>{wait ? 'Ruko...' : plan.on ? 'Plan hatayein' : 'Mere Claude plan se jodein'}</button> </>}<button className={st === 'live' || (f.id === 'claude' && plan.can) ? 'small' : 'small go'} disabled={wait} onClick={f.login ? login : () => setOpen(true)}>{f.login ? (wait ? 'Khul raha hai...' : st === 'live' ? 'Dobara login' : 'CRM mein login karein') : f.id === 'claude' && plan.can ? 'API key se jodein' : st === 'live' ? 'Badlein' : 'Jodein'}</button>{f.login && <> <button className="small" onClick={() => setOpen(true)}>Key se jodein</button></>}{msg && <p className="err" role="alert">{msg}</p>}</>}</div></li>;
}
/** Phone se bhi: link kholo, code yahan paste karo. */
function ClaudeLogin({ onSaved }) {
  const [url, setUrl] = useState(''), [code, setCode] = useState(''), [msg, setMsg] = useState(''), [wait, setWait] = useState(false);
  const go = (f) => async (e) => { e.preventDefault(); setWait(true); setMsg(''); try { await f(); } catch (x) { setMsg(x.message); } finally { setWait(false); } };
  const begin = go(async () => { setCode(''); setUrl((await api('claude/login', {})).url); }), end = go(async () => { try { onSaved(await api('claude/code', { code }), 'Claude jud gaya. Ab team se baat kijiye.'); } catch (x) { setUrl(''); throw x; } });
  return <section><h3>Claude se jodein</h3><p className="note">Team Claude se hi sochti hai. Jab tak login nahi hoga, koi jawab nahi dega.</p>
    {!url ? <button className="go" disabled={wait} onClick={begin}>{wait ? 'Link ban raha hai...' : 'Claude mein login karein'}</button>
      : <form onSubmit={end}><p><a className="go" href={url} target="_blank" rel="noreferrer">1. Claude ka page kholein</a></p><p className="note">Apne Claude account se Allow karein. Jo code mile use copy karke yahan dalein.</p>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="2. Code yahan paste karein" aria-label="Claude ka code" autoComplete="off" /><div className="btns"><button className="go" disabled={wait || !code.trim()}>{wait ? 'Jud raha hai...' : '3. Jodein'}</button><button type="button" onClick={begin} disabled={wait}>Naya link</button></div></form>}
    {msg && <p className="err" role="alert">{msg}</p>}</section>;
}
function Speaker() {
  const [d, setD] = useState([]), [v, setV] = useState(voice.output());
  useEffect(() => { const f = () => voice.outputs().then(setD, () => {}); f(); navigator.mediaDevices?.addEventListener?.('devicechange', f); return () => navigator.mediaDevices?.removeEventListener?.('devicechange', f); }, []);
  if (!('setSinkId' in AudioContext.prototype)) return null;
  return <section><h3>Awaz kahan se aaye</h3><label className="cast"><span>Speaker</span><select value={v} onChange={(e) => { setV(e.target.value); voice.setOutput(e.target.value).catch(() => {}); }}><option value="">Computer ki default</option>{d.map((x) => <option key={x.deviceId} value={x.deviceId}>{x.label || 'Speaker'}</option>)}</select></label>
    <p className="note">{d.some((x) => x.label) ? '' : 'List dekhne ke liye pehle ek baar mic chalu karein. '}Bluetooth headphone ka mic chalu ho to uski awaz phone call jaisi halki ho jati hai. Saaf awaz ke liye yahan computer ka speaker chunein.</p></section>;
}
function Setup({ data, setAuto, s, onSaved }) {
  return <>
    {s.connections.claude !== 'live' && data.plan.can && <ClaudeLogin onSaved={onSaved} />}
    <section><h3>Connections</h3><ul className="plain">{FORMS.map((f) => <KeyForm key={f.id} f={f} n={s.connections} k={data.keys} plan={data.plan} onSaved={onSaved} />)}</ul></section>
    {s.connections.voice === 'eleven' && <Cast team={data.team} />}
    <Speaker />
    <section><h3>Bina pooche kaam</h3><p className="note">On karne par ye kaam aapki "haan" ke bina chalega. Ad budget ki upar wali limit phir bhi lagu rahegi.</p>
      {data.actions.map((a) => <label className="switch" key={a.type}><input type="checkbox" checked={data.auto.includes(a.type)} onChange={(e) => setAuto(a.type, e.target.checked)} /><span>{a.label}<small>{data.team[a.who].name}</small></span></label>)}</section>
    <section><h3>Roz ka schedule</h3><table><tbody>{data.schedule.map((j) => <tr key={j.at}><td>{j.at}</td><th>{j.title}</th><td>{data.team[j.who].name}</td></tr>)}</tbody></table></section>
    <section><h3>Aapke tay kiye kaam</h3>{data.routines.length ? <ul className="plain">{data.routines.map((r) => <li key={r.id}><b>{r.baje}</b> {r.kaam}<small>{data.team[r.kaun].name}, {Array.isArray(r.din) ? r.din.join(', ') : r.din}</small> <button className="small" onClick={() => api('routines/off', { id: r.id }).catch(() => {})}>Band karein</button></li>)}</ul> : <p className="empty">Bolkar likhwayein: "वरुण, रोज़ रात 9 बजे मुझे दिन का हिसाब देना".</p>}</section>
  </>;
}
const STATE = { open: 'Baari aane par hoga', doing: 'Chal raha hai', waiting: 'Aapki manzoori baaki', done: 'Poora', failed: 'Nahi hua', rejected: 'Aapne mana kiya' };
function Tasks({ data }) {
  if (!data.tasks.length) return <p className="empty">Abhi koi kaam nahi diya. Prerna ko cabin mein bulakar kaam boliye, wo team se karwa kar aapko batayegi.</p>;
  return <ul className="log">{data.tasks.map((t) => <li key={t.id}><b>{t.title}</b><time className={t.status}>{STATE[t.status]}</time><p>{data.team[t.owner]?.name ?? 'Aap'}{t.due ? `, ${t.due} tak` : ''}</p>{t.result && <details><summary>Nateeja</summary><p className="pre">{t.result}</p></details>}</li>)}</ul>;
}

function Office({ onLogout }) {
  const host = useRef(null), office = useRef(null), ear = useRef(null), focus = useRef(null), talked = useRef(0), turn = useRef(0), sendRef = useRef(null), active = useRef(null), pending = useRef(0), playing = useRef(false), dataRef = useRef(null), hearing = useRef(false), cancel = useRef(null), last = useRef({ t: '', at: 0, told: true }), waited = useRef(0), boardId = useRef(null), micEl = useRef(null), viewRef = useRef('office'), before = useRef('office'), statuses = useRef({}), shown = useRef(null);
  const [data, setData] = useState(null), [approval, setApproval_] = useState(null), [panel, setPanel] = useState(null), [view, setView_] = useState('office'), [people, setPeople] = useState(false);
  const [listening, setListening] = useState(false), [heard, setHeard] = useState(false), [busy, setBusy] = useState(false), [speaking, setSpeaking] = useState(false), [typing, setTyping] = useState(false), [text, setText] = useState(''), [toast, setToast] = useState(''), [online, setOnline] = useState(true), [menu, setMenu] = useState(false), [qr, setQr] = useState(null), [board, setBoard] = useState(null), [front, setFront] = useState('qr'), [big, setBig] = useState(false), [tick, setTick] = useState(0); // front: jo sabse naya aaya wahi upar
  dataRef.current = data;
  const setApproval = (a) => { focus.current = a?.id ?? null; setApproval_(a); };
  const setView = useCallback((v) => { if (v === 'tv' && viewRef.current !== 'tv') before.current = viewRef.current; viewRef.current = v; office.current?.setView(v); setView_(v); }, []);
  const load = useCallback(() => api('state').then((d) => { if (dataRef.current && d.build !== dataRef.current.build) return location.reload(); /* office naya hua: page bhi naya */ setData(d); setBoard((b) => b ?? d.board); }).catch((e) => (e.status === 401 ? onLogout() : setToast(e.message))), [onLogout]);
  const inCabin = () => (dataRef.current.meet?.who ?? Object.keys(dataRef.current.team)).filter((k) => dataRef.current.meet || office.current?.where(k) === 'cabin');

  // Ek jawab: shabd bante hi awaz. Mic sirf us waqt ruka rehta hai jab koi bol raha ho.
  const speech = (live) => {
    let sp = null; const nods = [];
    return { say: (l) => { if (!live() || (l.nod && voice.ceoTalking())) return; if (!sp) { if (!voice.duplex()) ear.current?.pause(); playing.current = true; setSpeaking(true); active.current = l.who; sp = voice.speaker(l.who, (i) => { if (!live()) return; office.current?.talk(l.who); if (!nods[i]) last.current.told = true; }); } nods.push(Boolean(l.nod)); sp.push(l.text); },
      end: async () => { await sp?.end(); if (live()) { office.current?.talk(null); playing.current = false; setSpeaking(false); talked.current = Date.now(); ear.current?.resume(); } } };
  };
  // Beech mein toka: bolna aur sochna dono wahin band
  const hush = () => { turn.current++; cancel.current?.abort(); voice.stop(); office.current?.talk(null); playing.current = false; setSpeaking(false); };
  const speakAll = async (lines, live) => { for (const l of lines) { const s = speech(live); for (const t of voice.pieces(l.text)) s.say({ who: l.who, text: t }); await s.end(); } };
  const goTo = (m) => { if (m.to === 'cabin') setView('cabin'); m.who.forEach((k, i) => setTimeout(() => office.current?.move(k, m.to), i * 450)); };
  const perform = useCallback(async (r, my = ++turn.current) => {
    const live = () => my === turn.current; voice.stop(); ear.current?.resume();
    if (r.approval !== undefined) setApproval(r.approval);
    if (r.notice) setToast(r.notice); if (r.panel) setPanel(r.panel);
    if (r.move?.to === 'cabin') goTo(r.move); // bulaya to aana hi hai, chahe CEO aage kuch aur bol de
    await speakAll(r.lines ?? [], live);
    if (r.move?.to === 'desk') { goTo(r.move); setTimeout(() => live() && !inCabin().length && setView('office'), 2600); }
    if (!live()) return;
    if (r.move?.to === 'cabin') { // chalte-chalte hi jawab de dete hain, pahunchne ka intezaar nahi
      if (r.arrive) { const s = speech(live); let end = null; try { cancel.current = new AbortController(); end = await stream('arrive', r.arrive, s.say, cancel.current.signal); } catch (e) { if (e.name !== 'AbortError') setToast(e.message); } await s.end(); await speakAll(end?.lines ?? [], live); }
    }
  }, [setView]);

  const send = useCallback(async (t, prev = null) => {
    t = t.trim(); if (!t) return;
    if (prev && !(pending.current && !last.current.told && last.current.t.endsWith(prev))) { t = t.split(/\s+/).slice(prev.split(/\s+/).length).join(' '); prev = null; if (!t) return; } // pehla hissa ka jawab ho chuka: sirf naye shabd
    if (prev) t = `${last.current.t.slice(0, -prev.length)}${t}`; // wahi baat, ab poori
    else if (pending.current && !last.current.told && CALLING(t)) {
      voice.release();
      if (Date.now() - waited.current > 4000) { waited.current = Date.now(); talked.current = Date.now() + 2500; const who = active.current ?? 'prerna', f = dataRef.current?.team[who]?.f; voice.say(who, f ? 'जी सर, सुन रही हूं। बस एक सेकंड।' : 'जी सर, सुन रहा हूं। बस एक सेकंड।'); }
      return;
    }
    // CEO beech mein saans lekar aage bola: dono tukde ek hi baat hain
    else if (pending.current && !last.current.told && Date.now() - last.current.at < 5000) t = `${last.current.t} ${t}`;
    last.current = { t, at: Date.now(), told: false }; // told: asli jawab ki awaz shuru ho gayi
    hush(); const my = ++turn.current, live = () => my === turn.current, quit = (cancel.current = new AbortController()); ear.current?.resume(); setBusy(true); pending.current++;
    const s = speech(live);
    try { const r = await stream('command', { text: t, focus: focus.current, here: inCabin(), active: active.current }, s.say, quit.signal); if (r.move?.to === 'cabin') goTo(r.move); await s.end(); if (live()) await perform(r, my); else if (r.move?.to === 'desk') goTo(r.move); }
    catch (e) { if (e.name !== 'AbortError') { if (e.status === 401) onLogout(); setToast(e.message); } await s.end(); } finally { pending.current = Math.max(0, pending.current - 1); if (!pending.current) setBusy(false); }
  }, [perform, onLogout]);
  sendRef.current = send;
  const answer = async (yes) => { const id = focus.current; if (!id) return; setBusy(true); try { const r = await api(`approvals/${id}`, { yes }); setBusy(false); await perform(r); } catch (e) { setToast(e.message); load(); setApproval(null); } finally { setBusy(false); } };

  useEffect(() => { load(); }, [load]);
  useEffect(() => { // CRM login se lautna
    const m = /^#crm=(.*)$/.exec(location.hash); if (!m) return;
    history.replaceState(null, '', location.pathname); const r = decodeURIComponent(m[1]); setPanel('setup'); setToast(r === 'ok' ? 'CRM jud gaya' : r);
  }, []);
  const ready = Boolean(data);
  useEffect(() => {
    if (!ready) return;
    try {
      office.current = createOffice(host.current, { ...data.team, ceo: { name: data.ceo, role: 'CEO' } }, { level: voice.level, onPick: (k) => { if (k === 'ceo') setView('cabin'); else sendRef.current(`${data.team[k].name}, cabin mein aao`); }, onTv: () => { if (boardId.current && viewRef.current === 'tv') setBig(true); else setView('tv'); } });
      office.current.ready.then(() => setPeople(true), () => setToast('Team ke 3D model load nahi hue. Internet check karke page dobara kholein.'));
    } catch { setToast('Is browser mein 3D nahi chal raha. Awaz aur baaki kaam chalega.'); setPeople(true); }
    window.__office = office.current;
    ear.current = voice.listener({
      speaking: () => playing.current || Date.now() - talked.current < 900,
      onLevel: (v) => { const m = micEl.current; if (m) { m.style.setProperty('--lv', v.toFixed(2)); m.classList.toggle('live', v > 0); } }, careful: () => Boolean(focus.current), playing: () => playing.current && !voice.isHeld(), // manzoori par "haan" jaldi mein nahi
      onHearing: (h, t) => { hearing.current = h; setHeard(h); if (h && playing.current && (voice.isHeld() ? !NODDING(t) : STOP(t)) && !(pending.current && !last.current.told)) hush(); }, onState: (on) => { setListening(on); office.current?.listen(on); }, onError: setToast,
      onText: (t, prev) => { if (!playing.current || !last.current.told || (voice.isHeld() ? !NODDING(t) : STOP(t))) sendRef.current(t, prev); else voice.release(); }, // bolte waqt ek akela shabd aksar shor hota hai
    });
    const es = new EventSource('/api/events'), on = (n, f) => es.addEventListener(n, (e) => f(JSON.parse(e.data)));
    es.onopen = () => { setOnline((was) => { if (!was) load(); return true; }); }; es.onerror = () => setOnline(false);
    on('snapshot', (snapshot) => setData((d) => ({ ...d, snapshot })));
    on('status', ({ who, text: t }) => {
      office.current?.status(who, t); statuses.current = { ...statuses.current, [who]: t }; setTick((x) => x + 1);
    });
    on('activity', (a) => setData((d) => ({ ...d, activity: [a, ...d.activity].slice(0, 60) })));
    on('tasks', () => api('tasks').then((r) => setData((d) => ({ ...d, tasks: r.tasks })), () => {}));
    on('approvals', (approvals) => { setData((d) => ({ ...d, approvals })); if (focus.current && !approvals.some((a) => a.id === focus.current)) setApproval(null); });
    on('routines', (routines) => setData((d) => ({ ...d, routines })));
    on('meet', (meet) => setData((d) => ({ ...d, meet })));
    on('qr', (q) => { if (q.state !== 'off') setFront('qr'); setQr(q.state === 'off' ? null : (old) => ({ ...old, ...q })); });
    on('board', (b) => {
      if (b.off) { boardId.current = null; setBig(false); if (viewRef.current === 'tv') setView(before.current); return setBoard(null); }
      if (b.id !== boardId.current) { boardId.current = b.id; setFront('board'); setBig(false); } setBoard(b);
      // Pehli photo ya report aate hi nazar TV par. Phone par padhne layak bada bhi khulta hai.
      if (shown.current !== b.id && (b.images.length || b.text)) { shown.current = b.id; if (office.current) setView('tv'); if (!office.current || innerWidth < 700 || b.text?.length > 600) setBig(true); /* lambi report: poori ek saath padhne layak */ }
    });
    on('news', ({ who, title, status, screen }) => setToast(screen ? `"${title}" taiyaar hai, screen par dekhiye.` : `${data.team[who].name}: "${title}" ${status === 'failed' ? 'nahi ho paya' : status === 'waiting' ? 'par manzoori chahiye' : 'ho gaya'}. Bulane par batayenge.`));
    on('standup', ({ on: start }) => { for (const k of Object.keys(data.team)) if (k !== 'prerna' && office.current?.where(k) === (start ? 'desk' : 'manager')) office.current.move(k, start ? 'manager' : 'desk'); });
    return () => { es.close(); ear.current?.stop(); voice.stop(); office.current?.destroy(); office.current = null; };
  }, [ready]); // eslint-disable-line
  useEffect(() => { voice.setMeet(data?.meet?.who ?? null); }, [data?.meet]); // eslint-disable-line
  useEffect(() => { if (data) voice.setServerVoice(data.snapshot.connections.voice); }, [data?.snapshot]); // eslint-disable-line
  useEffect(() => { // TV par: research, warna team ka chalta aur aaj ka poora kaam
    if (!data) return; const team = data.team, live = Object.keys(team).filter((k) => /check/.test(statuses.current[k] ?? '')).map((k) => ({ name: team[k].name, text: String(statuses.current[k]), state: 'Chal raha hai', live: true }));
    const rest = data.tasks.filter((t) => team[t.owner] && t.status !== 'rejected' && (t.status !== 'done' || Date.now() - new Date(t.done_at ?? t.at ?? 0) < 864e5)).map((t) => ({ name: team[t.owner].name, text: t.title, state: STATE[t.status] ?? '', live: t.status === 'doing' }));
    boardId.current = board?.id ?? null; office.current?.screen(board, [...live, ...rest]);
  }, [board, data?.tasks, tick, people]); // eslint-disable-line
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 7000); return () => clearTimeout(t); }, [toast]);
  if (!data) return <div className="loading">{toast || 'Office khul raha hai...'}</div>;

  const s = data.snapshot, noAi = s.connections.claude !== 'live';
  const tabs = [['tasks', 'Kaam', data.tasks.filter((t) => t.status === 'doing' || t.status === 'waiting').length], ['approvals', 'Manzoori', data.approvals.length], ['report', 'Report'], ['calls', 'Calls'], ['activity', 'Log'], ['setup', 'Setup', noAi ? '!' : 0]];
  const open = (k) => { setMenu(false); setPanel(panel === k ? null : k); };
  const mic = () => {
    if (!voice.canListen) return setToast('Is browser mein awaz sunne ki suvidha nahi hai. Chrome mein kholein, ya keyboard se likhein.');
    if (listening) return ear.current.stop();
    if (speaking) hush();
    ear.current.start(); api('ready', { who: active.current }).catch(() => {});
  };
  const closeBoard = () => { setBoard(null); setBig(false); if (viewRef.current === 'tv') setView(before.current); api('board/close', {}).catch(() => {}); };
  const mode = `${listening ? 'on' : ''} ${heard ? 'hear' : speaking ? 'talk' : busy ? 'think' : ''}`;
  return <div className={panel ? 'app open' : 'app'}>
    <div className="stage" ref={host} />
    {!people && <p className="arrive" role="status">Team office aa rahi hai...</p>}
    <header><div className="brand">Chimney Solutions</div>
      {data.meet && <button className="live" onClick={() => api('meet/leave', {}).catch((e) => setToast(e.message))}>Meet chal raha hai: band karein</button>}
      {noAi && panel !== 'setup' && <button className="go link" onClick={() => open('setup')}>Claude jodein</button>}
      <button className="burger" aria-expanded={menu} aria-label="Menu" onClick={() => setMenu(!menu)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>{data.approvals.length > 0 && <i>{data.approvals.length}</i>}</button>
      <nav className={menu ? 'show' : ''}>{tabs.map(([k, l, n]) => <button key={k} aria-pressed={panel === k} onClick={() => open(k)}>{l}{n ? <i>{n}</i> : null}</button>)}</nav></header>
    {!online && <p className="offline" role="status">Server se connection toota hai, dobara jud raha hai...</p>}
    {panel && <aside><div className="head"><h2>{{ tasks: 'Kaam', report: 'Report', calls: 'Calls aur route', approvals: 'Aapki manzoori', activity: 'Kisne kya kiya', setup: 'Setup' }[panel]}</h2><button className="x" onClick={() => setPanel(null)} aria-label="Band karein">×</button></div><div className="body">
      {panel === 'tasks' && <Tasks data={data} />}{panel === 'report' && <Report s={s} />}{panel === 'calls' && <Calls s={s} send={send} />}
      {panel === 'approvals' && (data.approvals.length ? data.approvals.map((a) => <button className="pend" key={a.id} onClick={() => setApproval(a)}><b>{data.team[a.who].name}: {a.label}</b><span>{a.summary}</span></button>) : <p className="empty">Abhi koi manzoori baaki nahi. Jab koi employee ad, call ya message badalna chahega, pehle aapse poochega.</p>)}
      {panel === 'activity' && (data.activity.length ? <ul className="log">{data.activity.map((a, i) => <li key={a.at + i}><b>{a.who === 'ceo' ? 'Aap' : data.team[a.who]?.name}</b><time>{time(a.at)}</time><p className="pre">{a.text}</p></li>)}</ul> : <p className="empty">Abhi koi kaam nahi hua.</p>)}
      {panel === 'setup' && <Setup data={data} s={s} onSaved={(snapshot, say = 'Jud gaya') => { setData((d) => ({ ...d, snapshot })); load(); setToast(say); }} setAuto={(type, on) => api('auto', { type, on }).then((r) => setData((d) => ({ ...d, auto: r.auto })), (e) => setToast(e.message))} />}</div></aside>}
    {qr && <section className="qr" style={{ zIndex: front === 'qr' ? 5 : 4 }} role="dialog" aria-label="Meta payment QR"><div className="head"><h2>{qr.amount ? `Meta mein ₹${qr.amount} dalna` : 'Meta payment'}</h2><button className="x" onClick={() => { setQr(null); api('qr/close', {}).catch(() => {}); }} aria-label="Band karein">×</button></div>
      {qr.state === 'working' && <p className="wait">Wasim QR nikal raha hai. Kareeb ek minute lagega.</p>}
      {qr.state === 'login' && <p>Aapke Chrome mein Meta ka login khatam ho gaya hai. Khule hue Meta tab mein login kar dein, QR phir yahin aa jayega.</p>}
      {qr.state === 'twofactor' && <p>Meta paisa dalne se pehle two-factor (2FA) on karne ko keh raha hai. Khule hue Meta tab mein "Secure my account" dabakar ek baar on kar dein. Ye sirf aap kar sakte hain. Uske baad QR apne aap yahin aa jayega.</p>}
      {qr.state === 'ready' && <><img src={`/api/qr.png?n=${qr.n}`} alt="Meta ka payment QR" /><p><b>₹{qr.rakam}</b> jayega: <b>{qr.payee}</b></p><p>Phone mein yahi naam aur rakam dikhe tabhi payment karein.</p></>}
      {qr.state === 'after' && <><p>QR hat gaya hai, ab kuch scan na karein. Meta ka page ab ye dikha raha hai:</p><img src={`/api/qr.png?n=${qr.n}`} alt="Meta ka page" /></>}
      {qr.state === 'failed' && <><p>QR nahi nikla: {qr.why}</p>{qr.pic && <img src={`/api/qr.png?n=${qr.n}`} alt="Meta ka page jahan ruka" />}</>}
      {qr.account && <p className="acc">Ad account {qr.account}</p>}</section>}
    {board && big && <section className="qr board" style={{ zIndex: front === 'board' ? 5 : 4 }} role="dialog" aria-label={board.title}><div className="head"><h2>{board.title}</h2><button className="x" onClick={() => { setBig(false); if (!office.current) closeBoard(); }} aria-label="Band karein">×</button></div>
      {board.working && <p className="wait">{board.working}</p>}
      {board.images.length > 0 && <div className="pics">{board.images.map((p) => <figure key={p.key}><img src={`/api/board/${p.key}`} alt={p.title} /><figcaption>{p.page ? <a href={p.page} target="_blank" rel="noreferrer">{p.note}</a> : p.note}<a href={`/api/board/${p.key}`} download={`photo-${p.key}`}>Save</a></figcaption></figure>)}</div>}
      {board.text && <div className="text">{board.text}</div>}
      {board.text && <button className="small" onClick={() => navigator.clipboard.writeText(board.text).then(() => setToast('Copy ho gaya'), () => setToast('Copy nahi hua'))}>Copy karein</button>}
      {board.links.length > 0 && <ul className="plain">{board.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer">{l.title}</a></li>)}</ul>}</section>}
    <footer>
      {approval && <div className="card"><p><b>{data.team[approval.who].name}: {approval.label}</b></p><p className="sum">{approval.summary}</p><div className="btns"><button className="go" disabled={busy} onClick={() => answer(true)}>Haan, karo</button><button disabled={busy} onClick={() => answer(false)}>Nahi</button></div></div>}
      {board && view === 'tv' && !big && <div className="tvbar"><button className="ic" onClick={() => setBig(true)}>Bada karein</button><button className="ic" onClick={closeBoard}>TV se hatayein</button></div>}
      {typing && <form className="type" onSubmit={(e) => { e.preventDefault(); send(text); setText(''); }}><input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Prerna, cabin mein aao" aria-label="Likhkar bolein" /><button className="go" disabled={!text.trim()}>Bolein</button></form>}
      <div className="dock">
        <button className="ic" aria-pressed={view === 'cabin'} onClick={() => setView(view === 'cabin' ? 'office' : 'cabin')}>{view === 'cabin' ? 'Poora office' : 'Mera cabin'}</button>
        <button ref={micEl} className={`mic ${mode}`} onClick={mic} aria-pressed={listening} aria-label={listening ? 'Mic band karein' : 'Mic chalu karein'}><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg></button>
        <div className="pair"><button className="ic key" aria-pressed={typing} onClick={() => setTyping(!typing)} aria-label="Likhkar bolein"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8" /></svg></button></div>
      </div>
    </footer>
    {toast && <p className="toast" role="alert">{toast}</p>}
  </div>;
}

function App() {
  const [ok, setOk] = useState(null), out = useCallback(() => setOk(false), []);
  useEffect(() => { api('session').then((r) => setOk(r.signedIn), () => setOk(false)); }, []);
  return ok === null ? <div className="loading">Office khul raha hai...</div> : ok ? <Office onLogout={out} /> : <Login onDone={() => setOk(true)} />;
}
createRoot(document.getElementById('root')).render(<App />);
