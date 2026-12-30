// Office ka TV: ek canvas, sirf badlav par dobara banta hai. Research, photo, ya team ka chalta kaam.
import * as THREE from 'three';
const W = 1280, H = 720, INK = '#1b2126', SOFT = '#5d6870', FONT = 'Mukta, sans-serif';
const plain = (t) => t.replace(/\*\*|__|`/g, '').replace(/^#+\s*/gm, '').replace(/^\s*[-*]\s+/gm, '• ').replace(/\n{3,}/g, '\n\n').trim();

export function createScreen() {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const texture = new THREE.CanvasTexture(cv); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 4;
  let board = null, work = [], page = 0, pages = 1, dead = false, timer = 0; const pics = new Map();
  const clip = (t, w) => { if (c.measureText(t).width <= w) return t; while (t && c.measureText(`${t}…`).width > w) t = t.slice(0, -1); return `${t.trim()}…`; };
  function wrap(t, w) {
    const out = [];
    for (const para of plain(t).split('\n')) { let l = ''; for (const x of para.split(' ')) { const n = l ? `${l} ${x}` : x; if (l && c.measureText(n).width > w) { out.push(l); l = x; } else l = n; } out.push(l); }
    return out;
  }
  function photos(list, x, y, w, h) {
    const n = Math.min(4, list.length), gap = 16, fit = (k) => { const r = Math.ceil(n / k), a = (w - gap * (k - 1)) / k, b = (h - gap * (r - 1)) / r; return list.slice(0, 4).reduce((s, p) => { const im = pics.get(p.key), q = im?.naturalWidth ? im.naturalWidth / im.naturalHeight : 1; return s + Math.min(a / q, b) ** 2 * q; }, 0); };
    const cols = [1, 2, 3, 4].filter((k) => k <= n).reduce((x, k) => (fit(k) > fit(x) ? k : x), 1), rows = Math.ceil(n / cols), cw = (w - gap * (cols - 1)) / cols, ch = (h - gap * (rows - 1)) / rows;
    list.slice(0, 4).forEach((p, i) => {
      const px = x + (i % cols) * (cw + gap), py = y + Math.floor(i / cols) * (ch + gap), im = pics.get(p.key); c.fillStyle = '#fff'; c.fillRect(px, py, cw, ch);
      if (im?.naturalWidth) { const s = Math.min((cw - 12) / im.naturalWidth, (ch - 12) / im.naturalHeight), iw = im.naturalWidth * s, ih = im.naturalHeight * s; c.drawImage(im, px + (cw - iw) / 2, py + (ch - ih) / 2, iw, ih); }
    });
  }
  function draw() {
    if (dead) return;
    c.fillStyle = '#eef1f2'; c.fillRect(0, 0, W, H); c.textBaseline = 'alphabetic'; c.textAlign = 'left'; pages = 1;
    if (board) {
      c.fillStyle = INK; c.font = `700 46px ${FONT}`; c.fillText(clip(board.title, W - 96), 48, 72);
      const im = board.images, top = 104, h = H - top - 40;
      if (board.text) {
        const half = im.length > 0, w = half ? 640 : W - 96; c.font = `400 31px ${FONT}`; const lines = wrap(board.text, w), per = 13;
        pages = Math.max(1, Math.ceil(lines.length / per)); page %= pages; c.fillStyle = INK; lines.slice(page * per, (page + 1) * per).forEach((l, i) => c.fillText(l, 48, top + 32 + i * 43));
        if (pages > 1) { c.fillStyle = SOFT; c.font = `400 24px ${FONT}`; c.textAlign = 'right'; c.fillText(`${page + 1} / ${pages}`, W - 48, H - 18); c.textAlign = 'left'; }
        if (half) photos(im, 720, top, W - 768, h);
      } else if (im.length) photos(im, 48, top, W - 96, h);
      else if (board.working) { c.fillStyle = SOFT; c.font = `400 36px ${FONT}`; wrap(board.working, W - 96).forEach((l, i) => c.fillText(l, 48, 160 + i * 50)); }
    } else if (work.length) {
      c.fillStyle = INK; c.font = `700 46px ${FONT}`; c.fillText('Team ka kaam', 48, 72);
      work.slice(0, 6).forEach((r, i) => { const y = 150 + i * 94; c.fillStyle = '#cfd6d9'; c.fillRect(48, y - 48, W - 96, 2); c.fillStyle = INK; c.font = `600 34px ${FONT}`; c.fillText(r.name, 48, y); c.font = `400 34px ${FONT}`; c.fillText(clip(r.text, 700), 250, y); c.fillStyle = r.live ? '#1f5f4a' : SOFT; c.font = `600 28px ${FONT}`; c.textAlign = 'right'; c.fillText(r.state, W - 48, y); c.textAlign = 'left'; });
    } else { c.fillStyle = INK; c.textAlign = 'center'; c.font = `700 84px ${FONT}`; c.fillText('Chimney Solutions', W / 2, H / 2 + 26); }
    texture.needsUpdate = true;
  }
  document.fonts?.ready.then(draw);
  return {
    texture,
    show(b, w) {
      if (b?.id !== board?.id) page = 0; board = b; work = w;
      const keys = new Set((b?.images ?? []).map((p) => p.key)); for (const k of pics.keys()) if (!keys.has(k)) pics.delete(k);
      for (const k of keys) if (!pics.has(k)) { const im = new Image(); pics.set(k, im); im.onload = draw; im.src = `/api/board/${k}`; }
      draw(); clearInterval(timer); timer = b?.text ? setInterval(() => { if (pages > 1 && !document.hidden) { page++; draw(); } }, 14_000) : 0;
    },
    destroy() { dead = true; clearInterval(timer); texture.dispose(); },
  };
}
