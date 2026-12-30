// Alag process: awaz banate samay office nahi atakta, aur khaali baithne par iski RAM wapas mil jati hai.
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
const sherpa = createRequire(import.meta.url)('sherpa-onnx-node');
const dir = process.argv[2], f = (n) => `${dir}/${n}`;
const tts = new sherpa.OfflineTts({
  model: { kokoro: { model: existsSync(f('model.onnx')) ? f('model.onnx') : f('model.int8.onnx'), voices: f('voices.bin'), tokens: f('tokens.txt'), dataDir: f('espeak-ng-data'), lang: 'hi' }, numThreads: Number(process.env.TTS_THREADS) || Math.min(4, availableParallelism()), provider: 'cpu', debug: 0 },
  maxNumSentences: 1,
});
function wav({ samples, sampleRate }) {
  const n = samples.length, b = Buffer.alloc(44 + n * 2);
  let sq = 0, peak = 0; for (const v of samples) { sq += v * v; peak = Math.max(peak, Math.abs(v)); }
  const gain = peak ? Math.min(0.95 / peak, 0.11 / Math.sqrt(sq / n)) : 1; // sabki awaz ek jaisi oonchi
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24); b.writeUInt32LE(sampleRate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i] * gain)) * 32767), 44 + i * 2);
  return b;
}
// Ek-ek karke: agla shuru karne se pehle pichhla sach mein bhej do. Warna generate() sabko rok kar aakhir mein ek saath bhejta hai.
let line = Promise.resolve();
const send = (m) => new Promise((f) => { process.send(m, () => setImmediate(f)); });
const dropped = new Set(); // CEO ne toka: jo abhi bana nahi, wo ab nahi chahiye
process.on('message', ({ id, text, sid, speed, drop }) => {
  if (drop) return dropped.add(drop);
  line = line.then(() => {
    if (dropped.delete(id)) throw new Error('chhoda');
    const r = tts.generate({ text, sid, speed, enableExternalBuffer: false });
    if (!r.samples.length) throw new Error('khaali awaz');
    return send({ id, wav: wav(r) });
  }).catch((e) => send({ id, error: e.message }));
});
process.on('disconnect', () => process.exit());
