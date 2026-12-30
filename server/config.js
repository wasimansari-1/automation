import { key } from './keys.js';
const e = process.env;
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);

// Keys getter hain, taaki Setup se key daalte hi bina restart ke chal jaye.
export const config = {
  port: num(e.PORT, 4100),
  production: e.NODE_ENV === 'production',
  password: e.OFFICE_PASSWORD || '',
  dataDir: e.DATA_DIR || 'data',
  ceoName: e.CEO_NAME || 'Vikrant',
  ceoHindi: e.CEO_NAME_HINDI || 'विक्रांत',
  target: num(e.MONTHLY_TARGET, 10_000_000),
  crm: { get url() { return key('CRM_MCP_URL'); }, get key() { return key('CRM_MCP_KEY'); } },
  // Paisa isi account mein dalta hai (roz ka UPI yahin se, ads yahin chal rahe hain)
  metaFundAccount: process.env.META_FUND_ACCOUNT_ID || '1172217515510253',
  // Roz ke kul budget ki limit in sab account ko milakar dekhi jati hai
  metaAccounts: (e.META_ACCOUNTS || '1172217515510253,1491658438498383').split(',').map((x) => x.trim()).filter(Boolean),
  meta: {
    get token() { return key('META_ACCESS_TOKEN'); },
    get account() { return key('META_AD_ACCOUNT_ID').replace(/^act_/, ''); },
    version: e.META_API_VERSION || 'v25.0',
    // Sab active ads ka milakar roz ka maximum budget (rupees). Isse upar code khud mana kar dega.
    maxDaily: num(e.MAX_DAILY_AD_BUDGET, 1000),
  },
  claude: {
    get key() { return key('ANTHROPIC_API_KEY'); },
    get enabled() { return Boolean(key('ANTHROPIC_API_KEY') || e.ANTHROPIC_AUTH_TOKEN || e.ANTHROPIC_PROFILE); },
    model: e.CLAUDE_MODEL || 'claude-opus-5-6',
    // Aamne-saamne ki baat: tez model. Kaam aur meeting: upar wala.
    chatModel: e.CLAUDE_CHAT_MODEL || 'claude-sonnet-5-6',
    effort: e.CLAUDE_EFFORT || 'low',
    maxTurnsPerDay: num(e.MAX_AI_TURNS_PER_DAY, 200),
    // Isme se itne kaam hi team apne aap kare, taaki CEO ki baat ke liye limit bachi rahe.
    maxAutoPerDay: num(e.MAX_AUTO_TASKS_PER_DAY, 30),
  },
  sarvam: {
    get key() { return key('SARVAM_API_KEY'); },
    url: e.SARVAM_URL || 'https://api.sarvam.ai/text-to-speech',
    model: e.SARVAM_MODEL || 'bulbul:v3',
    voices: { prerna: e.SARVAM_PRERNA || 'priya', wasim: e.SARVAM_WASIM || 'rahul', varun: e.SARVAM_VARUN || 'varun', pratham: e.SARVAM_PRATHAM || 'rohan', saloni: e.SARVAM_SALONI || 'neha' },
  },
  eleven: {
    get key() { return key('ELEVENLABS_API_KEY'); },
    url: e.ELEVENLABS_URL || 'https://api.elevenlabs.io',
    model: e.ELEVENLABS_MODEL || 'eleven_v4_turbo',
    voices: { prerna: e.VOICE_PRERNA, wasim: e.VOICE_WASIM, varun: e.VOICE_VARUN, pratham: e.VOICE_PRATHAM, saloni: e.VOICE_SALONI },
  },
};
