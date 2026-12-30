import { run } from './db.js';

const clients = new Set();
export function subscribe(res) {
  clients.add(res);
  res.on('close', () => clients.delete(res));
}
export function emit(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const c of clients) c.write(msg);
}
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 25_000).unref();

export const watching = () => clients.size > 0;

/** Employee ka status sirf tab badalta hai jab woh sach mein kaam kar raha ho. */
export function working(who, text) { emit('status', { who, text }); }
export function log(who, text) {
  const at = new Date().toISOString();
  run('INSERT INTO activity (at, who, text) VALUES (?,?,?)', at, who, text);
  emit('activity', { at, who, text });
}
