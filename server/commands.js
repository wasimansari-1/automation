import { TEAM, aiReady, chat, explain, getReady, hasNews, untold } from './agents.js';
import { ACTIONS, decide, pending, propose } from './actions.js';
import { snapshot } from './facts.js';
import { basic, report } from './speech.js';
import { line, react } from './lines.js';
import { log } from './bus.js';
import { joinMeet, leaveMeet, meetNow } from './meet.js';

const NAMES = {
  prerna: /pr?erna|perrna|प्रे?रे?णा|प्रेरना|प्रेर्णा|परेरणा|प्रेणा|मैनेजर|मैनजर|\bmanager/i, wasim: /was(i|ee)m|vas(i|ee)m|वसीम|वासिम|वसिम|वाशिम|वासीम|वसीन|बसीम|वशीम|वह सीन|marketer|मार्केटर/i,
  varun: /varun|वरुण|वरूण|वरुन|वरून|वरण|accountant|अकाउंटेंट|एकाउंटेंट/i, pratham: /pratham|प्रथम|प्रतम|परथम|dispatch|डिस्पैच/i,
  saloni: /saloni|सलोनी|सलौनी|सालोनी|सलोनि|data manager|डे?टा मैनेजर|डाटा मैनेजर/i,
};
const R = {
  yes: /^(ji |जी )?(haan?|ha|yes|ok(ay)?|approve|manzoor|kar ?do|theek hai|हां|हाँ|हा|यस|ओके|अप्रूव|मंजूर|मंज़ूर|कर दो|ठीक है)( ji| जी)?( kar ?do| कर दो)?$/i,
  no: /^(nahi+n?|no|mat karo|cancel|reject|rehne do|नहीं|नही|नो|मत करो|कैंसिल|रहने दो|रिजेक्ट)( rehne do| मत करो| रहने दो)?$/i,
  everyone: /((sab|team|सब|टीम).*(bula|aa ?(o|jao)|meeting|बुला|आओ|आ जाओ|मीटिंग))|((meeting|मीटिंग).*(bula|shuru|start|बुला|शुरू|स्टार्ट))/i,
  come: /((cabin|kebin|केबिन|कैबिन|केविन|कैविन|कबिन|मेरे (केवल|केबल|काबिल)|andar|अंदर|idhar|इधर|yahan|यहां|यहाँ|mere paas|मेरे पास|मेरे(?= आ)).*(aa(o|w|iye|ye|na|jao| jao)?\b|bula|bhej|आ(ओ|इए|ये|ए|ना|जाओ| जाओ|$|\s)|बुला|भेज))|\bbula(o|iye|do| do| lo)?\b|बुला(ओ|इए|इये|\s*दो|\s*लो|$)/i,
  meet: /(^|\s)(meet|gmeet|मीट)(\s|$)/i, enter: /bula|join|jod|aa ?(o|jao)|shuru|start|bhej|बुला|जॉइन|ज्वाइन|जोड़|आओ|आ जाओ|शुरू|भेज|स्टार्ट/i, exit: /nikl|nikal|band|khatam|leave|hat(o|a)|निकल|बंद|खत्म|ख़त्म|हट/i,
  leave: /wapas ja|वापस जा|ja sakt|जा सकत|(^|\s)(jao|jaiye|जाओ|जाइए|जाइये)$|meeting khatam|मीटिंग खत्म|मीटिंग ख़त्म|(केबिन|कैबिन|केबल|केवल|काबिल|cabin|kebin|यहां|यहाँ|yahan) (से|se).*(जा|निकल|हट|बाहर|ja|nikl|nikal|bahar)|(^|\s)(निकल(ो|ो|िए|िये|े|\s*जाओ)|बाहर (जा|निकल)|nikl?o|bahar ja)|मेरे (केबिन|कैबिन|केबल|केवल|काबिल) से$|(अपने|अपनी|apne|apni) (अपने |अपनी |apne |apni )?(केबिन|कैबिन|केबल|केवल|काबिल|डेस्क|जगह|सीट|टेबल|cabin|kebin|desk|jagah|seat).*(जा|लौट|चल|बैठ|ja|chal|baith)|(^|\s)(जाओ|जाइए|जाइये|jao)(\s+(तुम|आप|सब|अब|भाई|यार|यहां से|tum|ab|bhai))+$/i,
  small: /^(ok(ay)?|ओके|ठीक है|अच्छा|शुक्रिया|धन्यवाद|थैंक(्स| यू)|बहुत बढ़िया|शाबाश|हां|हाँ|नहीं|thanks?|thank you|theek hai|accha|haan?|nahi)( sir| सर| यार| भाई| .{2,8})?$/i, // iske baad sochne ki awaz ajeeb lagti hai
  hello: /^(hello|hi|namaste|हेलो|हैलो|हाय|नमस्ते|नमस्कार|kaise ho|kaisi ho|कैसे हो|कैसी हो|क्या हाल है|और कैसे हो|और कैसी हो)( sir)?$/i,
  routes: /(route|रूट).*(bhej|भेज)/i, report: /report|रिपोर्ट/i,
  more: /(^|\s)(aur|phir|or|और|फिर|usse|उससे|unse|उनसे|pooch|puch|पूछ|bolo|बोलो|kaho|कहो)(\s|$)/i, // bulane ke saath aur bhi kaam: AI samjhega
};
// ---------- "Mere cabin se niklo": jaane ko kaha ya nahi, aur kisko ----------
const CAB = '(?:केबिन|कैबिन|केविन|कैविन|कबिन|केबल|केवल|काबिल|कमरे|ऑफिस|cabin|kebin|cabbin|camin|room)', HERE = '(?:यहां|यहाँ|यहा|इधर|yahan?|idhar)';
const GO = '(?:जा|जाओ|जाव|जावो|जाऊ|जो|जाइए|जाइये|जाए|जाएं|जाएँ|जाये|जाना|निकल|निकलो|निकला|निकले|निकलिए|निकलिये|निकलना|निका|निकाल|निकालो|हट|हटो|हटिए|बाहर|रवाना|फूटो|ja|jao|jaw|jaao|jaiye|jaye|jana|nikal|nikl|niklo|nikalo|nikla|nikle|nika|nikliye|hato|hatt?|bahar)';
const FILL = '(?:तुम|तू|आप|अब|अभी|चलो|चल|भाई|यार|जी|सर|अच्छा|ओके|ठीक|है|हैं|और|भी|तो|न|ना|प्लीज|धन्यवाद|शुक्रिया|हो|गया|काम|बस|दोनों|दोनो|सब|सभी|सारे|लोग|वापस|अपने|अपनी|apne|apni|tum|aap|ab|abhi|chalo|chal|bhai|yaar|ji|ok|theek|hai|aur|bhi|to|please|dono|sab|sabhi|log|wapas|vapas)';
const FROM = new RegExp(`(?:${CAB}|${HERE}) (?:से|से ही|se)(?: \\S+){0,3}? ${GO}(?:\\s|$)|(?:मेरे|मेरी|mere) ${CAB} (?:से|se)(?: ${FILL})*$|${GO} (?:\\S+ ){0,2}?(?:मेरे |mere )?(?:${CAB}|${HERE}) (?:से|se)(?:\\s|$)`, 'i');
const BARE = new RegExp(`^(?:${FILL} )*(?:चले |बाहर |उठो |chale |bahar )?(?:जाओ|जाव|जावो|जाइए|जाइये|जाए|जाएं|जाये|जा|निकलो|निकल|निकला|निका|निकलिए|निकलिये|हटो|रवाना|बाहर|jao|jaw|jaao|jaiye|jaye|ja|niklo|nikal|nikla|nika|nikliye|hato|bahar)(?: (?:जाओ|जाव|जाइए|जाए|निकलो|सकते|सकती|हो|हैं|jao|jaw|niklo|sakte|sakti|ho|${FILL}))*$`, 'i');
const SEND = /(बाहर|वापस|(केबिन|कैबिन|केबल|cabin) (से|se)|bahar|wapas).* (भेज|निकाल|bhej|nikal)/i;
const NOT_GO = /(^|\s)(मत|नहीं|कहां|कहाँ|कब|क्यों|कितन\S*|कौन|क्या|बुला\S*|लेकर|लाकर|लाओ|बता\S*|पूछ\S*|mat|nahi|kaha+n?|kab|kyo+n?|kitn\S*|kaun|bula\S*|bata\S*|la ?kar|lekar|रहा|रही|रहे|raha|rahi|rahe|पता|देख\S*|करो|करना|करवा\S*|dekh\S*|karo|karwa\S*)(\s|$)/i;
const STAY = '(?:को |ko )?(?:छोड़|छोड|रुक|रुको|यहीं|यही|बैठ|रहो|रहेग|के अलावा|chhod|chod|ruk|yahi|baith|raho)';
const GROUP = /(^|\s)(सब|सभी|दोनों|दोनो|सारे|लोग|पूरी टीम|sab|sabhi|dono|donon|saare|log|team)(\s|$)/i;
function goes(t, real) {
  t = t.replace(/(^|\s)(अपना|अपने|apna|apne) (काम|kaam)( (करो|कीजिए|देखो|पर|पे|में|से|karo|dekho|par|pe|लगो|लग|lago))*(?=\s|$)/gi, ' जाओ').trim(); // "जाओ अपना काम करो"
  const free = clean(real.reduce((x, h) => x.replaceAll(h.m[0], ' '), t).replace(new RegExp(`(^|\\s)${STAY}\\S*( (?:कर|हो|रहो|जाओ|kar))?`, 'gi'), ' ').replace(/(^|\s)(को|ko)(?=\s|$)/gi, ' '));
  if (/(मत|mat) (जा|निकल|ja|nik)/i.test(t)) return false;
  if (NOT_GO.test(t)) return false;
  return R.leave.test(t) || FROM.test(t) || BARE.test(free) || SEND.test(t);
}
/** Naam liya to sirf wahi. "दोनों / सब" to jo bhi cabin mein hain. "वसीम को छोड़कर सब" to baaki. */
export function whoLeaves(text, here, partner) {
  const t = clean(text), { who, to } = parse(text), stay = who.filter((k) => new RegExp(`(?:${NAMES[k].source})\\s*${STAY}`, 'i').test(t)), named = who.filter((k) => !stay.includes(k));
  const other = named.filter((k) => k !== to && new RegExp(`(?:${NAMES[k].source})\\s*(?:को|ko)(?:\\s|$)`, 'i').test(t)), sent = to && other.length ? other : named; // "प्रेरणा, वसीम को बाहर भेजो": sirf Wasim
  if (sent.length) return sent;
  if (GROUP.test(t) || /khatam|खत्म|ख़त्म/i.test(t) || !here.length) return (here.length ? here : Object.keys(TEAM)).filter((k) => !stay.includes(k));
  const left = here.filter((k) => !stay.includes(k)); return left.includes(partner) ? [partner] : left;
}
const NOT_CALLED = /^\s*(ko|se|ne|ka|ki|ke|wala|aur|को|से|ने|का|की|के|वाला|और)(\s|$)/i;
const clean = (t) => t.normalize('NFC').replace(/[।.,!?;:"']/g, ' ').replace(/\s+/g, ' ').trim().replace(/(^|\s)(\S+)(\s+\2)+(?=\s|$)/g, '$1$2'); // "हेलो हेलो हेलो" = "हेलो"
const OPENER = /^((हेलो|हैलो|अरे|भाई|सुनो|सुनिए|यार|अच्छा|ओके|और|हां|हाँ|hello|hi|arre|bhai|suno|ok|accha)(\s+|$))+/i; // naam se pehle ke shabd
const EVERYONE = Object.keys(TEAM);

/** who: jinka naam aaya. to: jisse seedhe baat ki ja rahi hai ("वसीम, ..." haan; "वसीम को बोलो" nahi). */
export function parse(text) {
  const t = clean(text), hits = EVERYONE.map((k) => ({ k, m: NAMES[k].exec(t) })).filter((x) => x.m).sort((a, b) => a.m.index - b.m.index || b.m[0].length - a.m[0].length);
  const real = hits.filter((h, i) => !hits.some((o, j) => j < i && h.m.index < o.m.index + o.m[0].length)); // "डेटा मैनेजर" mein "मैनेजर" dobara nahi
  const who = real.map((h) => h.k);
  const to = real.find((h) => { const before = t.slice(0, h.m.index).replace(OPENER, '').trim(), after = t.slice(h.m.index + h.m[0].length); return !NOT_CALLED.test(after) && (before.split(' ').filter(Boolean).length <= 1 || !after.trim()); })?.k ?? null;
  const bare = clean(real.reduce((x, h) => x.replaceAll(h.m[0], ''), t)), n = t.split(' ').length;
  let kind = 'talk';
  if (R.yes.test(bare)) kind = 'yes';
  else if (R.no.test(bare)) kind = 'no';
  else if (!bare && to) kind = 'name';
  else if (n <= 10 && R.meet.test(t) && R.exit.test(t)) kind = 'meet-leave';
  else if (n <= 12 && R.meet.test(t) && R.enter.test(t)) kind = 'meet';
  else if (n <= 10 && R.everyone.test(t) && !who.length && !R.leave.test(t) && !R.more.test(t)) kind = 'meeting';
  else if (n <= 14 && !/कॉल|call|रूट|route|मैसेज|message/i.test(t) && goes(t, real)) kind = 'leave';
  else if (n <= 9 && R.come.test(t) && !R.more.test(bare.replace(/^((aur|और|dono|दोनों|tum|तुम|ko|को)\s+)+/i, ''))) kind = 'come';
  else if (R.hello.test(bare)) kind = 'hello';
  return { kind, who, to };
}

let asked = ''; // CEO ka pichhla sawal: jise uske liye bulaya, wo aakar wahi bataye
const wants = new Map();
const notes = []; // manzoori ke nateeje agle AI turn ko batane ke liye
const say = (who, text) => ({ who, text });
const ask = (a) => say(a.who, `${a.speech} कर दूं?`);

export async function decideAndSay(id, yes) {
  const a = await decide(id, yes);
  notes.push(`Manzoori: ${a.summary} => ${a.status}`);
  const next = pending()[0];
  return { lines: [say(a.who, a.result), ...(next ? [ask(next)] : [])], approval: next ?? null };
}

/** Claude ke shabdon se poore vaakya banate hi aage bhejta hai. Pehla tukda comma par bhi, taaki awaz jaldi shuru ho. */
export function sentences(send) {
  let b = '', first = true;
  const cut = (all) => { for (;;) { const m = (first ? /^[^।!?\n]{12,}?,(?=\s)|^[\s\S]*?[।!?\n]/ : /^[\s\S]*?[।!?\n]/).exec(b); if (!m) break; b = b.slice(m[0].length); out(m[0]); } if (all) { out(b); b = ''; } };
  const out = (t) => { t = t.trim(); if (/[\p{L}\p{N}]/u.test(t)) { first = false; send(t); } };
  return { add: (t) => { b += t; cut(false); }, end: () => cut(true) };
}
/** Boli hui baat ka har tukda onSay se jata hai; onSay na ho to lines mein lautta hai. */
async function speakLive(who, text, notes, extra, onSay) {
  if (!onSay) return chat(who, text, notes, extra);
  const s = sentences((t) => onSay(say(who, t))), r = await chat(who, text, notes, { ...extra, onText: s.add }); s.end(); return r;
}
/** Cabin mein aakar pehli baat. Claude se live; atak jaye to saada jumla. */
export async function arrive(who, all = false, onSay = null, signal = undefined) {
  if (!aiReady()) return { lines: [line(all ? 'all' : 'arrived', who)] };
  try {
    const news = all ? [] : untold(who), q = wants.get(who); wants.delete(who);
    const { text } = await speakLive(who, null, [q && !all ? `CEO ne ye poocha tha: "${q}". Ye tumhara kaam hai isliye tumhe bulaya gaya, tum cabin mein aa gaye ho. Seedha isi ka jawab do; dekhna pade to pehle chhota sa jumla bolo.${news.length ? ` ${news.join(' | ')}` : ''}` : news.length ? `CEO ne bulaya, tum cabin mein aa gaye ho aur "जी सर" bol chuke ho. Ab 1 se 3 vaakya mein pehle diye kaam ka asli nateeja batao, manzoori chahiye ho to maango. ${news.join(' | ')}` : all ? 'CEO ne poori team ko cabin mein bulaya, sab uthkar aa rahe hain. Tum sabki taraf se ek chhota jumla bolo. Report mat do.' : 'CEO ne tumhe cabin mein bulaya, tum uthkar aa rahe ho aur chalte hue jawab de rahe ho. Bas ek chhota swabhavik jumla bolo aur poochho kya kaam hai. Report mat do.'], { signal }, onSay);
    return onSay ? { lines: [] } : { lines: [say(who, text)] };
  } catch (e) { console.error('[ai]', e.message); return { lines: [say(who, `माफ़ कीजिए सर। ${explain(e)}`)] }; }
}

const quickly = (l, onSay) => { if (!onSay) return { lines: [l] }; onSay(l); return { lines: [] }; };
/** Bulaya: usi pal "जी सर", aur chal pada. Claude ka intezaar nahi, par use pata rehta hai. */
function called(who, ai, onSay) {
  if (ai) { getReady(who[0]); const old = notes.findIndex((n) => n.startsWith('CEO ne abhi')); if (old >= 0) notes.splice(old, 1); notes.push(`CEO ne abhi ${who.map((k) => TEAM[k].name).join(' aur ')} ko cabin mein bulaya. "जी सर" bol chuke, ab cabin mein hain. Dobara salaam mat karo.`); }
  // Pehle diye kaam ka nateeja ho to aakar wahi batata hai
  return { ...quickly(line('coming', who[0]), onSay), move: { to: 'cabin', who }, ...(ai && hasNews(who[0]) ? { arrive: { who: who[0] } } : {}) };
}

/** focus: jo manzoori abhi poochhi gayi hai, "haan" sirf usi par. here: cabin mein kaun hai. active: jisse abhi baat chal rahi hai. */
export async function command(text, { focus = null, here = [], active = null, signal } = {}, onSay = null) {
  const p = parse(text), meet = meetNow(), ai = aiReady();
  if (meet) here = meet.who;
  const partner = active ?? here[0] ?? null; // jisse baat chal rahi hai wahi sunega, chahe wo apni desk par ho
  log('ceo', text);
  if ((p.kind === 'yes' || p.kind === 'no') && focus && pending().some((a) => a.id === focus)) return decideAndSay(focus, p.kind === 'yes');
  if (p.kind === 'meet') {
    try { const who = await joinMeet(p.who.length ? p.who : EVERYONE); return { meet: true, notice: `${who.length} log Google Meet par aa rahe hain. Meet mein unhe Admit karein.` }; }
    catch (e) { return { notice: e.message, panel: 'setup' }; }
  }
  if (p.kind === 'meet-leave' || (p.kind === 'leave' && meet)) { await leaveMeet(p.who); return { notice: 'Meet se nikal gaye' }; }
  if (p.kind === 'meeting' && !meet) return { move: { to: 'cabin', who: EVERYONE }, arrive: { who: 'prerna', all: true } };
  if (p.kind === 'come' && !meet) {
    const who = p.who.length ? p.who : partner ? [partner] : ['prerna'], fresh = who.filter((k) => !here.includes(k));
    if (fresh.length) return called(fresh, ai, onSay);
  }
  // Naam lekar bulaya ("वसीम", "हेलो वसीम"): turant jawab, aur door ho to uthkar aata hai
  if ((p.kind === 'name' || p.kind === 'hello') && p.to && !meet) {
    if (!here.includes(p.to)) return called([p.to], ai, onSay);
    return quickly(line('here', p.to), onSay);
  }
  if (p.kind === 'hello' && ai && !meet && /^(हेलो|हैलो|हाय|hello|hi)$/i.test(clean(text))) return quickly(line('here', partner ?? 'prerna'), onSay);
  const who = p.to ?? (p.kind === 'come' ? p.who[0] : null) ?? partner ?? 'prerna';
  const back = p.kind === 'leave' ? { move: { to: 'desk', who: whoLeaves(text, here, partner) } } : {};
  if (p.kind === 'leave') return { ...quickly(line('leave', back.move.who[0]), onSay), ...back }; // kaha to turant jata hai
  if (!ai) return ['come', 'name'].includes(p.kind) ? { lines: [line('here', who)] } : p.kind === 'hello' ? { lines: [line('hello', who)] } : offline(text, who, snapshot());
  // Insaan ki tarah: pehle sochne ki awaz, der lage to "rukiye, dekhta hoon", bahut der lage to "bas ek second"
  if (p.kind === 'talk' && !R.small.test(clean(text))) asked = text.slice(0, 300);
  const t0 = Date.now(); let nod = null, first1 = 0, still = 0;
  const fill = (kind, ms, then) => { clearTimeout(nod); nod = setTimeout(() => { onSay({ ...(typeof kind === 'string' ? line(kind, who) : kind), nod: true }); then?.(); }, ms); };
  const waiting = () => { if (still++ < 2) fill('still', 9000, waiting); };
  const first0 = onSay && !meet && !R.small.test(clean(text)) ? react(text, who) : undefined; // baat ke hisaab se; jahan koi awaz ajeeb lage wahan chup
  if (first0) fill(first0, 40, () => fill('look', 4000, waiting)); else if (first0 === null) fill('look', 2600, waiting);
  const tell = onSay && ((l) => { if (!first1) { first1 = Date.now() - t0; console.log(`[der] ${who} ${first1} ms`); } clearTimeout(nod); onSay(l); if (!meet) waiting(); });
  try {
    const n = notes.splice(0); if (meet) n.push('Ye baat Google Meet par ho rahi hai, tum Meet mein ho'); if (first0) n.push(`Tum abhi itna bol chuke ho: "${first0.text}". Theek iske aage se bolo, ise dohrao mat`);
    const r = await speakLive(who, text, n, { here, signal }, tell), first = r.approvals[0] ?? null, come = meet ? [] : r.come.filter((k) => !here.includes(k));
    if (come.length && asked) wants.set(come[0], asked);
    return { lines: onSay ? [] : [say(who, r.text)], ...back, ...(come.length ? { move: { to: 'cabin', who: come }, arrive: { who: come[0] } } : r.leave && here.includes(who) && !meet ? { move: { to: 'desk', who: [who] } } : {}), ...(first ? { approval: first } : {}) };
  } catch (e) { console.error('[ai]', e.message); return { lines: [say(who, `माफ़ कीजिए सर। ${explain(e)}`)], ...back }; } finally { clearTimeout(nod); }
}
/** Claude juda nahi: jo pakka samajh aaye uska chhota jawab, baaki par saaf bol do. Andaze se report kabhi nahi. */
async function offline(text, who, s) {
  if (R.routes.test(text)) {
    try { const r = await propose('send_routes', {}); return r.status === 'pending' ? { lines: [ask(r.approval)], approval: r.approval } : { lines: [say('pratham', r.approval.result)] }; }
    catch (e) { return { lines: [say('pratham', `सर, रूट नहीं भेज पाया। ${e.message}`)] }; }
  }
  const a = basic(text, s);
  if (a) return { lines: [a] };
  if (R.report.test(text) && clean(text).split(' ').length <= 9) return { lines: [say(who, report(who, s))] };
  return { lines: [line('noAi', who)] };
}

export const actionList = () => Object.entries(ACTIONS).filter(([, a]) => !a.always).map(([type, a]) => ({ type, who: a.who, label: a.label }));
