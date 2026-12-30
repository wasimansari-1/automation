import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
process.env.DATA_DIR = mkdtempSync(`${tmpdir()}/office-`);
const { pronounce } = await import('../server/pronounce.js');
const { sentences, localReady, speak } = await import('../server/tts.js');

test('bolne se pehle English aur rakam Hindi ban jati hai', () => {
  assert.equal(pronounce('CRM में ₹1,71,785 आए'), 'सी आर एम में 171785 रुपये आए');
  assert.equal(pronounce('Rahul की 24% कॉल, 2.5 घंटे'), 'राहुल की 24 प्रतिशत कॉल, 2 दशमलव 5 घंटे');
  assert.deepEqual(sentences('सर, नमस्ते। काम हो गया? जी!'), ['सर, नमस्ते।', 'काम हो गया?', 'जी!']);
});
test('sabki awaz banti hai aur alag hai', { skip: !localReady() && 'npm run voices nahi chala' }, async () => {
  const all = await Promise.all(['prerna', 'wasim', 'varun', 'pratham', 'saloni'].map((w) => speak(w, 'जी सर।')));
  for (const b of all) { assert.equal(b[0], 0xff); assert.equal(b[1] & 0xe0, 0xe0); assert.ok(b.length > 3000 && b.length < 40_000); }
  assert.equal(new Set(all.map((b) => b.toString('base64'))).size, 5);
  assert.ok(existsSync(`${process.env.DATA_DIR}/voice-cache`));
  await assert.rejects(speak('prerna', '...'));
});
test('pehla vaakya baaki vaakyon ka intezaar nahi karta', { skip: !localReady() && 'npm run voices nahi chala' }, async () => {
  const at = []; await Promise.all(['पहला छोटा वाक्य है।', 'दूसरा वाक्य थोड़ा लंबा है ताकि बनने में ज़्यादा समय लगे।', 'तीसरा वाक्य भी काफ़ी लंबा है ताकि फ़र्क साफ़ दिखे।'].map((t) => speak('varun', t).then(() => at.push(performance.now()))));
  assert.ok(at[1] - at[0] > 150 && at[2] - at[1] > 150, at.join(' '));
});
test('tokne par bache hue vaakya nahi bante, naya turant banta hai', { skip: !localReady() && 'npm run voices nahi chala' }, async () => {
  const q = new AbortController(), old = [1, 2, 3, 4].map((n) => speak('saloni', `यह पुराना और काफ़ी लंबा वाक्य नंबर ${n} है जो अब किसी को नहीं सुनना।`, q.signal).then(() => 'bana', () => 'chhoda'));
  setTimeout(() => q.abort(), 100); await speak('saloni', 'नई बात।'); assert.ok((await Promise.all(old)).filter((x) => x === 'chhoda').length >= 2);
});
