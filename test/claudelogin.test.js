// Website se Claude login: nakla Claude Code. Link milta hai, code usi ko jata hai, galat code par saaf error.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const dir = mkdtempSync(`${tmpdir()}/office-`), bin = `${dir}/claude`;
writeFileSync(bin, `#!${process.execPath}
const fs = require('node:fs'), a = process.argv.slice(2), F = '${dir}/in';
if (a[1] === 'status') { console.log(JSON.stringify(fs.existsSync(F) ? { loggedIn: true, authMethod: 'claude.ai' } : { loggedIn: false })); process.exit(); }
process.stdout.write("Opening browser\\nIf the browser didn't open, visit:\\nhttps://claude.ai/oauth/authorize?code=true&state=abc\\nPaste code here if prompted > ");
process.stdin.once('data', (d) => { if (String(d).trim() === 'sahi-code#state1') { fs.writeFileSync(F, ''); process.exit(0); } process.exit(1); });`, { mode: 0o755 });
Object.assign(process.env, { DATA_DIR: dir, CLAUDE_BIN: bin });
const { finishLogin, startLogin } = await import('../server/claudelogin.js'), { planOn } = await import('../server/plan.js');
test('Claude login website se', async () => {
  await assert.rejects(finishLogin('sahi-code#state1'), /samay/);
  assert.equal((await startLogin()).url, 'https://claude.ai/oauth/authorize?code=true&state=abc');
  await assert.rejects(finishLogin('do shabd\nyahan'), /poora copy/); assert.equal(planOn(), false);
  await assert.rejects(finishLogin('galat-code-123'), /nahi maana/); assert.equal(planOn(), false);
  await startLogin(); await finishLogin(' sahi-code#state1 '); assert.equal(planOn(), true);
});
