import { config } from './config.js';
import { renew } from './crmlogin.js';
import { addDays, monthStart } from './time.js';

export const crmReady = () => Boolean(config.crm.url && config.crm.key);
let rpcId = 0;

export async function crm(name, args = {}) {
  if (!crmReady()) throw new Error('CRM juda nahi hai, Setup se login karein');
  await renew();
  const send = () => fetch(config.crm.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', authorization: `Bearer ${config.crm.key}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method: 'tools/call', params: { name, arguments: args } }),
    signal: AbortSignal.timeout(30_000),
  });
  const used = config.crm.key; let res = await send();
  if (res.status === 401 && (config.crm.key !== used || await renew(true))) res = await send(); // 401 par CRM ne kuch kiya nahi, dobara bhejna surakshit hai
  if (res.status === 401) throw new Error('CRM ka login khatam ho gaya, Setup se dobara login karein');
  if (!res.ok) throw new Error(`CRM error ${res.status}`);
  const body = await res.json();
  if (body.error) throw new Error(`CRM: ${body.error.message}`);
  const text = body.result?.content?.[0]?.text ?? '';
  if (body.result?.isError) throw new Error(`CRM: ${text}`);
  return JSON.parse(text);
}

// ---- Aggregations. CRM ka list_payments sirf limit tak ka total deta hai, isliye totals yahan database se nikalte hain.
const at = (day) => ({ $dateFromString: { dateString: `${day}T00:00:00+05:30` } });
const between = (field, from, to) => ({ $expr: { $and: [{ $gte: [field, at(from)] }, { $lt: [field, at(addDays(to, 1))] }] } });
const price = { $convert: { input: '$price', to: 'double', onError: 0, onNull: 0 } };
const CLOSED = { $in: ['Closed', 'Completed'] };
const OPEN = { $in: ['Pending', 'In Process'] };
const sum = (id) => ({ $group: { _id: id, n: { $sum: 1 }, value: { $sum: price } } });
const closedAt = { $ifNull: ['$closedAt', '$updatedAt'] };
const canceledAt = { $ifNull: ['$canceledAt', '$updatedAt'] };

export function callsPipeline(windows) {
  const f = {};
  for (const [w, [from, to]] of Object.entries(windows)) {
    f[`received_${w}`] = [{ $match: between('$createdAt', from, to) }, sum('$chooseCall')];
    f[`closed_${w}`] = [{ $match: { status: CLOSED, ...between(closedAt, from, to) } }, sum('$techName')];
    f[`canceled_${w}`] = [{ $match: { status: 'Canceled', ...between(canceledAt, from, to) } }, sum('$techName')];
  }
  return [{ $facet: f }];
}
export const openPipeline = [
  { $match: { status: OPEN } }, { $sort: { createdAt: -1 } }, { $limit: 300 },
  { $project: { address: 1, type: 1, techName: 1, techId: 1, price: 1, createdAt: 1, timeZone: 1, status: 1 } },
];
export function paymentsPipeline(windows) {
  const f = {};
  for (const [w, [from, to]] of Object.entries(windows)) {
    f[w] = [{ $match: between('$createdAt', from, to) },
      { $group: { _id: '$techUsername', n: { $sum: 1 }, online: { $sum: '$onlineAmount' }, cash: { $sum: '$cashAmount' } } }];
  }
  return [{ $facet: f }];
}
/** Pichhle 60 din mein band hui calls jinki payment CRM mein darj nahi. */
export const unpaidPipeline = (day) => [
  { $match: { status: CLOSED, paymentStatus: { $ne: 'Paid' }, ...between(closedAt, addDays(day, -60), day) } }, sum('$techName'),
];
const digits = ['+', ' ', '-', '(', ')'].reduce((input, find) => ({ $replaceAll: { input, find, replacement: '' } }), { $ifNull: ['$phone', ''] });
export const qualityPipeline = (day) => [
  { $match: between('$createdAt', addDays(day, -90), day) },
  { $set: { d: digits } },
  { $set: { len: { $strLenCP: '$d' }, p10: { $substrCP: ['$d', { $max: [0, { $subtract: [{ $strLenCP: '$d' }, 10] }] }, 10] } } },
  { $facet: {
    total: [{ $count: 'n' }],
    badPhone: [{ $match: { $expr: { $not: [{ $or: [{ $eq: ['$len', 10] }, { $and: [{ $eq: ['$len', 12] }, { $eq: [{ $substrCP: ['$d', 0, 2] }, '91'] }] }] }] } } }, { $count: 'n' }],
    shortAddress: [{ $match: { $expr: { $lt: [{ $strLenCP: { $ifNull: ['$address', ''] } }, 15] } } }, { $count: 'n' }],
    zeroPrice: [{ $match: { price: { $in: [0, null] } } }, { $count: 'n' }],
    openDuplicates: [{ $match: { status: OPEN } }, { $group: { _id: '$p10', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }],
    repeatCustomers: [{ $match: { status: CLOSED } }, { $group: { _id: '$p10', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $count: 'n' }],
  } },
];

export function windowsFor(day) {
  const y = addDays(day, -1);
  return { today: [day, day], yesterday: [y, y], month: [monthStart(day), day] };
}
const agg = async (collection, pipeline) => (await crm('aggregate_collection', { collection, pipeline })).items;

export async function fetchRaw(day) {
  const w = windowsFor(day);
  const [calls, open, payments, unpaid, quality, techs] = await Promise.all([
    agg('forwarded_calls', callsPipeline(w)), agg('forwarded_calls', openPipeline), agg('payments', paymentsPipeline(w)),
    agg('forwarded_calls', unpaidPipeline(day)), agg('forwarded_calls', qualityPipeline(day)), crm('list_technicians'),
  ]);
  return { day, calls: calls[0], open, payments: payments[0], unpaid, quality: quality[0],
    techs: techs.technicians.map(({ id, username }) => ({ id, username })) };
}
export async function rangeSummary(from, to) {
  const w = { range: [from, to] };
  const [calls, payments] = await Promise.all([agg('forwarded_calls', callsPipeline(w)), agg('payments', paymentsPipeline(w))]);
  return { from, to, received: calls[0].received_range, closedByTechnician: calls[0].closed_range, canceledByTechnician: calls[0].canceled_range, collectionByTechnician: payments[0].range };
}
