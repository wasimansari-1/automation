// Report ki boli. Devanagari isliye ki Hindi TTS voice ise sahi padhti hai.
const L = 100_000, CR = 10_000_000;
export function rs(n) {
  n = Math.round(Number(n) || 0);
  const neg = n < 0; n = Math.abs(n);
  const p = [];
  if (n >= CR) { p.push(`${Math.floor(n / CR)} करोड़`); n %= CR; }
  if (n >= L) { p.push(`${Math.floor(n / L)} लाख`); n %= L; }
  if (n >= 1000) { p.push(`${Math.floor(n / 1000)} हज़ार`); n %= 1000; }
  if (n || !p.length) p.push(String(n));
  return `${neg ? 'माइनस ' : ''}${p.join(' ')} रुपये`;
}
const stamp = (iso) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('hi-IN-u-nu-latn', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  const h = +p.hour, m = +p.minute, part = h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात';
  return `${p.day} ${p.month}, ${part} ${h % 12 || 12} ${m ? `बजकर ${m} मिनट` : 'बजे'}`;
};
const fresh = (at) => at && Date.now() - Date.parse(at) < 20 * 60_000;

const noCrm = 'सर, CRM अभी जुड़ा नहीं है, इसलिए मैं कोई आंकड़ा नहीं बता सकता।';
const raw = {
  prerna(s) {
    if (!s.crm) return noCrm;
    const { today: t, yesterday: y, month: m } = s.crm, g = s.growth;
    return [
      `सर, आज ${t.received} नई कॉल आईं, ${t.closed} बंद हुईं और ${t.canceled} कैंसिल हुईं। कुल ${s.crm.open.length} कॉल पेंडिंग हैं।`,
      `कल ${y.closed} कॉल बंद हुई थीं और ${rs(y.collection)} कलेक्शन आया था।`,
      `इस महीने अब तक ${rs(m.collection)} आए हैं। इसी रफ़्तार से महीना लगभग ${rs(g.projected)} पर बंद होगा।`,
      g.cancelRate >= 15 ? `सबसे बड़ी दिक्कत कैंसिलेशन है, इस महीने ${g.cancelRate} प्रतिशत कॉल कैंसिल हुई हैं।` : null,
      s.crm.quality.stale ? `और ${s.crm.quality.stale} कॉल सात दिन से ज़्यादा पुरानी पड़ी हैं।` : null,
    ].filter(Boolean).join(' ');
  },
  wasim(s) {
    const a = s.ads;
    if (!a) return 'सर, मेटा ऐड्स अकाउंट अभी जुड़ा नहीं है, इसलिए ऐड के आंकड़े मेरे पास नहीं हैं।';
    const best = a.campaigns.filter((c) => c.costPerResult && c.spend >= 300).sort((x, y) => x.costPerResult - y.costPerResult)[0];
    return [
      fresh(s.adsAt) ? null : `सर, ये ऐड के आंकड़े ${stamp(s.adsAt)} के हैं।`,
      a.today ? `आज ${rs(a.today.spend)} खर्च हुए और ${a.today.chats + a.today.forms} पूछताछ आईं।` : null,
      a.yesterday ? `कल ${rs(a.yesterday.spend)} खर्च हुए थे और ${a.yesterday.chats + a.yesterday.forms} पूछताछ आई थीं।` : null,
      `अभी ${a.active.length} कैंपेन चालू है${a.dailyBudget != null ? `, रोज़ का बजट ${rs(a.dailyBudget)} है` : ''}।`,
      best ? `पिछले तीस दिन में सबसे सस्ती पूछताछ "${best.name}" से आई, लगभग ${Math.round(best.costPerResult)} रुपये की एक।` : null,
    ].filter(Boolean).join(' ');
  },
  varun(s) {
    if (!s.crm) return noCrm;
    const { today: t, yesterday: y, month: m, unpaid: u } = s.crm, spend = s.ads?.month.spend;
    return [
      `सर, आज ${rs(t.collection)} कलेक्शन दर्ज हुआ है। कल ${rs(y.collection)} था।`,
      `महीने का कुल ${rs(m.collection)}, जिसमें ${rs(m.online)} ऑनलाइन और ${rs(m.cash)} कैश है।`,
      s.expenses.month ? `दर्ज खर्चे ${rs(s.expenses.month)} हैं।` : 'खर्चे और सैलरी अभी दर्ज नहीं हैं, इसलिए मुनाफ़ा नहीं बता सकता।',
      s.expenses.month && spend != null ? `ऐड खर्च भी घटाकर ${rs(m.collection - s.expenses.month - spend)} बचते हैं।` : null,
      u.n ? `${u.n} बंद कॉल का पेमेंट CRM में दर्ज नहीं है, कीमत ${rs(u.value)}।` : null,
    ].filter(Boolean).join(' ');
  },
  pratham(s) {
    if (!s.crm) return noCrm.replace('सकता', 'सकती');
    const { open, routes: r, techs, cancelAlert: w } = s.crm, freshCalls = open.filter((c) => !c.stale);
    return [
      `सर, ${open.length} कॉल पेंडिंग हैं। इनमें ${freshCalls.length} ताज़ा हैं और ${open.length - freshCalls.length} पुरानी।`,
      r.routes.length ? `ताज़ा कॉल का रूट तैयार है: ${r.routes.map((x) => `${x.tech} की ${x.stops.length + x.unclear.length}`).join(', ')}।` : null,
      r.swaps.length ? `${r.swaps.length} कॉल पास वाले टेक्नीशियन को देने से चक्कर बचेगा।` : null,
      w ? `${w.name} की ${w.of} में से ${w.canceled} कॉल कैंसिल हुई हैं, यानी ${w.rate} प्रतिशत, जबकि टीम का औसत ${w.team} है। वजह पूछनी चाहिए।` : null,
      techs[0]?.collection ? `इस महीने सबसे ज़्यादा कलेक्शन ${techs[0].name} का है, ${rs(techs[0].collection)}।` : null,
    ].filter(Boolean).join(' ');
  },
  saloni(s) {
    if (!s.crm) return noCrm;
    const q = s.crm.quality;
    return [
      `सर, मैंने पिछले नब्बे दिन की ${q.checked} कॉल जांची हैं।`,
      `${q.badPhone} में फ़ोन नंबर गलत है और ${q.shortAddress} में पता अधूरा है।`,
      q.orphans ? `${q.orphans} पेंडिंग कॉल ऐसे टेक्नीशियन के नाम हैं जो अब लिस्ट में ही नहीं हैं। ये किसी को दिखती नहीं होंगी, इन्हें दोबारा बांटना चाहिए।` : null,
      q.openDuplicates ? `${q.openDuplicates} ग्राहक की एक से ज़्यादा कॉल खुली हैं।` : null,
      `${q.repeatCustomers} ग्राहकों ने एक से ज़्यादा बार सर्विस ली है।`,
    ].filter(Boolean).join(' ');
  },
};
const old = (s) => (s.crm && !(fresh(s.crmAt) && s.crm.day === s.day) ? `सर, मेरे पास ${stamp(s.crmAt)} तक के आंकड़े हैं। ` : '');
/** caveat=false: meeting mein ek hi baar bolna kaafi hai */
export const report = (who, s, caveat = true) => (caveat && who !== 'wasim' ? old(s) : '') + raw[who](s);
export const targetLine = (s) => {
  if (!s.crm) return noCrm;
  const g = s.growth;
  if (!g.ticket) return 'सर, इस महीने अभी कोई कॉल बंद नहीं हुई, इसलिए लक्ष्य का हिसाब नहीं निकल सकता।';
  const far = g.callsNeededPerDay > g.closedPerDay * 3;
  return `${old(s)}सर, सीधी बात। लक्ष्य ${rs(g.target)} है और हम अभी ${g.percent} प्रतिशत पर हैं। औसत कॉल ${rs(g.ticket)} की है, तो लक्ष्य के लिए रोज़ लगभग ${g.callsNeededPerDay} कॉल बंद करनी होंगी। अभी रोज़ ${g.closedPerDay} हो रही हैं। ${far ? 'एक महीने में ये संभव नहीं दिखता। ' : ''}पहले कैंसिलेशन घटाते हैं, फिर औसत बिल बढ़ाते हैं, फिर टेक्नीशियन और ऐड साथ में बढ़ाते हैं।`;
};

/** Claude ke bina: jo poocha sirf uska chhota jawab. Samajh na aaye to null, andaze se report nahi. */
export function basic(text, s) {
  const has = (re) => re.test(text), c = s.crm, a = s.ads;
  const w = has(/\bkal\b|कल/i) ? ['yesterday', 'कल'] : has(/mahin|month|महीन|मंथ/i) ? ['month', 'इस महीने'] : ['today', 'आज'];
  const ask = has(/kitn|kya|kaun|bata|batao|dikha|कितन|क्या|कौन|बता|कहां|kahan|report|रिपोर्ट/i);
  if (!ask) return null;
  const say = (who, t, from = c) => ({ who, text: from ? (from === c ? old(s) : '') + t() : from === c ? noCrm : 'सर, ऐड अकाउंट अभी जुड़ा नहीं है।' });
  if (has(/\bads?\b|ऐड|एड |विज्ञापन|campaign|कैंपेन|enquiry|इंक्वायरी|पूछताछ/i)) {
    if (has(/budget|बजट/i)) return say('wasim', () => `सर, चालू ऐड का रोज़ का बजट ${rs(a.dailyBudget)} है।`, a);
    if (has(/kharch|खर्च|enquiry|इंक्वायरी|पूछताछ|kitn|कितन/i)) return say('wasim', () => `${w[1]} ${rs(a[w[0]].spend)} खर्च हुए और ${a[w[0]].chats + a[w[0]].forms} पूछताछ आईं।`, a);
  }
  if (has(/target|टारगेट|lakshya|लक्ष्य/i)) return { who: 'prerna', text: targetLine(s) };
  if (has(/collection|कलेक्शन|kamai|कमाई|paisa|पैसा|पैसे/i)) return say('varun', () => `सर, ${w[1]} ${rs(c[w[0]].collection)} आए हैं।`);
  if (has(/call|कॉल/i)) {
    if (has(/pending|पेंडिंग|baaki|baki|बाकी|khuli|खुली/i)) return say('pratham', () => `सर, ${c.open.length} कॉल पेंडिंग हैं।`);
    if (has(/cancel|कैंसिल|कैंसल/i)) return say('pratham', () => `${w[1]} ${c[w[0]].canceled} कॉल कैंसिल हुईं।`);
    if (has(/band|close|बंद|क्लोज/i)) return say('pratham', () => `${w[1]} ${c[w[0]].closed} कॉल बंद हुईं।`);
    return say('pratham', () => `${w[1]} ${c[w[0]].received} नई कॉल आईं।`);
  }
  return null;
}
