// Sunna: browser ka SpeechRecognition. Bolna: server ki awaz (Sarvam / ElevenLabs / local), na mile to browser ki.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = Boolean(SR);
const FEMALE = { prerna: true, saloni: true }, PHONE = /Android|iPhone|iPad/i.test(navigator.userAgent);

let useServer = false, run = 0, stopNow = null, voices = [], ctx = null, meter = null, buf = null;
let meet = null, out = null;
/** Meet chal raha ho to awaz Meet mein jaati hai; yahan sirf honth hilte hain. */
export const setMeet = (who) => { meet = who; if (out) out.gain.value = who ? 0 : 1; };
let kind = 'browser';
/** Cloud awaz sabse upar, phir Edge ki natural awaz, phir computer wali. */
export const setServerVoice = (k) => { kind = k; useServer = k === 'eleven' || k === 'sarvam' || (k === 'local' && !hasNatural()); };
const load = () => { voices = window.speechSynthesis?.getVoices().filter((v) => /^hi/i.test(v.lang)) ?? []; setServerVoice(kind); };

const unlock = () => { if (!ctx) { ctx = new AudioContext(); meter = ctx.createAnalyser(); meter.fftSize = 512; buf = new Float32Array(512); out = ctx.createGain(); out.gain.value = meet ? 0 : 1; meter.connect(out); out.connect(ctx.destination); if (output()) ctx.setSinkId?.(output()).catch(() => {}); } if (ctx.state !== 'running' && !held) ctx.resume().catch(() => {}); };
let held = false, micCtx = null; // held: CEO beech mein bole, team ki awaz usi pal ruki hui hai
/** Awaz wahin rok do / wahin se chalu karo. */
export function freeze() { if (held) return; held = true; ctx?.suspend(); window.speechSynthesis?.pause(); }
export function release() { if (!held) return; held = false; ctx?.resume(); window.speechSynthesis?.resume(); }
export const isHeld = () => held;
let opened = false; // iPhone: browser ki awaz bhi pehle tap ke andar hi khulti hai
const open = () => { unlock(); if (!opened && PHONE && window.speechSynthesis) { opened = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } };
for (const e of ['pointerdown', 'touchend', 'keydown']) addEventListener(e, open); // browser pehle click ke baad hi awaz chalne deta hai
let fake = false;
/** Abhi kitni zor se bol rahe hain: honth isi se hilte hain. */
export function level() {
  if (held) return 0;
  if (fake) return 0.05 + 0.05 * Math.sin(performance.now() / 70);
  if (!meter) return 0;
  meter.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; return Math.sqrt(s / buf.length);
}
let quit = new AbortController();
export function stop() { release(); run++; quit.abort(); quit = new AbortController(); window.speechSynthesis?.cancel(); stopNow?.(); }

// Edge browser ki apni Hindi "Natural" awazein: free, insaani lehja. Ek hi awaz do logon ki ho to sur aur raftaar thodi alag.
const natural = () => voices.filter((v) => /natural/i.test(v.name));
const MAN = /madhur|मधुर|आरव|अर्जुन|कुणाल|रेहान|aarav|arjun|kunal|rehaan|hemant|rishi|\bmale/i, TUNE = { prerna: [0, 1, 1.06], saloni: [1, 1.12, 1], wasim: [0, 1.04, 1.08], varun: [1, 0.88, 0.97], pratham: [2, 1.14, 1.05] };
export const hasNatural = () => natural().length > 0;
let spoken = false; // server ki awaz na aane par browser bol raha hai
function browserSay(who, text) {
  return new Promise((res) => {
    spoken = true;
    if (!window.speechSynthesis) return res();
    const u = new SpeechSynthesisUtterance(text), all = natural().length ? natural() : voices, mine = all.filter((v) => MAN.test(v.name) !== Boolean(FEMALE[who])), [n, pitch, rate] = TUNE[who];
    const v = mine[n % (mine.length || 1)] ?? all[0]; if (v) u.voice = v; u.lang = 'hi-IN';
    if (n < mine.length) u.rate = rate; else { u.pitch = pitch; u.rate = rate; }
    let left = 4000 + text.length * 160; const t = setInterval(() => { if (!held && (left -= 200) <= 0) end(); }, 200); // kuch browser "end" event nahi bhejte
    function end() { clearInterval(t); fake = spoken = false; stopNow = null; res(); }
    u.onstart = () => { fake = true; }; u.onend = u.onerror = end; stopNow = end; speechSynthesis.speak(u);
  });
}
load(); window.speechSynthesis?.addEventListener?.('voiceschanged', load);
async function fetchVoice(who, text) {
  const r = await fetch('/api/tts', { signal: quit.signal, method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who, text }) });
  if (!r.ok) throw new Error('tts');
  unlock();
  return ctx.decodeAudioData(await r.arrayBuffer());
}
/** Awaz ke aage-peeche ki khaali chuppi: tukde judte waqt yahi "tootna" lagti hai. */
function edges(b) {
  const d = b.getChannelData(0), n = d.length; let a = 0, z = n - 1;
  while (a < n && Math.abs(d[a]) < 0.012) a++; while (z > a && Math.abs(d[z]) < 0.012) z--;
  const from = Math.max(0, a / b.sampleRate - 0.03); return [from, Math.min(b.duration, z / b.sampleRate + 0.06) - from];
}
let clock = 0; // pichhla tukda kab khatam hoga: agla theek wahin se, bina jhatke
async function play(buffer, gap) {
  // Phone call ya mic ke baad browser awaz ka raasta band kar deta hai: khol kar hi bajao, na khule to false (browser ki awaz bolegi)
  const mine = run;
  for (let i = 0; ctx.state !== 'running' && !held && i < 15; i++) { unlock(); await new Promise((f) => setTimeout(f, 100)); }
  if (mine !== run) return true;
  if (ctx.state !== 'running' && !held) return false;
  return new Promise((res) => {
    const [from, len] = edges(buffer), src = ctx.createBufferSource(); src.buffer = buffer; src.connect(meter);
    const at = Math.max(ctx.currentTime + 0.01, clock + gap); clock = at + len;
    const mineEnd = clock, t = setInterval(() => { if (held) return; if (ctx.currentTime >= mineEnd - 0.06) return end(); if (ctx.state === 'running') stuck = 0; else { unlock(); if (++stuck > 150) end(); } }, 20); src.onended = () => end(); // agla tukda thoda pehle taiyaar. Ghadi awaz ki hi, taaki beech mein rukne par bhi sahi rahe
    let over = false, stuck = 0; function end() { if (over) return; over = true; clearInterval(t); stopNow = null; res(true); }
    stopNow = () => { try { src.stop(); } catch { /* shuru nahi hua tha */ } clock = 0; end(); }; src.start(at, from, len);
  });
}
/** Chhote vaakya saath jod dete hain, taaki lehja toote nahi. */
export function pieces(text) {
  const out = [];
  for (const s of (text.match(/[^।!?]+[।!?]?/g) ?? [text]).map((x) => x.trim()).filter(Boolean)) { if (out.length && out.at(-1).length < 28) out[out.length - 1] += ` ${s}`; else out.push(s); }
  return out;
}
const told = [], words = (t) => t.toLowerCase().replace(/[।.,!?;:"'-]/g, ' ').split(/\s+/).filter(Boolean);
/** Mic ne team ki hi awaz to nahi suni? (speaker par chalate waqt) */
export function echo(t) {
  const near = new Set(told.filter((x) => Date.now() - x.at < 20_000).flatMap((x) => words(x.text))), w = words(t);
  return w.length > 0 && w.filter((x) => near.has(x)).length / w.length >= 0.7;
}
/** Awaz kahan se aaye: khaali = computer ki default. */
export async function setOutput(id) { try { localStorage.output = id; } catch { /* private window */ } if (ctx?.setSinkId) await ctx.setSinkId(id); }
export async function outputs() { return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default'); }
export const output = () => { try { return localStorage.output ?? ''; } catch { return ''; } };
/** Tukde aate jate hain, awaz bina ruke chalti jati hai. onStart: pehli awaz nikalte hi. */
export function speaker(who, onStart) {
  const mine = run, list = []; let closed = false, poke = () => {};
  const get = (text) => { const b = useServer ? fetchVoice(who, text) : null; b?.catch(() => {}); return { text, b }; };
  const work = (async () => {
    for (let i = 0; ; i++) {
      while (i >= list.length) { if (closed) { if (i && meet?.includes(who)) await new Promise((f) => setTimeout(f, 1200)); return true; } await new Promise((f) => { poke = f; }); if (mine !== run) return false; }
      let b = null; if (list[i].b) { try { b = await list[i].b; } catch { /* neeche browser ki awaz */ } }
      if (mine !== run) return false;
      onStart?.(i); told.push({ at: Date.now(), text: list[i].text }); told.splice(0, told.length - 8);
      if (b && meet?.includes(who)) { await fetch('/api/meet/say', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ who, text: list[i].text }) }).catch(() => {}); if (mine !== run) return false; }
      const played = b && await play(b, i ? (/[,،]\s*$/.test(list[i - 1].text) ? 0.09 : 0.24) : 0);
      if (mine !== run) return false;
      if (!played) await browserSay(who, list[i].text);
      if (mine !== run) return false;
    }
  })();
  return { push: (t) => { list.push(get(t)); poke(); }, end: () => { closed = true; poke(); return work; } };
}
export function say(who, text, onStart) { const s = speaker(who, onStart); for (const p of pieces(text)) s.push(p); return s.end(); }

const PAUSE = 320; // adhoora vaakya pehle chala jaye to agla tukda usi mein jud jata hai (main.jsx send)
/** Mic tab tak khula rehta hai jab tak band na karein. Chrome beech-beech mein khud band karta hai, isliye turant dobara khulta hai. */
/** Bolte waqt bhi sun sakte hain? Phone par nahi. Browser ki apni awaz par bhi nahi: use mic se kaata nahi ja sakta, team apni hi awaz ko CEO samajhkar chup ho jati thi. */
export const duplex = () => !PHONE && !meet && useServer && !spoken;
// Kitni chuppi par baat poori maani jaye. Sirf naam liya ho, ya "को / और / में" par ruke hon, to CEO abhi aage bolega
const DONE = /(^|\s)(है|हैं|हूं|हूँ|था|थी|थे|दो|करो|कर|लो|लाओ|बताओ|दिखाओ|भेजो|बनाओ|लिखो|निकालो|रुको|आओ|जाओ|हुआ|हुई|हुए|चाहिए|दीजिए|कीजिए|बताइए|गया|गई|गए|रहा|रही|रहे|होगा|होगी|करना|देना|क्या|क्यों|hai|hain|do|karo|batao|dikhao|bhejo|banao|likho|chahiye|hua|gaya|kya)[।.?!]*$/i; // vaakya poora lagta hai
const quiet = (t) => (words(t).length >= 3 && DONE.test(t.trim()) ? 280 : /(^|\s)(को|से|का|की|के|और|तो|में|पर|कि|मेरे|मुझे|एक|ko|se|ka|ki|ke|aur|to|me|mein|par)$/i.test(t.trim()) ? 900 : words(t).length <= 2 ? 650 : 500);
let heardAt = 0;
/** CEO isi pal bol rahe hain? Tab "जी, एक सेकंड" beech mein nahi bolna. */
export const ceoTalking = () => Date.now() - heardAt < 250;
const same = (a, b) => words(a).join(' ') === words(b).join(' ');
export function listener({ onText, onHearing, onState, onError, speaking, onLevel = () => {}, careful = () => false, playing = () => false, onBarge = () => {}, onFalse = () => {} }) {
  if (!SR) return null;
  let rec = null, want = false, paused = false, dead = 0, said = '', timer = 0, line = null, ears = null, voiceAt = 0, resultAt = 0, settle = () => {}, sure = () => false, prev = null; // prev: isi baat ka jo hissa pehle hi bhej diya
  // Mic ek hi baar khulta hai aur khula rehta hai. Bluetooth headphone baar-baar mode na badle, warna awaz tootti hai.
  const hold = async () => {
    if (PHONE || line?.readyState === 'live' || !navigator.mediaDevices?.getUserMedia) return;
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); if (want) [line] = s.getAudioTracks(); else s.getTracks().forEach((t) => t.stop()); } catch { line = null; }
  };
  // Mic ki seedhi awaz: Google ke shabd aane se bahut pehle pata chal jata hai ki CEO bolna shuru ya band kar chuke
  const watch = () => {
    if (ears || line?.readyState !== 'live') return;
    unlock(); micCtx ??= new AudioContext(); micCtx.resume(); const src = micCtx.createMediaStreamSource(new MediaStream([line])), an = micCtx.createAnalyser(), b = new Float32Array(1024); an.fftSize = 1024; src.connect(an); let floor = 0.004, since = 0, lastLoud = 0, guard = 2, heldAt = 0, calm = 0;
    const t = setInterval(() => {
      an.getFloatTimeDomainData(b); let s = 0; for (const v of b) s += v * v; const rms = Math.sqrt(s / b.length), now = Date.now(), loud = rms > Math.max(0.01, floor * 3) * (held ? 1 : speaking() ? guard : 1);
      floor = Math.min(0.03, floor + (rms - floor) * (loud ? 0.002 : 0.05)); if (loud) voiceAt = heardAt = now;
      // Team bol rahi hai aur CEO ne bolna shuru kiya (150 ms lagatar awaz): awaz usi pal ruk jati hai. Shabd na nikle to wahin se aage.
      if (loud) { if (now - lastLoud > 90) since = now; lastLoud = now; }
      if (!held) { heldAt = 0; if (loud && duplex() && playing() && now - since >= 150) { freeze(); heldAt = now; onBarge(); } else if (guard > 2 && now - calm > 60_000) { guard = Math.max(2, guard - 0.5); calm = now; } }
      else if (heldAt && !said.trim() && now - Math.max(lastLoud, heldAt) > 900 || heldAt && !said.trim() && now - heldAt > 6000) { guard = Math.min(5, guard + 0.75); calm = now; heldAt = 0; release(); onFalse(); }
      onLevel(now - voiceAt < 160 ? Math.min(1, 0.25 + rms * 7) : 0);
      if (said.trim() && !careful() && resultAt - voiceAt < 3000 && now - voiceAt > quiet(said) && now - resultAt > (sure() ? 80 : quiet(said) < 300 ? 220 : 400)) settle();
    }, 30);
    ears = () => { clearInterval(t); src.disconnect(); onLevel(0); ears = null; };
  };
  const drop = () => { ears?.(); line?.stop(); line = null; };
  const flush = () => { clearTimeout(timer); const t = said.trim(), p = prev; said = ''; prev = null; onHearing(false); if (t) onText(t, p); };
  const begin = () => {
    if (rec || !want || paused) return;
    rec = new SR(); rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = !PHONE; rec.maxAlternatives = 1; said = ''; prev = null;
    const born = Date.now(); let base = 0, sent = null, all = false, n = 0;
    if (!line) { rec.onspeechstart = () => onLevel(0.6); rec.onspeechend = () => onLevel(0); } // phone: mic ek hi jagah khul sakta hai
    // Google ne abhi pakka nahi kiya to bhi bhej do; baad mein shabd badhe ya badle to wahi baat sudhar kar jati hai
    const push = () => { if (all) { base = n; sent = null; } else sent = said.trim(); flush(); }; settle = push; sure = () => all;
    rec.onresult = (e) => {
      clearTimeout(timer); let t = '', done = true; resultAt = Date.now();
      for (let i = base; i < e.results.length; i++) { const x = e.results[i][0].transcript; done &&= e.results[i].isFinal; if (!(speaking() && echo(x))) t += ` ${x}`; }
      n = e.results.length; all = done;
      if (sent && (same(t, sent) || words(sent).join(' ').startsWith(words(t).join(' ')))) { said = ''; prev = null; if (done) { base = n; sent = null; } return; }
      said = t; prev = sent; onHearing(Boolean(t.trim()), t.trim());
      // Meter chal raha ho to CEO ki awaz band hone tak ruko (shor mein atke nahi, isliye 4 second ki had)
      const late = () => { const now = Date.now(); if (ears && now - resultAt < 4000 && now - voiceAt < quiet(said)) timer = setTimeout(late, 40); else push(); };
      timer = setTimeout(late, done ? (PHONE ? 150 : PAUSE) : PAUSE + 330);
    };
    rec.onerror = (e) => { if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(e.error)) { want = false; onError('Mic ki permission nahi mili. Browser ke address bar se mic allow karein.'); } else if (e.error === 'network' && dead === 2) onError('Awaz pehchanne ki service se connection nahi ho raha. Internet check karein, mic khud dobara koshish kar raha hai.'); };
    rec.onend = () => { rec = null; settle = () => {}; if (!line) onLevel(0); if (!paused && want && said.trim()) flush(); onHearing(false); dead = Date.now() - born < 800 ? dead + 1 : 0; if (want && !paused) setTimeout(begin, dead ? Math.min(5000, 200 * 2 ** dead) : 30); else if (!want) onState(false); };
    try { if (line?.readyState === 'live') rec.start(line); else rec.start(); } catch { rec = null; if (want) setTimeout(begin, 500); }
  };
  return {
    async start() { want = true; paused = false; dead = 0; onState(true); await hold(); try { watch(); } catch { /* meter na chale to bhi sunna chalta hai */ } begin(); },
    stop() { want = false; said = ''; clearTimeout(timer); rec?.abort(); drop(); onState(false); onHearing(false); },
    /** Jab team bol rahi ho: apni hi awaz na sune. Mic "chalu" hi rehta hai. */
    pause() { if (paused) return; paused = true; said = ''; prev = null; clearTimeout(timer); rec?.abort(); onHearing(false); },
    resume() { if (!paused) return; paused = false; begin(); },
  };
}
