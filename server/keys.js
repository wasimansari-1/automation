// Setup se daali gayi keys. data/keys.json mein, sirf server padh sakta hai. Browser ko kabhi wapas nahi bheji jaati.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.DATA_DIR || 'data', file = join(dir, 'keys.json');
export const KEYS = {
  ANTHROPIC_API_KEY: 'Claude API key', ELEVENLABS_API_KEY: 'ElevenLabs awaz key', SARVAM_API_KEY: 'Sarvam awaz key', RECALL_API_KEY: 'Google Meet (Recall) key', RECALL_REGION: 'Recall region', MEET_URL: 'Google Meet link', CRM_MCP_URL: 'CRM ka address', CRM_MCP_KEY: 'CRM key', META_ACCESS_TOKEN: 'Meta token', META_AD_ACCOUNT_ID: 'Meta ad account ID',
};
let saved = {};
if (existsSync(file)) { try { saved = JSON.parse(readFileSync(file, 'utf8')); } catch { console.error('data/keys.json padha nahi gaya'); } }
export const key = (name) => saved[name] || process.env[name] || '';
export function saveKeys(changes) {
  saved = { ...saved, ...changes };
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(saved, null, 1), { mode: 0o600 }); chmodSync(file, 0o600);
}
