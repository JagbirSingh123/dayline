// Reads the college timetable (CSV) and the academic calendar (PDF text with positions).
import { MON, DOW, pad, addDays, dow, diffDays } from './core.js';

/* ---------- CSV ---------- */
export function parseCSV(text) {
  const rows = []; let row = [], cell = '', q = false; text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows;
}
const GROUP = /^\d[A-Z]{1,2}\d{2,3}$/i, CODE = /^U[A-Z]{2,3}[\dX]{2,4}[A-Z]*(?:\s*\/|$|\s)/;
const headRow = rows => rows.findIndex(r => r.filter(c => GROUP.test(c)).length >= 2);
export function groupsIn(rows) { const h = headRow(rows); return h < 0 ? [] : rows[h].filter(c => GROUP.test(c)); }
const toTime = t => { const m = t.match(/(\d{1,2})\s*:\s*(\d{2})\s*:?\s*(AM|PM)/i); if (!m) return null; return `${pad(+m[1] % 12 + (/P/i.test(m[3]) ? 12 : 0))}:${m[2]}`; };
const plus = (t, m) => { const [h, i] = t.split(':').map(Number), x = h * 60 + i + m; return `${pad(Math.floor(x / 60))}:${pad(x % 60)}`; };

/** -> {classes:[{day,s,e,code,type,room,teacher,options}], warnings:[{from,to,text}]} */
export function readTimetable(rows, group) {
  const h = headRow(rows); if (h < 0) throw new Error('This file has no row of group names such as 2A11.');
  const own = rows[h].findIndex(c => c.toUpperCase() === group.toUpperCase());
  if (own < 0) throw new Error(`Group ${group} is not in this timetable.`);
  // the year group (2A1) spans from its own column to the next year group
  const year = rows[h - 1] || []; let a = own; while (a > 0 && !year[a]) a--;
  let b = a + 1; while (b < rows[h].length && !year[b]) b++;
  const nextGroup = (() => { let c = own + 1; while (c < b && !rows[h][c]) c++; return c; })();
  const slots = []; let day = 0;
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i], col = r.findIndex((c, k) => k < a && toTime(c)); if (col < 0) continue;
    const no = Number(r.slice(0, col).find(c => /^\d+$/.test(c))); if (no === 1) day++;
    slots.push({ day, no, t: toTime(r[col]), r, r2: rows[i + 1] || [] });
  }
  const out = [], room = x => { const m = x.match(/\(([^)]+)\)/); return m ? m[1] : x.replace(/\s*\/\s*/g, '/'); };
  slots.forEach((x, n) => {
    if (x.day < 1 || x.day > 6) return;
    for (const c of new Set([own, a])) {
      const v = (x.r[c] || '').split('\n')[0]; if (!CODE.test(v)) continue;
      const parts = v.split('/').map(p => p.trim()).filter(Boolean), kinds = parts.map(p => p.match(/\d([LTP])[A-Z]*$/)?.[1]).filter(Boolean), type = kinds.includes('P') ? 'P' : kinds[0] || 'L';
      if (c !== own && type !== 'L') continue; // labs and tutorials belong to one subgroup, lectures to all
      const nx = slots[n + 1], more = nx && nx.day === x.day ? nx : null, len = more ? undefined : 50;
      const two = type === 'P' && more && !CODE.test((more.r[c] || '').split('\n')[0]);
      const end = two ? plus(more.t, 50) : plus(x.t, 50);
      const names = [...new Set(parts.map(p => p.replace(/[LTP][A-Z]*$/, '')))], elective = names.length > 1;
      const lim = c === own && type !== 'L' ? nextGroup : b, span = (r, from) => r.slice(from, lim).filter(Boolean);
      const r1 = x.r2[c] || '', teacher = elective ? '' : type === 'P' && two ? [more.r2[c], ...span(more.r2, c + 1)].filter(Boolean)[0] || '' : span(x.r2, c + 1)[0] || '';
      const isRoom = /\d/.test(r1);
      const t2 = two && !isRoom ? (more.r[c] || '') : '', shown = isRoom ? room(r1) : /\d/.test(t2) ? room(t2) : '';
      out.push({ day: x.day, s: x.t, e: end, code: elective ? 'Elective' : names[0], type, room: shown, teacher: isRoom ? teacher : r1 || teacher, ...(elective ? { options: names } : {}) });
    }
  });
  // one lecture whose code differs by swapped or one wrong digit from a subject that has many: likely a typo
  const count = {}; for (const c of out) (count[c.code] ||= []).push(c);
  const warnings = [];
  for (const [k, l] of Object.entries(count)) if (l.length === 1 && k !== 'Elective') {
    const near = Object.entries(count).find(([o, m]) => o !== k && m.length > 1 && o.length === k.length && o.slice(0, 3) === k.slice(0, 3) && ([...o].sort().join() === [...k].sort().join()) && m.some(y => y.teacher && y.teacher === l[0].teacher));
    if (near) warnings.push({ from: k, to: near[0], text: `${k} appears once, on ${DOW[l[0].day]}, with the same teacher as ${near[0]}.` });
  }
  return { classes: out.sort((p, q) => p.day - q.day || (p.s < q.s ? -1 : 1)), warnings };
}

/* ---------- academic calendar ---------- */
/** items: [{x, y, w, s}] with y growing upward, as pdf.js gives them */
export function readCalendar(items) {
  items = items.map(i => ({ ...i, s: i.s.trim() })).filter(i => i.s);
  const lines = []; for (const i of [...items].sort((a, b) => b.y - a.y || a.x - b.x)) { const l = lines[lines.length - 1]; if (l && Math.abs(l.y - i.y) < 3) l.i.push(i); else lines.push({ y: i.y, i: [i] }); }
  for (const l of lines) l.i.sort((a, b) => a.x - b.x);
  const all = items.map(i => i.s).join('\n'), W = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], mid = i => i.x + i.w / 2;
  const blocks = [];
  lines.forEach((l, n) => {
    const heads = l.i.filter(i => W.includes(i.s)); if (heads.length < 6 || heads.length % 6) return;
    for (let k = 0; k < heads.length; k += 6) {
      const d = heads.slice(k, k + 6); if (d.some((x, j) => x.s !== W[j])) return;
      const step = (mid(d[5]) - mid(d[0])) / 5, left = mid(d[0]) - step / 2, right = mid(d[5]) + step / 2, within = i => mid(i) > left - 2 && mid(i) < right + 2;
      const cells = d.map(x => lines[n + 1]?.i.find(i => Math.abs(mid(i) - mid(x)) < step * .45)?.s || '');
      const label = (lines[n - 1]?.i || []).filter(within).map(i => i.s).join(' ');
      const below = lines[n + 2]?.i.filter(i => within(i) && !W.includes(i.s) && /[a-z]/i.test(i.s) && !/week/i.test(i.s)) || [];
      blocks.push({ cells, label, below: below.map(i => ({ s: i.s, c: (mid(i) - left) / step })) });
    }
  });
  if (!blocks.length) throw new Error('I could not find the week tables in this PDF.');
  const holidays = {}, re = /(\d{1,2})\/(\d{1,2})\/(20\d\d|\d\d)\s*-+\s*([^\n]+)/g; let m;
  while (m = re.exec(all)) holidays[`${m[3].length === 2 ? '20' + m[3] : m[3]}-${pad(m[2])}-${pad(m[1])}`] = m[4].trim();
  const fm = blocks[0].label.match(/\((\w{3})/), month = fm ? MON.findIndex(x => x.startsWith(fm[1])) : -1;
  const years = Object.keys(holidays).map(d => +d.slice(0, 4)).sort(), y0 = years[0] || +(all.match(/20\d\d/) || [])[0];
  if (month < 0 || !y0) throw new Error('I could not work out the start date of this calendar.');
  const first = parseInt(blocks[0].cells[0]); let start = null;
  for (const y of [y0, y0 - 1, y0 + 1]) { const d = `${y}-${pad(month + 1)}-${pad(first)}`; if (dow(d) === 1) { start = d; break; } }
  if (!start) throw new Error('The first week does not start on a Monday.');
  const days = {}, warnings = [], swaps = {};
  const sw = /(\d{1,2})(?:st|nd|rd|th)?\s+([A-Z][a-z]{2})[a-z]*\s+in lieu of\s+(\d{1,2})\w*\s+([A-Z][a-z]{2})[a-z]*\s+with\s+(\w+day)/g;
  while (m = sw.exec(all)) swaps[`${pad(MON.findIndex(x => x.startsWith(m[2])) + 1)}-${pad(m[1])}`] = DOW.findIndex(x => x.toLowerCase() === m[5].toLowerCase());
  let end = start;
  blocks.forEach((b, n) => {
    const mon = addDays(start, n * 7), lab = b.below.sort((p, q) => p.c - q.c), status = Array(6).fill('');
    let from = 0; lab.forEach((l, k) => { const to = k === lab.length - 1 && k ? 6 : Math.min(6, Math.round(2 * l.c - from)); for (let j = from; j < to; j++) status[j] = l.s; from = to; });
    b.cells.forEach((c, j) => {
      const d = addDays(mon, j), num = parseInt(c), t = status[j];
      if (num && num !== +d.slice(8)) warnings.push(`Week ${n + 1}: expected ${+d.slice(8)}, the file says ${c}.`);
      if (c === 'X' || !c) { days[d] = { k: 'weekend' }; return; }
      const H = /-\s*H$/.test(c), NT = /-\s*NT$/.test(c), T = /-\s*T$/.test(c);
      if (H || holidays[d]) days[d] = { k: 'holiday', n: holidays[d] || 'Holiday' };
      else if (NT) days[d] = { k: 'nt', n: 'Non-teaching day' };
      else if (T) days[d] = { k: 'teach', tt: swaps[d.slice(5)] || undefined };
      else if (/teach/i.test(t)) days[d] = j === 5 ? { k: 'weekend' } : { k: 'teach' };
      else if (/\b(mst|est|exam)/i.test(t)) days[d] = { k: 'exam', n: t };
      else if (t) days[d] = { k: 'break', n: t };
      else return;
      end = d;
    });
  });
  for (const d of Object.keys(holidays)) if (!days[d] && d > start && d < end) days[d] = { k: 'holiday', n: holidays[d] };
  for (const d of Object.keys(days)) if (d > end) delete days[d];
  const notes = []; const nr = /(\d{1,2})-(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (20\d\d)/g, nl = all.split('\n').find(x => /showing evaluated/i.test(x)) || '';
  while (m = nr.exec(nl)) notes.push({ from: `${m[4]}-${pad(MON.findIndex(x => x.startsWith(m[3])) + 1)}-${pad(m[1])}`, to: `${m[4]}-${pad(MON.findIndex(x => x.startsWith(m[3])) + 1)}-${pad(m[2])}`, name: 'Checked answer sheets shown' });
  const name = (items.find(i => /academic calendar/i.test(i.s))?.s || 'Academic calendar').replace(/\s+/g, ' ');
  return { name, start, end, days, notes, warnings };
}
export async function pdfItems(buf) {
  const worker = await import('./vendor/pdf.worker.min.mjs'); globalThis.pdfjsWorker = worker; // same thread: one page, no extra process
  const pdf = await import('./vendor/pdf.min.mjs');
  const doc = await pdf.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, enableXfa: false }).promise;
  if (doc.numPages > 12) throw new Error('This PDF is too long to be an academic calendar.');
  const page = await doc.getPage(1), t = await page.getTextContent();
  const r = t.items.filter(i => i.str && i.str.trim()).map(i => ({ x: i.transform[4], y: i.transform[5], w: i.width, s: i.str })); await doc.destroy(); return r;
}
