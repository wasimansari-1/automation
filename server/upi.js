// QR ko sach mein padhna. Jo QR padha na jaye, ya Meta ka na ho, wo CEO ko kabhi nahi dikhta.
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';

const decode = (jsQR.default ?? jsQR);
/** Photo mein QR ho to uska likha aur (badi photo se) sirf QR ki kaati hui photo. */
export function readQr(buf) {
  let im; try { im = buf[0] === 0x89 ? PNG.sync.read(buf) : jpeg.decode(buf, { useTArray: true, maxMemoryUsageInMB: 200 }); } catch { return null; }
  const q = decode(new Uint8ClampedArray(im.data.buffer, im.data.byteOffset, im.data.length), im.width, im.height); if (!q?.data) return null;
  const L = q.location, xs = [L.topLeftCorner, L.topRightCorner, L.bottomLeftCorner, L.bottomRightCorner], pad = Math.round((Math.max(...xs.map((p) => p.x)) - Math.min(...xs.map((p) => p.x))) * 0.1) + 4;
  const x = Math.max(0, Math.floor(Math.min(...xs.map((p) => p.x)) - pad)), y = Math.max(0, Math.floor(Math.min(...xs.map((p) => p.y)) - pad)), w = Math.min(im.width, Math.ceil(Math.max(...xs.map((p) => p.x)) + pad)) - x, h = Math.min(im.height, Math.ceil(Math.max(...xs.map((p) => p.y)) + pad)) - y;
  const src = new PNG({ width: im.width, height: im.height }); src.data = Buffer.from(im.data); const out = new PNG({ width: w, height: h }); PNG.bitblt(src, out, x, y, w, h, 0, 0);
  return { data: q.data, png: PNG.sync.write(out) };
}
/** Asli Meta ka, theek utni hi rakam ka UPI QR? Nahi to wajah ke saath error. */
export function checkUpi(data, rs) {
  if (!/^upi:\/\/pay\?/i.test(data)) throw new Error('Page par jo QR hai wo UPI payment ka nahi hai');
  const p = new URLSearchParams(data.slice(data.indexOf('?') + 1)), payee = (p.get('pn') ?? '').trim(), am = Number(p.get('am'));
  if (!/^(facebook|meta)\b/i.test(payee) || !p.get('pa')) throw new Error(`QR Meta ke naam ka nahi hai${payee ? ` (${payee.slice(0, 60)})` : ''}`);
  if (p.get('cu') && p.get('cu') !== 'INR') throw new Error('QR rupaye mein nahi hai');
  if (!p.get('am') || Math.abs(am - rs) > 0.001) throw new Error(`QR ${p.get('am') ? `₹${am}` : 'bina rakam'} ka hai, aapne ₹${rs} bola tha`);
  return { payee: payee.slice(0, 80), rakam: am };
}
