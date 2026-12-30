// Bulane par turant hunkaar (coming, here, hello, think, look, still, wait, leave): insaan bhi naam sunte hi "जी सर" bolta hai, soch kar nahi. Asli jawab hamesha Claude se live.
// Baaki jumle sirf tab jab Claude juda na ho. [mard, aurat]
import { config } from './config.js';
const F = { prerna: true, saloni: true };
const L = {
  coming: [['जी सर, आ रहा हूं।', 'जी सर, आ रही हूं।'], ['जी सर, बस एक सेकंड।', 'जी सर, बस एक सेकंड।'], ['आया सर।', 'आई सर।']],
  arrived: [['जी सर, बताइए।', 'जी सर, बताइए।'], ['जी सर, आपने बुलाया?', 'जी सर, आपने बुलाया?'], [`जी ${config.ceoHindi} सर, क्या काम है?`, `जी ${config.ceoHindi} सर, क्या काम है?`]],
  here: [['जी सर, यहीं हूं। बोलिए।', 'जी सर, यहीं हूं। बोलिए।'], ['हां सर, बताइए।', 'हां सर, बताइए।']],
  // Pehli pratikriya: sawal, kaam, pareshani ya salah ke hisaab se. "अच्छा" har baat par nahi.
  count: [['एक सेकंड, देख लूं...', 'एक सेकंड, देख लूं...'], ['अभी देखकर बताता हूं।', 'अभी देखकर बताती हूं।'], ['रुकिए, सही नंबर देखता हूं।', 'रुकिए, सही नंबर देखती हूं।']],
  why: [['इसकी वजह देखनी पड़ेगी...', 'इसकी वजह देखनी पड़ेगी...'], ['वजह देखता हूं...', 'वजह देखती हूं...']],
  advice: [['सोचकर बताता हूं...', 'सोचकर बताती हूं...'], ['इसमें दो बातें देखनी होंगी...', 'इसमें दो बातें देखनी होंगी...'], ['सच बताऊं तो...', 'सच बताऊं तो...']],
  order: [['एक बार पूरा देख लेता हूं...', 'एक बार पूरा देख लेती हूं...'], ['जी, समझ गया...', 'जी, समझ गई...'], ['सुन लिया सर, एक सेकंड...', 'सुन लिया सर, एक सेकंड...']],
  trouble: [['ओह...', 'ओह...'], ['ये तो ठीक नहीं है, देखता हूं।', 'ये तो ठीक नहीं है, देखती हूं।'], ['अरे, कहां अटका देखता हूं।', 'अरे, कहां अटका देखती हूं।']],
  look: [['रुकिए, मैं ठीक से देख लेता हूं।', 'रुकिए, मैं ठीक से देख लेती हूं।'], ['एक मिनट सर, देखकर बताता हूं।', 'एक मिनट सर, देखकर बताती हूं।'], ['रुकिए, अभी देखता हूं।', 'रुकिए, अभी देखती हूं।']],
  still: [['थोड़ा और वक़्त लग रहा है सर।', 'थोड़ा और वक़्त लग रहा है सर।'], ['देख रहा हूं सर, थोड़ा रुकिए।', 'देख रही हूं सर, थोड़ा रुकिए।']],
  wait: [['जी सर, सुन रहा हूं। बस एक सेकंड।', 'जी सर, सुन रही हूं। बस एक सेकंड।'], ['हां सर, यहीं हूं, देख रहा हूं।', 'हां सर, यहीं हूं, देख रही हूं।']],
  all: [['सर, सब आ गए हैं। किससे शुरू करें?', 'सर, सब आ गए हैं। किससे शुरू करें?']],
  leave: [['ठीक है सर।', 'ठीक है सर।'], ['जी सर, चलता हूं।', 'जी सर, चलती हूं।']],
  hello: [['नमस्ते सर। सब बढ़िया, आप बताइए।', 'नमस्ते सर। सब बढ़िया, आप बताइए।'], ['ठीक हूं सर, आप कैसे हैं?', 'ठीक हूं सर, आप कैसे हैं?']],
  noAi: [['सर, इसका जवाब देने के लिए क्लॉड जोड़ना होगा। सेटअप में उसकी चाबी डाल दीजिए, फिर मैं ये कर दूंगा।', 'सर, इसका जवाब देने के लिए क्लॉड जोड़ना होगा। सेटअप में उसकी चाबी डाल दीजिए, फिर मैं ये कर दूंगी।']],
};
const last = {};
export const isF = (who) => Boolean(F[who]);
export function line(kind, who) {
  const all = L[kind], k = kind + who; let i = Math.floor(Math.random() * all.length);
  if (all.length > 1 && i === last[k]) i = (i + 1) % all.length;
  last[k] = i;
  return { who, text: all[i][F[who] ? 1 : 0] };
}
const KIND = [
  ['order', /(रोज़|रोज|हर (दिन|हफ़?्ते|सोमवार|महीने)|डेली|बजे|roz|daily|baje).*(देना|करना|भेजना|दिखाना|लाना|बताना|dena|karna|bhejna|dikhana|batana)[\s।.!]*$/i],
  ['trouble', /खराब|ख़राब|बेकार|गड़बड़|गलत|ग़लत|परेशान|दिक्कत|नुकसान|घाटा|शिकायत|गुस्सा|नहीं (हो|चल|आ) (रह|पा)|डूब|kharab|bekar|galat|problem|dikkat|nuksan/i],
  ['why', /क्यों|क्यूं|किस वजह|वजह क्या|kyo+n?\b|kyu/i],
  ['advice', /चाहिए क्या|क्या करना चाहिए|कैसा रहेगा|सही रहेगा|ठीक रहेगा|क्या लगता|सलाह|राय|क्या करें|क्या करूं|बढ़ा दूं|kaisa rahega|kya lagta|salah|kya kare/i],
  ['count', /कितन|टोटल|हिसाब|रिपोर्ट|खर्चा? हुआ|कब |कौन|कहां|कहाँ|लिस्ट|kitn|total|report|hisab|kab |kaun|kaha/i],
  ['order', /(दो|करो|करना|बनाओ|बना दो|लाओ|भेजो|निकालो|लगाओ|बताओ|दिखाओ|लिखो|लिख लो|कीजिए|दीजिए|रखो|डालो|हटाओ|do|karo|banao|lao|bhejo|likho|dikhao)[\s।.!]*$/i],
];
const recent = []; // pichhle teen dobara nahi, kisi ke bhi
/** Baat ke hisaab se pehli awaz. null = is baat par chup rehna hi swabhavik hai (gap-shap, khabar). */
export function react(text, who) {
  const k = KIND.find(([, re]) => re.test(text))?.[0]; if (!k) return null;
  const left = L[k].map((x) => x[F[who] ? 1 : 0]).filter((t) => !recent.includes(t)); if (!left.length) return null;
  const t = left[Math.floor(Math.random() * left.length)]; recent.push(t); if (recent.length > 3) recent.shift(); return { who, text: t };
}
const QUICK = ['coming', 'here', 'hello', 'count', 'why', 'advice', 'order', 'trouble', 'look', 'still', 'wait', 'leave'];
export const quick = (team) => team.flatMap((who) => QUICK.flatMap((k) => L[k].map((x) => [who, x[F[who] ? 1 : 0]])));
export const common = (team) => team.flatMap((who) => Object.keys(L).filter((k) => k !== 'all' || who === 'prerna').flatMap((k) => L[k].map((x) => [who, x[F[who] ? 1 : 0]])));
