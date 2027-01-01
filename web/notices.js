// Turns messages from the class group into tasks. Runs on the phone; the text is only ever treated as data.
import { parseQuick, addDays, diffDays, iso, uid, classesOn, attKey, subjName, DOW, dow, fmt, fmtDate } from './core.js';

const WORK = /\b(assignments?|homework|submit|submission|submitted|report|lab ?file|file|project|ppt|presentation|worksheet|form|register|registration|apply|fees?|pay(?:ment)?|deadline|last date|due|bring|carry|upload|evaluation|practical|viva|quiz|test|exam|mst|est|meeting|seminar|workshop|lecture|session|visit|orientation|jama|copy check)\b/i;
const EXAM = /\b(quiz|test|exam|viva|mst|est|evaluation|practical exam)\b/i;
const OFF = /\b(cancel(?:l?ed|s)?|no (?:class|lecture|lab|tutorial)|class (?:is )?off|won'?t be (?:held|taken)|will not be (?:held|taken)|not (?:be )?held|nahi (?:hog[aiy]+|hai|lag(?:eg[ai]|egi)))\b/i;
const MOVE = /\b(postponed?|preponed?|resched\w+|shifted|shift|extended|changed?|extra (?:class|lecture|lab)|instead of)\b/i;
const ASK = /\?|\b(kya|anyone|anybody|koi|does|did|is there|kab|when is|what is)\b/i;
const PAST = /\b(was|were|ho gay[ai]|done|had been|yesterday|submitted already)\b/i;

/** WhatsApp marks, greetings and Hinglish day words, made readable for the date parser. */
export function normal(t) {
  return t.replace(/[*_~`]|[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200B}-\u{200F}\u{202A}-\u{202E}\u{2066}-\u{2069}]/gu, ' ').replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b(?:\+?\d[\d -]{8,}\d)\b/g, ' ').replace(/\b\d+(?:\.\d+)? ?(?:marks?|%|percent|credits?)\b/gi, ' ')
    .replace(/\bday after\b(?! tomorrow)/gi, 'day after tomorrow').replace(/\b(?:aaj|aj)\b/gi, 'today').replace(/\bkal\b/gi, 'tomorrow').replace(/\bparso+n?\b/gi, 'day after tomorrow')
    .replace(/\b(\d{1,2}(?::\d\d)?) ?baje\b/gi, 'at $1').replace(/\bsubah\b/gi, 'morning').replace(/\bshaam\b/gi, 'evening').replace(/\b(?:dopahar|dopeher)\b/gi, 'afternoon')
    .replace(/\bsom(?:v|w)aa?r\b/gi, 'monday').replace(/\bmangal(?:v|w)aa?r\b/gi, 'tuesday').replace(/\bbudh(?:v|w)aa?r\b/gi, 'wednesday').replace(/\b(?:guru|veer)(?:v|w)aa?r\b/gi, 'thursday').replace(/\bshukra?(?:v|w)aa?r\b/gi, 'friday').replace(/\bshani(?:v|w)aa?r\b/gi, 'saturday')
    .replace(/\b(?:hrs|hours)\b(?= |$)/gi, '').replace(/\b([01]?\d|2[0-3])(\d\d) ?hrs?\b/gi, '$1:$2').replace(/[ \t]+/g, ' ');
}
const tidyTitle = t => {
  t = t.replace(/^\W*(?:\d{1,2}[.)]\s+)?/, '').replace(/^(?:(?:dear|hello|hi|hey|good (?:morning|evening|afternoon))\b[\w ]{0,14}?\b(?:all|everyone|students|guys|friends|class|sir)?[\s,.!:-]+|(?:guys|everyone|attention|notice|reminder|important|urgent|update|note|fyi|all)\b[\s,.!:-]+|(?:please|kindly|pls|plz)\s+(?:note(?: that)?|be informed(?: that)?)[\s,:-]+|(?:please|kindly|pls|plz)\s+)+/i, '');
  t = t.replace(/\s*\b(?:is|are|will be|hai|hoga|hogi|has to be|to be)?\s*(?:scheduled|held|conducted|submitted|there|rakha|rakhi)?\s*(?:tak|hai|karna hai|karni hai|karwani hai|on|by|at|before|till|is|are|the|of|for|from|in|,|-|:|\.)*\s*$/i, '').trim();
  if (t.length > 80) t = t.slice(0, 78).replace(/\s+\S*$/, '') + '…';
  return t ? t[0].toUpperCase() + t.slice(1) : '';
};
/** The subject a message is about: by code, by number ("610"), or by the name you gave it. */
function subjectIn(s, t) {
  const low = t.toLowerCase(), codes = [...new Set(s.classes.map(c => c.code))];
  return codes.find(c => low.replace(/\s/g, '').includes(c.toLowerCase())) || codes.find(c => { const n = s.subjects[c]?.name?.toLowerCase(); return n && n.length > 2 && low.includes(n); })
    || codes.find(c => { const n = c.match(/\d{3}/)?.[0]; return n && new RegExp(`(?<![\\d:])${n}(?![\\d:])`).test(t); }) || null;
}
/** True when the message names other groups only, such as 2A12 for somebody in 2A11. */
function others(s, t) {
  if (!s.group) return false; const own = s.group.toUpperCase(), g = [...t.toUpperCase().matchAll(/\b\d[A-Z]\d{1,2}[A-Z]?\b/g)].map(m => m[0]);
  return g.length > 0 && !g.some(x => own.startsWith(x) || x.startsWith(own));
}
/** -> [{title,date,time,exam,kind:'task'|'off'|'move',sure,keys}] */
export function readNotice(text, sent, s) {
  const clean = normal(text), lines = clean.split(/\n+/).map(x => x.trim()).filter(x => x.length > 3), today = iso(sent), out = [];
  const P = l => { const p = parseQuick(l, sent); return p.dated && p.date && diffDays(today, p.date) >= 0 && diffDays(today, p.date) <= 150 ? p : null; };
  const make = (l, head, full) => {
    const p = P(l); if (!p) return null; const code = subjectIn(s, l) || subjectIn(s, head || '') , bulk = full || l;
    if (OFF.test(l)) return { kind: 'off', title: '', type: /\b(lab|practical)\b/i.test(l) ? 'P' : /\b(tut|tutorial)\b/i.test(l) ? 'T' : /\blecture\b/i.test(l) ? 'L' : null, code, date: p.date, time: p.time, sure: false };
    if (!WORK.test(bulk) && !MOVE.test(bulk)) return null;
    let title = tidyTitle(p.title); if (head && !WORK.test(title)) title = tidyTitle(`${head}: ${title}`); if (!title) title = tidyTitle(l);
    if (code && !subjectIn(s, title)) title = `${title} (${subjName(s, code)})`;
    return { kind: MOVE.test(bulk) ? 'move' : 'task', title, code, date: p.date, time: p.time, exam: EXAM.test(bulk) && !/\b(syllabus|marks|result|copy|copies|form|submit|submission|file|report|regist\w+|apply)\b/i.test(l), sure: !MOVE.test(bulk) && !ASK.test(bulk) && !PAST.test(bulk) && !others(s, bulk) };
  };
  const dated = lines.filter(P);
  if (dated.length > 1) { const head = lines[0] === dated[0] ? '' : lines[0]; for (const l of dated) { const x = make(l, head.length < 60 ? head : ''); if (x) out.push(x); } }
  if (!out.length && dated.length) { // one date: the work may stand on another line than the date
    const d = dated[0], w = WORK.test(d) || OFF.test(d) ? d : `${lines.find(l => WORK.test(l) || OFF.test(l)) || ''} ${d}`; const x = make(w, '', clean); if (x) out.push(x);
  }
  return out.slice(0, 8);
}
const words = t => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(w => w.length > 2 && !['the', 'for', 'and', 'submission', 'submit', 'reminder'].includes(w)));
function same(a, b) { if (a.date !== b.date) return false; const x = words(a.title), y = words(b.title), n = [...x].filter(w => y.has(w)).length; return n >= Math.max(1, Math.min(x.size, y.size) * .6); }

/** A message from a chosen group. From the class representative, clear ones are added at once; the rest wait for a yes. */
export function takeNotice(s, a, now) {
  const w = s.settings.wa, g = String(a.g || ''), from = String(a.from || ''), text = String(a.text || '').slice(0, 1500);
  if (!w.on || !w.groups.includes(g) || !text) return; const trusted = w.people.includes(from), sent = new Date(Math.min(now.getTime(), +a.t || now.getTime()));
  if (now - sent > 3 * 864e5) return;
  for (const x of readNotice(text, sent, s)) {
    if (x.kind === 'off') {
      const day = classesOn(s, x.date).filter(c => !x.type || c.type === x.type), hit = x.code ? day.filter(c => c.code === x.code && (!x.time || c.s === x.time)) : x.time ? day.filter(c => c.s === x.time) : [];
      if (!hit.length || hit.every(c => s.att[attKey(x.date, c)])) continue;
      x.keys = hit.map(c => attKey(x.date, c)); x.title = `No ${subjName(s, hit[0].code)} on ${DOW[dow(x.date)]} at ${hit.map(c => fmt(c.s)).join(', ')}`;
    } else if (s.tasks.some(t => same(t, x))) continue;
    if (s.notices.some(n => n.date === x.date && n.kind === x.kind && same(n, x))) continue;
    // limits, so that nobody can flood the list: 6 automatic tasks a day, 5 open questions for anybody else
    if (!trusted && s.notices.filter(n => n.st === 'new' && n.from === from).length >= 5) continue;
    const room = s.notices.filter(n => n.auto && n.at > now.getTime() - 864e5).length < 6;
    if (trusted && s.notices.filter(n => n.st === 'new' && n.from === from).length >= 15) continue;
    const n = { id: uid(), ...x, g, from, text, at: now.getTime(), st: 'new' }; s.notices.push(n);
    if (trusted && x.sure && w.auto && room) acceptNotice(s, n.id, true);
  }
  while (s.notices.length > 40) { const old = now.getTime() - 864e5, i = [n => n.st === 'no', n => n.st === 'added' && n.at < old, n => n.st === 'new' && !w.people.includes(n.from), n => n.st === 'added'].map(f => s.notices.findIndex(f)).find(k => k >= 0) ?? 0; s.notices.splice(i, 1); }
}
export function acceptNotice(s, id, auto) {
  const n = s.notices.find(x => x.id === id); if (!n || n.st === 'added') return; n.st = 'added'; n.auto = !!auto;
  if (n.kind === 'off') for (const k of n.keys) s.att[k] = 'C';
  else { n.task = uid(); s.tasks.push({ id: n.task, title: n.title, date: n.date, time: n.time, exam: n.exam, done: null, src: { g: n.g, from: n.from, text: n.text } }); }
}
export function refuseNotice(s, id) {
  const n = s.notices.find(x => x.id === id); if (!n) return;
  if (n.st === 'added') { if (n.kind === 'off') { for (const k of n.keys) if (s.att[k] === 'C') delete s.att[k]; } else s.tasks = s.tasks.filter(t => t.id !== n.task); }
  n.st = 'no';
}
export const waitingNotices = s => s.notices.filter(n => n.st === 'new');
export const noticeWhen = n => `${fmtDate(n.date)}${n.time && n.kind !== 'off' ? `, ${fmt(n.time)}` : ''}`;
