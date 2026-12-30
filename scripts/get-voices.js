// Hindi neural voices (Kokoro v1.0, Apache-2.0) laata hai. npm run voices        : poori quality, ~350 MB
//                                                          npm run voices -- small : chhota model, ~130 MB, kam RAM (2GB VPS)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const small = process.argv.includes('small'), dir = process.env.VOICE_DIR || 'voices', tmp = `${dir}.tmp`, name = small ? 'kokoro-int8-multi-lang-v1_0' : 'kokoro-multi-lang-v1_0';
const from = process.argv.find((a) => a.startsWith('--from='))?.slice(7); // pehle se khula folder
rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
let src = from;
if (!src) {
  console.log(`${name} download ho raha hai...`);
  execFileSync('curl', ['-fL', '--retry', '3', '-o', join(tmp, 'v.tar.bz2'), `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${name}.tar.bz2`], { stdio: 'inherit' });
  execFileSync('tar', ['xjf', join(tmp, 'v.tar.bz2'), '-C', tmp]); src = join(tmp, name);
}
const model = small ? 'model.int8.onnx' : 'model.onnx';
rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
for (const f of [model, 'tokens.txt', 'espeak-ng-data', 'LICENSE']) cpSync(join(src, f), join(dir, f), { recursive: true });
// Kabir: hm_psi (34) aur am_michael (16) ka mishran, slot 53 mein.
const b = readFileSync(join(src, 'voices.bin')), v = new Float32Array(b.buffer, b.byteOffset, b.length / 4), N = 510 * 256;
if (v.length !== 54 * N) throw new Error('voices.bin ka format alag hai');
for (let i = 0; i < N; i++) v[53 * N + i] = 0.65 * v[34 * N + i] + 0.35 * v[16 * N + i];
writeFileSync(join(dir, 'voices.bin'), b); writeFileSync(join(dir, 'ready'), name);
rmSync(tmp, { recursive: true, force: true });
console.log(existsSync(join(dir, model)) ? 'Awazein taiyaar. Office dobara chalayein.' : 'Gadbad hui');
