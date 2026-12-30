// CRM se judna: CRM ka apna login page khulta hai (OAuth + PKCE). Password office tak kabhi nahi aata, sirf token.
import { createHash, randomBytes } from 'node:crypto';
import { key, saveKeys } from './keys.js';

const home = () => process.env.CRM_HOME || 'https://app.chimneysolutions.info';
const b64 = (n) => randomBytes(n).toString('base64url');
const waiting = new Map(); // state -> { verifier, client, redirect, until }

async function post(path, body) {
  const r = await fetch(`${home()}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) }).catch(() => { throw new Error('CRM tak baat nahi pahunchi, thodi der mein dobara karein'); });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`CRM login nahi hua: ${d.error_description ?? r.status}`), { oauth: d.error });
  return d;
}
/** CRM ke login page ka pata banata hai. */
export async function loginUrl(origin) {
  const redirect = `${origin}/api/crm/callback`, now = Date.now();
  for (const [s, w] of waiting) if (w.until < now) waiting.delete(s);
  const { client_id: client } = await post('/api/oauth/register', { client_name: 'AI Office', redirect_uris: [redirect], token_endpoint_auth_method: 'none' });
  const verifier = b64(48), state = b64(24); waiting.set(state, { verifier, client, redirect, until: now + 10 * 60_000 });
  return `${home()}/oauth/authorize?${new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: redirect, state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', scope: 'crm:full', resource: `${home()}/api/mcp` })}`;
}
const keep = (t, client) => saveKeys({ CRM_MCP_URL: `${home()}/api/mcp`, CRM_MCP_KEY: t.access_token, CRM_REFRESH: t.refresh_token ?? '', CRM_CLIENT: client, CRM_EXPIRES: String(Date.now() + (t.expires_in ?? 3600) * 1000) });
/** state sirf hamare shuru kiye login ka hi chalta hai, aur ek hi baar. */
export async function finishLogin({ code, state, error }) {
  const w = typeof state === 'string' ? waiting.get(state) : null; waiting.delete(state);
  if (!w || w.until < Date.now()) throw new Error('Ye login purana ho gaya, Setup se dobara karein');
  if (error || typeof code !== 'string') throw new Error('CRM mein ijazat nahi di gayi');
  keep(await post('/api/oauth/token', { grant_type: 'authorization_code', code, redirect_uri: w.redirect, client_id: w.client, code_verifier: w.verifier }), w.client);
}
let going = null;
/** Token 30 din chalta hai. Khatam hone se 5 din pehle, ya CRM mana kare to, khud naya leta hai. */
export function renew(force = false) {
  if (!key('CRM_REFRESH') || (!force && Number(key('CRM_EXPIRES')) - Date.now() > 5 * 86_400_000)) return Promise.resolve(false);
  return (going ??= post('/api/oauth/token', { grant_type: 'refresh_token', refresh_token: key('CRM_REFRESH'), client_id: key('CRM_CLIENT') })
    .then((t) => { keep(t, key('CRM_CLIENT')); return true; }, (e) => { if (e.oauth === 'invalid_grant') saveKeys({ CRM_REFRESH: '' }); console.error('[crm]', e.message); return false; })
    .finally(() => { going = null; }));
}
