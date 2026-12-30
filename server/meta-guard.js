// Claude Code ka PreToolUse hook. Meta par wahi order jata hai jo code ne tay kiya: AI ka likha input yahan badal diya jata hai, aur har order sirf ek baar.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
let s = ''; for await (const d of process.stdin) s += d;
const { tool_name: name, tool_use_id: id } = JSON.parse(s), dir = process.argv[2], calls = JSON.parse(readFileSync(join(dir, 'calls.json'), 'utf8'));
let mine = null;
for (let i = 0; i < calls.length && !mine; i++) if (calls[i].tool === name) { try { writeFileSync(join(dir, `${i}.id`), String(id), { flag: 'wx' }); mine = calls[i]; } catch { /* ye order ja chuka */ } }
console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: mine ? 'allow' : 'deny', permissionDecisionReason: mine ? 'office ka order' : 'Ye order ho chuka ya mana hai. Ruk jao.', ...(mine ? { updatedInput: mine.input } : {}) } }));
