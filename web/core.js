// Pure logic: no DOM, no phone calls. Everything here runs in the tests too.
import { takeNotice, acceptNotice, refuseNotice, waitingNotices, noticeWhen } from './notices.js';
export { acceptNotice, refuseNotice, waitingNotices, noticeWhen };
export const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MIN = 60000, DAY = 86400000;

/* ---------- dates: 'YYYY-MM-DD', times: 'HH:MM', always local ---------- */
export const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const toDate = (date, time = '00:00') => {
  const [y, m, d] = date.split('-').map(Number), [h, i] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, i);
};
export const ts = (date, time) => toDate(date, time).getTime();
export const addDays = (date, n) => { const d = toDate(date); d.setDate(d.getDate() + n); return iso(d); };
export const dow = date => toDate(date).getDay();
export const diffDays = (a, b) => Math.round((ts(b, '12:00') - ts(a, '12:00')) / DAY);
export const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const fromMins = m => { m = ((m % 1440) + 1440) % 1440; return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`; };
export const fmt = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; };
export const fmtShort = t => fmt(t).replace(/ (am|pm)/, '');
export const fmtDate = d => `${DOW[dow(d)].slice(0, 3)} ${+d.slice(8)} ${MON[+d.slice(5, 7) - 1].slice(0, 3)}`;
export const fmtLong = d => `${DOW[dow(d)]}, ${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
export const relDay = (d, today) => {
  const n = diffDays(today, d);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : n > 1 && n < 7 ? DOW[dow(d)] : fmtDate(d);
};
export const dur = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
export const plural = (n, w, p = w.endsWith('ss') ? w + 'es' : w + 's') => `${n} ${n === 1 ? w : p}`;
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const TYPE = { L: 'Lecture', T: 'Tutorial', P: 'Lab' };

/* ---------- state ---------- */
export const fresh = () => ({
  v: 1, setup: false, group: '', classes: [], subjects: {}, cal: null, tasks: [], notes: [], projects: [],
  alarms: [], over: {}, att: {}, wakeLog: [], focus: null, notices: [], later: {}, checked: '',
  settings: {
    name: '', lead: 75, evening: '21:30', weekend: '', holidayWake: '08:30', examWake: '07:00', min: 75,
    classAlert: 10, attAsk: true, quiet: true, speak: true, bedtime: true, sleepHrs: 7.5, nudge: 7, taskBefore: 30,
    calId: null, hidden: [], lock: false, theme: 'auto', snooze: 5, focusMins: 25,
    wa: { on: false, groups: [], people: [], auto: true },
  },
});
export const upgrade = s => {
  const f = fresh(); if (!s || typeof s !== 'object') return f;
  const o = { ...f, ...s, settings: { ...f.settings, ...(s.settings || {}) } }, kind = v => Array.isArray(v) ? 'a' : v === null ? 'n' : typeof v;
  for (const k of Object.keys(f)) if (['a', 'object'].includes(kind(f[k])) && kind(o[k]) !== kind(f[k])) o[k] = f[k]; // a damaged backup must not break the screens
  for (const k of ['classes', 'tasks', 'notes', 'projects', 'alarms', 'notices', 'wakeLog']) o[k] = o[k].filter(x => kind(x) === 'object');
  if (o.cal && !(kind(o.cal) === 'object' && kind(o.cal.days) === 'object' && typeof o.cal.start === 'string' && typeof o.cal.end === 'string')) o.cal = null;
  o.settings.wa = { ...f.settings.wa, ...(kind(o.settings.wa) === 'object' ? o.settings.wa : {}) };
  const live = o.projects.filter(p => !p.done); if (live.length && live.every(p => p.active === undefined)) live.sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1).forEach((p, i) => { p.active = i < 3; });
  return o;
};

/* ---------- what kind of day is it ---------- */
export function dayInfo(s, date) {
  const w = dow(date);
  if (!s.cal) return w >= 1 && w <= 5 ? { kind: 'teach', tt: w, name: '' } : { kind: 'weekend', name: '' };
  const d = s.cal.days[date];
  if (d) return { kind: d.k, name: d.n || '', tt: d.k === 'teach' ? (d.tt || w) : 0, swap: !!d.tt && d.tt !== w };
  return { kind: w === 0 || w === 6 ? 'weekend' : 'none', name: '' };
}
export const classesOn = (s, date) => {
  const i = dayInfo(s, date);
  return i.kind === 'teach' ? s.classes.filter(c => c.day === i.tt).sort((a, b) => a.s < b.s ? -1 : 1) : [];
};
export const subjName = (s, code) => s.subjects[code]?.name || code;
export const attKey = (date, c) => `${date}|${c.s}|${c.code}`;
export const isOff = (s, date, c) => s.att[attKey(date, c)] === 'C';

const FREE = { holiday: 'Holiday', nt: 'No teaching', break: 'Break', exam: 'Exams' };
export const dayLabel = i => i.name || FREE[i.kind] || '';

/** Runs of days off and exams from `from` for n days: [{from,to,name,kind}] */
export function specialDays(s, from, n) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const d = addDays(from, k), i = dayInfo(s, d), last = out[out.length - 1];
    if (i.swap) { out.push({ from: d, to: d, kind: 'swap', name: `${DOW[i.tt]}'s timetable` }); continue; }
    if (!FREE[i.kind]) continue;
    const name = dayLabel(i);
    if (last && last.name === name && last.kind === i.kind && diffDays(last.to, d) <= 2) last.to = d;
    else out.push({ from: d, to: d, kind: i.kind, name });
  }
  return out;
}

/* ---------- smart alarm ---------- */
export function smartAlarm(s, date) {
  const o = s.over[date], st = s.settings;
  if (o === 'off') return { t: null, why: 'Turned off for this day' };
  if (o) return { t: o, why: 'You set this time' };
  const i = dayInfo(s, date), first = classesOn(s, date).find(c => !isOff(s, date, c));
  const exam = s.tasks.filter(t => t.exam && !t.done && t.date === date && t.time && !(t.src && !t.mine && t.time < '07:00')).sort((a, b) => a.time < b.time ? -1 : 1)[0];
  const start = [first && { t: first.s, n: subjName(s, first.code) }, exam && { t: exam.time, n: exam.title }].filter(Boolean).sort((a, b) => a.t < b.t ? -1 : 1)[0];
  if (start) return { t: fromMins(Math.max(0, mins(start.t) - st.lead)), why: `${dur(st.lead)} before ${start.n}` };
  const w = dow(date);
  if (w === 0 || w === 6) return { t: st.weekend || null, why: st.weekend ? 'Weekend time' : 'No alarm on weekends' };
  if (i.kind === 'exam') return { t: st.examWake || null, why: 'Exam period', ask: true };
  if (FREE[i.kind]) return { t: st.holidayWake || null, why: dayLabel(i), ask: true };
  return { t: null, why: i.kind === 'teach' ? 'No classes' : 'Outside the semester' };
}
export function alarmsOn(s, date) {
  const out = [], a = smartAlarm(s, date);
  if (a.t) out.push({ id: 'smart-' + date, t: a.t, label: 'Wake up', why: a.why, smart: true });
  for (const x of s.alarms) if (x.on && (x.date ? x.date === date : (x.days || []).includes(dow(date)))) out.push({ id: `${x.id}-${date}`, t: x.t, label: x.label || 'Alarm', why: '' });
  return out.sort((p, q) => p.t < q.t ? -1 : 1);
}
export function nextAlarm(s, now) {
  const today = iso(now);
  for (let k = 0; k < 15; k++) { const d = addDays(today, k), a = alarmsOn(s, d).find(x => ts(d, x.t) > now.getTime()); if (a) return { ...a, date: d }; }
  return null;
}
/** Learns from snoozing: if most recent mornings needed it, offer that much more time. */
export function wakeInsight(s) {
  const log = s.wakeLog.slice(-7);
  if (log.length < 4) return null;
  const late = log.filter(l => l.n > 0);
  if (late.length * 2 <= log.length) return null;
  const add = Math.min(30, Math.max(5, Math.round(late.reduce((a, l) => a + l.n, 0) / late.length * s.settings.snooze / 5) * 5));
  return { add, text: `You snoozed on ${late.length} of your last ${log.length} mornings. Ring ${add} minutes earlier?` };
}

/* ---------- tasks ---------- */
export const openTasks = s => s.tasks.filter(t => !t.done);
const byWhen = (a, b) => (a.date || '9') + (a.time || '99') < (b.date || '9') + (b.time || '99') ? -1 : 1;
/** Tasks for a day; today also carries everything unfinished. */
export const tasksOn = (s, date, today) => openTasks(s).filter(t => t.date === date || (date === today && t.date && t.date < today && !t.exam)).sort(byRank(s, today));
export function toggleTask(s, id, today) {
  const t = s.tasks.find(x => x.id === id); if (!t) return;
  t.done = t.done ? null : today;
  if (t.done && t.repeat && t.date) {
    let d = t.date; do d = addDays(d, t.repeat === 'daily' ? 1 : 7); while (d <= today);
    s.tasks.push({ ...t, id: uid(), date: d, done: null }); delete t.repeat;
  }
}

/* ---------- priority: worked out from the deadline, the kind of work and its length ---------- */
export function guessMins(t) {
  const x = t.title.toLowerCase();
  if (/\b(call|message|mail|email|pay|buy|order|book|print|charge|bring|carry|send|ask|renew)\b/.test(x)) return 15;
  if (t.exam) return 120; if (/\b(report|project|presentation|ppt|design|assignment|file)\b/.test(x)) return 90; return 30;
}
export const taskMins = t => t.mins || guessMins(t);
/** -> {n: 0..150, level: 2 high, 1 medium, 0 low, why} */
export function priority(t, today) {
  let n, why; const len = taskMins(t);
  if (!t.date) { n = 15; why = 'No date'; }
  else {
    const d = diffDays(today, t.date); n = d < 0 ? 100 : d === 0 ? 92 : d === 1 ? 76 : d === 2 ? 62 : d === 3 ? 52 : d <= 7 ? 38 : d <= 14 ? 24 : 12;
    why = d < 0 ? `${plural(-d, 'day')} late` : d === 0 ? `Due today${t.time ? ` at ${fmt(t.time)}` : ''}` : d === 1 ? 'Due tomorrow' : `Due in ${d} days`;
    if (len >= 90 && d > 0 && d <= 7) { n += 12; why += `, needs about ${dur(len)}`; }
    if (t.exam && d >= 0) { n += d <= 10 ? 18 : 6; why = why.replace('Due ', 'Exam '); }
    else if (/\b(submit|submission|assignment|report|fees?|deadline|last date|registration)\b/i.test(t.title)) n += 8;
  }
  if (t.pri === 'high') { n += 60; why = `Marked high. ${why}`; } if (t.pri === 'low') { n -= 60; why = `Marked low. ${why}`; }
  return { n, level: n >= 70 ? 2 : n >= 35 ? 1 : 0, why };
}
const byRank = (s, today) => (a, b) => priority(b, today).n - priority(a, today).n || byWhen(a, b);
export const ranked = (s, today) => openTasks(s).sort(byRank(s, today));
/** How long you are free from now: until the next class or event, or until bedtime. */
export function freeNow(s, now, cev = []) {
  const d = iso(now), t = hm(now), busy = [...classesOn(s, d).filter(c => !isOff(s, d, c)).map(c => ({ s: c.s, e: c.e, n: subjName(s, c.code), cls: true })), ...eventsOn(cev, d).filter(e => !e.allDay).map(e => ({ s: e.s, e: e.e, n: e.title }))].sort((a, b) => a.s < b.s ? -1 : 1);
  const cur = busy.find(b => b.s <= t && b.e > t); if (cur) return { busy: cur };
  const next = busy.find(b => b.s > t); if (next) return { min: mins(next.s) - mins(t), until: next.s, next: next.n };
  const w = smartAlarm(s, addDays(d, 1)).t || '08:00', bed = mins(w) + 1440 - s.settings.sleepHrs * 60, left = Math.round(bed - mins(t));
  return { min: Math.max(0, left), until: fromMins(bed), bed: true };
}
/** The one thing to do now, or null. */
export function nowCard(s, now, cev = []) {
  const f = freeNow(s, now, cev), today = iso(now), at = now.getTime(); if (f.busy || (f.bed && f.min < 20) || f.min < 10) return null;
  const ok = id => !(s.later[id] > at);
  const c = openTasks(s).filter(t => ok(t.id) && !(t.remind && t.time) && !(t.exam && t.date < today)).map(t => ({ id: t.id, title: t.title, mins: taskMins(t), ...priority(t, today) }));
  for (const p of s.projects) if (!p.done && p.active && p.next && ok(p.id)) { const r = priority({ title: p.next, date: p.due, mins: 60 }, today); c.push({ id: p.id, project: true, title: p.next, of: p.name, mins: 60, ...r, n: p.due ? r.n - 4 : 30, why: p.due ? r.why : 'Active project' }); }
  c.sort((a, b) => b.n - a.n); if (!c.length) return null;
  let x = c[0]; if (x.mins > f.min) x = c.find(y => y.mins <= f.min && x.n - y.n <= 30) || x; // something that fits beats something slightly more urgent that does not
  return { ...x, free: f, fits: x.mins <= f.min, work: Math.max(10, Math.min(x.mins, f.min - (f.bed ? 0 : 5))) };
}
/** What to take along: kept once per subject, separately for labs. */
export function carry(s, date) {
  const out = []; for (const c of classesOn(s, date)) { if (isOff(s, date, c)) continue; const o = s.subjects[c.code] || {}; for (const x of `${o.carry || ''},${c.type === 'P' ? o.carryP || '' : ''}`.split(',').map(y => y.trim()).filter(Boolean)) if (!out.some(y => y.toLowerCase() === x.toLowerCase())) out.push(x); }
  return out;
}
/** Exams and deadlines ahead, plus exam periods out of the academic calendar. */
export function countdowns(s, today, within = 60) {
  const out = openTasks(s).filter(t => t.date && t.date >= today && (t.exam || t.big)).map(t => ({ name: t.title, date: t.date }));
  for (const p of s.projects) if (p.due && p.due >= today && !p.done) out.push({ name: p.name, date: p.due });
  if (s.cal && s.cal.start > today) out.push({ name: 'Semester starts', date: s.cal.start });
  if (s.cal) { const seen = new Set(); for (const d of Object.keys(s.cal.days).sort()) { const x = s.cal.days[d]; if (x.k === 'exam' && !seen.has(x.n)) { seen.add(x.n); if (d > today) out.push({ name: `${x.n} starts`, date: d }); } } }
  return out.map(c => ({ ...c, days: diffDays(today, c.date) })).filter(c => c.days <= within).sort((a, b) => a.days - b.days);
}
export const staleProjects = (s, today) => s.settings.nudge ? s.projects.filter(p => !p.done && p.active && diffDays(p.touched, today) >= s.settings.nudge) : [];

/* ---------- attendance ---------- */
export function attendance(s, today) {
  const by = {}, min = s.settings.min / 100;
  const get = c => by[c] ||= { code: c, name: subjName(s, c), p: s.subjects[c]?.p || 0, t: s.subjects[c]?.t || 0, left: 0 };
  for (const c of s.classes) get(c.code);
  for (const [k, v] of Object.entries(s.att)) { if (v === 'C') continue; const r = get(k.split('|')[2]); r.t++; if (v === 'P') r.p++; }
  if (s.cal) for (let d = today; d <= s.cal.end; d = addDays(d, 1)) for (const c of classesOn(s, d)) if (!s.att[attKey(d, c)]) get(c.code).left++;
  const list = Object.values(by).map(r => ({ ...r, ...standing(r.p, r.t, r.left, min), min: s.settings.min })).sort((a, b) => a.code < b.code ? -1 : 1);
  const p = list.reduce((a, r) => a + r.p, 0), t = list.reduce((a, r) => a + r.t, 0);
  return { list, p, t, pct: t ? p / t * 100 : null };
}
/** canMiss: classes in a row you could miss now. need: classes in a row to get back to the limit. */
export function standing(p, t, left, min) {
  const e = 1e-9;
  if (!t) return { pct: null, canMiss: 0, need: 0, semMiss: left ? Math.floor(left * (1 - min) + e) : null, out: false };
  const pct = p / t * 100, ok = p / t + e >= min;
  const canMiss = ok ? Math.max(0, Math.floor(p / min - t + e)) : 0;
  const need = ok ? 0 : min >= 1 ? Infinity : Math.ceil((min * t - p) / (1 - min) - e);
  const semMiss = left ? Math.floor(p + left - min * (t + left) + e) : null;
  return { pct, canMiss: left ? Math.min(canMiss, left) : canMiss, need, semMiss, out: semMiss !== null && semMiss < 0 };
}
export function attText(r) {
  if (r.pct === null) return 'Nothing marked yet';
  if (r.out) return 'Cannot reach the limit this semester';
  if (r.need) return `Attend the next ${r.need} to recover`;
  return r.canMiss ? `You can miss the next ${r.canMiss}` : `Missing the next one drops you below ${r.min}%`;
}
/** Classes that are over and not marked, newest first, for the last n days. */
export function unmarked(s, now, n = 14) {
  const out = [], today = iso(now), t = hm(now);
  for (let k = 0; k < n; k++) { const d = addDays(today, -k); for (const c of classesOn(s, d).reverse()) if ((d < today || c.e <= t) && !s.att[attKey(d, c)]) out.push({ date: d, c }); }
  return out;
}

/* ---------- free time ---------- */
export function gaps(s, date, cev = [], from = '08:00', to = '18:00', min = 40) {
  const busy = [...classesOn(s, date).filter(c => !isOff(s, date, c)).map(c => [c.s, c.e]), ...eventsOn(cev, date).filter(e => !e.allDay).map(e => [e.s, e.e])].sort();
  const out = []; let cur = from;
  for (const [a, b] of busy) { if (a > cur && mins(a) - mins(cur) >= min) out.push([cur, a > to ? to : a]); if (b > cur) cur = b; }
  if (cur < to && mins(to) - mins(cur) >= min) out.push([cur, to]);
  return out;
}

/* ---------- Google Calendar events from the phone: {id,title,b,e,allDay,loc,cal,hol,color} in ms ---------- */
export function eventsOn(cev, date) {
  const a = ts(date), b = ts(addDays(date, 1)), out = [];
  for (const e of cev || []) {
    if (e.allDay) { // all-day events are stored in UTC
      const d0 = new Date(e.b).toISOString().slice(0, 10), d1 = new Date(Math.max(e.b, e.e - 1)).toISOString().slice(0, 10);
      if (date >= d0 && date <= d1) out.push({ ...e, s: '00:00', e_: '24:00' });
    } else if (e.b < b && (e.e > a || (e.e === e.b && e.b >= a))) out.push({ ...e, start: e.b, stop: e.e, s: e.b < a ? '00:00' : hm(new Date(e.b)), e: e.e >= b ? '23:59' : hm(new Date(e.e)) });
  }
  return out.sort((x, y) => (y.allDay ? 1 : 0) - (x.allDay ? 1 : 0) || (x.s < y.s ? -1 : 1));
}

/* ---------- briefs ---------- */
export function brief(s, date, cev, today = date) {
  const cls = classesOn(s, date).filter(c => !isOff(s, date, c)), i = dayInfo(s, date), ev = eventsOn(cev, date), tk = tasksOn(s, date, date), rows = [], say = [];
  const lab = dayLabel(i);
  if (lab) { rows.push({ h: lab, s: i.kind === 'exam' ? 'Exam period, no regular classes' : 'No classes' }); say.push(`It's ${lab}, so there are no regular classes.`); }
  if (i.swap) { rows.push({ h: `${DOW[i.tt]}'s timetable today` }); say.push(`Today follows ${DOW[i.tt]}'s timetable.`); }
  for (const c of cls) rows.push({ t: c.s, h: subjName(s, c.code), s: [TYPE[c.type], c.room].filter(Boolean).join(', ') });
  if (cls.length) say.push(`You have ${plural(cls.length, 'class')}. First is ${spell(subjName(s, cls[0].code))} at ${fmt(cls[0].s)}${cls[0].room && !cls[0].room.includes('/') ? ` in ${spell(cls[0].room)}` : ''}, and you finish at ${fmt(cls[cls.length - 1].e)}.`);
  for (const e of ev) { rows.push({ t: e.allDay ? '' : e.s, h: e.title, s: e.loc || (e.hol ? 'Holiday' : 'Calendar') }); }
  const real = ev.filter(e => !e.hol);
  if (real.length) say.push(`On your calendar: ${real.map(e => e.title + (e.allDay ? '' : ` at ${fmt(e.s)}`)).join(', ')}.`);
  for (const t of tk) rows.push({ t: t.date === date ? t.time || '' : '', h: t.title, s: t.date < date ? `Carried over from ${fmtDate(t.date)}` : priority(t, date).level === 2 ? 'High priority' : 'Task', task: t.id });
  say.push(tk.length ? `${plural(tk.length, 'task')}: ${tk.slice(0, 4).map(t => t.title).join(', ')}${tk.length > 4 ? ', and more' : ''}.` : 'No tasks due.');
  const cd = countdowns(s, date, 21).filter(c => c.days > 0).slice(0, 3);
  for (const c of cd) rows.push({ h: c.name, s: `in ${plural(c.days, 'day')}` });
  if (cd[0]) say.push(`${cd[0].name} in ${plural(cd[0].days, 'day')}.`);
  const hol = specialDays(s, addDays(date, 1), 6).filter(r => r.kind !== 'exam');
  for (const r of hol) rows.push({ h: r.name, s: r.to !== r.from ? `${fmtDate(r.from)} to ${fmtDate(r.to)}` : fmtDate(r.from) });
  if (hol[0]) say.push(hol[0].kind === 'swap' ? `${DOW[dow(hol[0].from)]} runs on ${hol[0].name}.` : `Coming up: ${hol[0].name} on ${DOW[dow(hol[0].from)]}.`);
  const bag = carry(s, date); if (bag.length) { rows.splice(cls.length + (lab ? 1 : 0) + (i.swap ? 1 : 0), 0, { h: `Take: ${bag.join(', ')}` }); say.push(`Take ${bag.join(', ')}.`); }
  const pr = s.projects.filter(p => !p.done && p.active && p.next).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1).slice(0, 3);
  for (const p of pr) rows.push({ h: p.name, s: `Next: ${p.next}` });
  if (pr.length) say.push(`Projects: ${pr.map(p => `${p.name}, next step ${p.next}`).join('. ')}.`);
  return { title: fmtLong(date), rows, speech: `Good morning${s.settings.name ? ' ' + s.settings.name : ''}. ${fmtLong(date)}. ${say.join(' ')}`, cls, tasks: tk, events: ev };
}
// "UEE610" is read out letter by letter
const spell = x => x.replace(/\b([A-Z]{1,4})(\d{2,4})\b/g, (_, a, b) => `${a.split('').join(' ')} ${b.length === 3 ? b[0] + ' ' + (b[1] === '0' ? 'oh ' + b[2] : b.slice(1)) : b}`);

/* ---------- the plan the phone runs while the app is closed ---------- */
export function buildPlan(s, now, cev = []) {
  const st = s.settings, t0 = now.getTime(), today = iso(now), alarms = [], events = [], H = 10;
  const ev = (at, o) => { if (at > t0 - 10 * MIN) events.push({ at, k: 'notif', until: at + 3 * 3600000, ...o }); };
  const lateAt = ts(today, st.evening || '21:30');
  for (let k = 0; k <= H; k++) {
    const d = addDays(today, k), cls = classesOn(s, d).filter(c => !isOff(s, d, c));
    const al = alarmsOn(s, d);
    for (const a of al) {
      const at = ts(d, a.t); if (at <= t0 - MIN) continue;
      const b = a.smart ? brief(s, d, cev) : null;
      alarms.push({ id: a.id, at, label: a.label, sub: a.why, brief: b && { title: b.title, rows: b.rows.slice(0, 14).map(r => ({ t: r.t ? fmtShort(r.t) : '', h: r.h, s: r.s || '' })), speech: st.speak ? b.speech : '' } });
    }
    const wake = al.find(a => a.smart);
    if (st.bedtime && wake) {
      const at = ts(d, wake.t) - st.sleepHrs * 3600000 - 15 * MIN;
      ev(at, { id: 'bed', ch: 'plan', title: `Alarm is at ${fmt(wake.t)}`, text: `Sleep by ${fmt(hm(new Date(at + 15 * MIN)))} to get ${st.sleepHrs} hours.`, until: ts(d, wake.t) });
    }
    let run = null; const runs = []; // classes with breaks of 15 min or less are one stretch
    for (const c of cls) { if (run && mins(c.s) - mins(run.e) <= 15) { run.e = c.e; run.n++; } else runs.push(run = { s: c.s, e: c.e, n: 1 }); }
    cls.forEach(c => {
      const key = attKey(d, c), nm = subjName(s, c.code);
      const first = runs.find(x => x.s === c.s);
      if (st.classAlert && first) ev(ts(d, c.s) - st.classAlert * MIN, { id: 'class', ch: 'class', title: `${nm} at ${fmt(c.s)}`, text: [TYPE[c.type], c.room, first.n > 1 ? `${first.n} classes until ${fmt(first.e)}` : c.teacher].filter(Boolean).join(', '), until: ts(d, c.s) + 10 * MIN });
      if (st.attAsk && !s.att[key]) ev(ts(d, c.e), { id: 'att-' + key, ch: 'att', title: `Did you attend ${nm}?`, text: `${fmt(c.s)} ${TYPE[c.type] || 'class'}`, until: ts(d, '23:59'), open: 'att', actions: [['Attended', { act: 'att', key, v: 'P' }], ['Missed', { act: 'att', key, v: 'A' }]] });
    });
    if (st.quiet) { // vibrate from the first bell of a stretch to its last
      for (const { s: a, e: b } of runs) { if (ts(d, b) <= t0) continue; events.push({ at: ts(d, a), k: 'ring', mode: 'vibrate' }, { at: ts(d, b), k: 'ring', mode: 'normal' }); }
    }
    for (const t of openTasks(s)) if (t.date === d && t.time && !(t.src && !t.mine && t.time < '07:00')) {
      const at = ts(d, t.time) - (t.remind ? 0 : st.taskBefore * MIN);
      ev(at, { id: 'task-' + t.id, ch: 'task', title: t.title, text: t.remind ? 'Reminder' : `Due at ${fmt(t.time)}`, until: ts(d, '23:59'), actions: [['Done', { act: 'done', id: t.id }]] });
    }
    events.push({ at: (st.evening ? ts(d, st.evening) : ts(d, '21:30')) - 10 * MIN, k: 'refresh' });
    if (wake) events.push({ at: ts(d, wake.t) - 5 * MIN, k: 'refresh' });
    if (st.evening) {
      const at = k ? ts(d, st.evening) : lateAt, tm = addDays(d, 1), b = brief(s, tm, cev), a = smartAlarm(s, tm), un = classesOn(s, d).filter(c => !s.att[attKey(d, c)]).length;
      const due = openTasks(s).filter(t => t.date && t.date <= tm).sort(byRank(s, tm)), i = dayInfo(s, tm), lines = [];
      if (dayLabel(i)) lines.push(dayLabel(i)); if (i.swap) lines.push(`Follows ${DOW[i.tt]}'s timetable`);
      if (b.cls.length) lines.push(`${plural(b.cls.length, 'class')}, ${fmt(b.cls[0].s)} to ${fmt(b.cls[b.cls.length - 1].e)}`);
      for (const e of b.events.slice(0, 3)) lines.push((e.allDay ? '' : fmt(e.s) + ' ') + e.title);
      const bag = carry(s, tm); if (bag.length) lines.push(`Take: ${bag.join(', ')}`);
      for (const t of due.slice(0, 5)) lines.push('• ' + t.title + (t.time && t.date === tm ? `, ${fmt(t.time)}` : ''));
      if (due.length > 5) lines.push(`and ${due.length - 5} more`);
      const near = countdowns(s, tm, 7).filter(c => c.days > 0)[0]; if (near) lines.push(`${near.name} ${near.days === 1 ? 'the day after' : `in ${near.days + 1} days`}`);
      for (const p of staleProjects(s, d).slice(0, 2)) lines.push(`${p.name}: no update in ${diffDays(p.touched, d)} days`);
      lines.push(a.t ? `Alarm: ${fmt(a.t)}` : 'No alarm set'); if (un) lines.push(`${plural(un, 'class')} not marked today`);
      if (dow(d) === 0 && s.projects.some(p => !p.done)) lines.push('New week: pick your three projects');
      const wait = waitingNotices(s).length; if (wait) lines.push(`${plural(wait, 'message')} from the class group to check`);
      const actions = [];
      if (a.t) actions.push(a.ask ? ['Skip alarm', { act: 'over', date: tm, t: 'off' }] : ['No alarm', { act: 'over', date: tm, t: 'off' }], ['Change alarm', { open: 'alarm/' + tm }]);
      else actions.push(['Set alarm', { open: 'alarm/' + tm }]);
      if (un) actions.push(['Attended all', { act: 'attAll', date: d }]);
      ev(at, { id: 'evening', ch: 'evening', title: `Tomorrow: ${b.cls.length ? plural(b.cls.length, 'class') : dayLabel(i) || 'no classes'}, ${plural(due.length, 'task')}`, text: lines[0], lines, actions, open: 'check' });
    }
  }
  for (const n of s.notices) if (n.at > t0 - 5 * MIN && n.st !== 'no' && (n.st === 'new' || n.auto)) // told once, right away
    ev(n.at, { id: 'wa-' + n.id, ch: 'task', title: n.st === 'added' ? `Added: ${n.title}` : n.title, text: `${noticeWhen(n)}. From ${n.from} in ${n.g}`, until: n.at + 12 * 3600000, open: n.st === 'new' ? 'notices' : 'lists', actions: n.st === 'added' ? [['Undo', { act: 'waNo', id: n.id }]] : [[n.kind === 'off' ? 'Mark not held' : 'Add', { act: 'waYes', id: n.id }], ['Ignore', { act: 'waNo', id: n.id }]] });
  if (s.focus && s.focus.end > t0) ev(s.focus.end, { id: 'focus', ch: 'task', title: 'Focus time is up', text: s.focus.title || 'Take a short break.' });
  events.sort((a, b) => a.at - b.at);
  const marks = new Set([t0]);
  for (let k = 0; k <= 7; k++) { const d = addDays(today, k); if (k) marks.add(ts(d)); for (const c of classesOn(s, d)) { marks.add(ts(d, c.s)); marks.add(ts(d, c.e)); } }
  const widget = [...marks].filter(x => x >= t0).sort((a, b) => a - b).map(at => frame(s, new Date(at), cev));
  return { v: 1, made: t0, alarms, events: events.filter(e => e.k === 'refresh' ? e.at > t0 : e.at > t0 - 10 * MIN || e.k === 'ring'), widget, snooze: st.snooze };
}
/** What the home screen widget shows at a moment. */
export function frame(s, at, cev = []) {
  const d = iso(at), t = hm(at), cur = classesOn(s, d).filter(c => !isOff(s, d, c)), now = cur.find(c => c.s <= t && c.e > t), next = cur.find(c => c.s > t);
  const info = dayInfo(s, d), tk = tasksOn(s, d, d), c = now || next;
  let head = '', sub = '';
  if (c) { head = `${subjName(s, c.code)}${c.room ? ', ' + c.room : ''}`; sub = now ? `Now, until ${fmt(c.e)}` : `Next at ${fmt(c.s)}`; }
  else if (cur.length) { head = 'Done for today'; sub = tomorrowLine(s, d); }
  else { head = dayLabel(info) || 'No classes today'; sub = tomorrowLine(s, d); }
  return { at: at.getTime(), day: fmtDate(d), head, sub, tasks: tk.slice(0, 5).map(x => ({ id: x.id, t: x.title, s: x.date < d ? 'late' : x.time ? fmt(x.time) : '' })), left: tk.length };
}
const tomorrowLine = (s, d) => { const c = classesOn(s, addDays(d, 1)); return c.length ? `Tomorrow from ${fmt(c[0].s)}` : 'Nothing tomorrow'; };

/* ---------- things done outside the app (notification buttons, widget, alarm) ---------- */
export function applyInbox(s, acts, now) {
  for (const a of acts) try { applyAct(s, a, now); } catch { /* one bad item must never block the rest */ }
}
function applyAct(s, a, now) {
  {
    if (a.act === 'att' && /^\d{4}-\d\d-\d\d\|\d\d:\d\d\|/.test(a.key) && 'PAC'.includes(a.v)) s.att[a.key] = a.v;
    else if (a.act === 'attAll') { for (const c of classesOn(s, a.date)) s.att[attKey(a.date, c)] ||= 'P'; }
    else if (a.act === 'done') { if (s.tasks.some(t => t.id === a.id && !t.done)) toggleTask(s, a.id, iso(now)); } // a second tap must not undo the first
    else if (a.act === 'wa') takeNotice(s, a, now);
    else if (a.act === 'waYes') acceptNotice(s, a.id);
    else if (a.act === 'waNo') refuseNotice(s, a.id);
    else if (a.act === 'over') s.over[a.date] = a.t;
    else if (a.act === 'woke') {
      if (String(a.id).startsWith('smart-')) { s.wakeLog = s.wakeLog.filter(l => l.d !== a.id.slice(6)); s.wakeLog.push({ d: a.id.slice(6), n: a.n || 0, at: a.at }); s.wakeLog = s.wakeLog.slice(-60); }
      const x = s.alarms.find(y => y.date && String(a.id).startsWith(y.id)); if (x) x.on = false;
    }
  }
}
export function tidy(s, now) { // keep the file small
  const old = addDays(iso(now), -30);
  s.tasks = s.tasks.filter(t => !t.done || t.done > old);
  for (const d of Object.keys(s.over)) if (d < old) delete s.over[d];
  s.alarms = s.alarms.filter(a => !a.date || a.date >= old);
  s.notices = s.notices.filter(n => n.at > now.getTime() - 14 * DAY && !(n.st === 'new' && n.date < iso(now)));
  for (const k of Object.keys(s.later)) if (s.later[k] < now.getTime()) delete s.later[k];
}

/* ---------- typing: "HV assignment Friday 5pm" ---------- */
const WD = '(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)(?:day|nesday|rsday|sday|urday)?';
const MO = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
export function parseQuick(raw, now) {
  let txt = ' ' + raw.trim().replace(/\s+/g, ' ').replace(/(?<![a-z])([ap])\. ?m\b\.?/gi, '$1m') + ' ';
  const today = iso(now), r = { kind: 'task', title: '', date: null, time: null, end: null };
  const take = re => { const m = txt.match(re); if (m) txt = txt.slice(0, m.index) + ' ' + txt.slice(m.index + m[0].length); return m; };
  // spoken sentences: "I have a high voltage assignment at 5 pm", "please add ..."
  const lead = /^ (?:(?:ok|okay|hey|so|um|uh|and|also|please|can you|could you|kindly|add(?: that)?)[, ]+)*(?:(?:i|we) (?:have got to|have to|need to|want to|must|should|have got|have|got)|i've got to|i've got|i've|i'm having|there is|there's|put|schedule)(?: (?:an?|the|my|our|some))?(?= )/i;
  if (take(lead)) txt = txt.replace(/\s+/g, ' ');
  if (take(/^ (?:note|idea|remember that)[:\s]+/i)) { r.kind = 'note'; r.title = txt.trim(); return r; }
  if (take(/^ (?:please )?(?:(?:can you )?wake me(?: up)?|(?:set |add )?(?:an |a |my )?alarm|set (?:an |a )?alarm)\b/i)) r.kind = 'alarm';
  else if (take(/^ (?:add )?(?:an |a )?event[:\s]+/i) || /^ (?:add )?(?:a )?(?:meeting|meet|appointment|call with|dentist|doctor|interview|party)\b/i.test(txt)) r.kind = 'event';
  if (take(/^ (?:please )?remind me(?: to| about)?\b/i)) r.remind = true; else take(/^ (?:add|new|create)(?: a)?(?: task)?[:\s]+/i);
  let m;
  if (m = take(/\bin (\d{1,3}|an?|half an) ?(min|mins|minutes?|hrs?|hours?)\b/i)) {
    const n = /half/i.test(m[1]) ? 0.5 : +m[1] || 1, d = new Date(now.getTime() + n * (/^m/i.test(m[2]) ? 1 : 60) * MIN); r.date = iso(d); r.time = hm(d); r.remind = true;
  }
  if (take(/\bday after tomorrow\b/i)) r.date = addDays(today, 2);
  else if (take(/\b(?:tomorrow|tmrw|tmr|tom)\b/i)) r.date = addDays(today, 1);
  else if (take(/\btonight\b/i)) { r.date = today; r.time = '20:00'; r.soft = true; }
  else if (take(/\btoday\b/i)) r.date = today;
  else if (m = take(/\bin (\d{1,3}) days?\b/i)) r.date = addDays(today, +m[1]);
  else if (m = take(/\b(?:in |after )?(?:a|1|one) week\b|\bnext week\b/i)) r.date = addDays(today, 7);
  else if (m = take(new RegExp(`\\b(?:on |by )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MO}(?: (20\\d\\d))?\\b`, 'i')) ) r.date = mk(+m[1], m[2], m[3], today);
  else if (m = take(new RegExp(`\\b(?:on |by )?${MO} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)(?: (20\\d\\d))?`, 'i'))) r.date = mk(+m[2], m[1], m[3], today);
  else if (m = take(/\b(?:on |by )?(\d{1,2})[/.-](\d{1,2})(?:[/.-](20\d\d|\d\d))?\b(?! ?(?:am|pm))/i)) { if (+m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) r.date = mk(+m[1], MON[+m[2] - 1].slice(0, 3), m[3] && (m[3].length === 2 ? '20' + m[3] : m[3]), today); }
  else if (m = take(new RegExp(`\\b(?:on |by |this )?(next )?${WD}\\b`, 'i'))) {
    const w = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(m[2].slice(0, 3).toLowerCase()); let n = (w - dow(today) + 7) % 7 || 7;
    if (m[1]) { const toMon = (8 - dow(today)) % 7 || 7; n = toMon + (w + 6) % 7; }
    r.date = addDays(today, n);
  }
  const clock = (h, mi, ap) => { h = +h; mi = +(mi || 0); if (h > 23 || mi > 59) return null; if (ap) { if (h > 12 || !h) return null; h = h % 12 + (/p/i.test(ap) ? 12 : 0); } else if (r.kind !== 'alarm' && h >= 1 && h <= 7) h += 12; return `${pad(h)}:${pad(mi)}`; };
  if (m = take(/\b(?:from |at )?(\d{1,2})(?:[:.](\d{2}))? ?(am|pm)? ?(?:to|-|–|till|until) ?(\d{1,2})(?:[:.](\d{2}))? ?(am|pm)\b/i)) {
    r.end = clock(m[4], m[5], m[6]); r.time = clock(m[1], m[2], m[3] || m[6]);
    if (r.time && r.end && r.time > r.end && !m[3]) r.time = clock(m[1], m[2], 'am');
  } else if (m = take(/\b(?:at |by |@ ?|for )?(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\b\.?/i)) r.time = clock(m[1], m[2], m[3]);
  else if (m = take(/(?:\b(?:at|by|for) |@ ?)?\b(\d{1,2}):(\d{2})\b/i)) r.time = clock(m[1], m[2]);
  else if (m = take(/(?:\b(?:at|by) |@ ?)(\d{1,2})\b(?! ?(?:%|percent|st\b|nd\b|rd\b|th\b))/i) || (r.kind === 'alarm' && take(/\b(?:for )?(\d{1,2})\b/))) r.time = clock(m[1], 0);
  else if (take(/\b(?:at )?noon\b/i)) r.time = '12:00';
  else if (take(/\b(?:at )?midnight\b/i)) r.time = '23:59';
  else if (take(/\b(?:in the )?morning\b/i)) r.time = r.kind === 'alarm' ? null : '09:00';
  else if (take(/\b(?:in the )?afternoon\b/i)) r.time = '14:00';
  else if (take(/\b(?:in the )?evening\b/i)) r.time = '18:00';
  delete r.soft; r.dated = !!r.date;
  if (!r.date && r.time) r.date = ts(today, r.time) > now.getTime() ? today : addDays(today, 1);
  if (r.kind === 'event') { r.date ||= today; }
  take(lead); const t = txt.replace(/\s+/g, ' ').replace(/\s+([,.!])/g, '$1').trim().replace(/^(?:to|for|on|at|by|that)\s+/i, '').replace(/[\s,]+(?:on|at|by|due|for|from|in|the)?\s*$/i, '').trim();
  r.title = t ? t[0].toUpperCase() + t.slice(1) : r.kind === 'alarm' ? 'Alarm' : '';
  if (r.kind === 'task' && /\b(exam|quiz|viva|mst|est|test|evaluation)\b/i.test(raw)) r.exam = true;
  return r;
}
function mk(d, mon, y, today) {
  const m = MON.findIndex(x => x.toLowerCase().startsWith(mon.slice(0, 3).toLowerCase())); let yy = +y || +today.slice(0, 4);
  const good = new Date(yy, m, d).getMonth() === m; if (!good) return null;
  let r = `${yy}-${pad(m + 1)}-${pad(d)}`; if (!y && r < today) r = `${yy + 1}${r.slice(4)}`; return r;
}

/* ---------- asking: answers from your own data, on the phone ---------- */
export function answer(raw, s, now, cev = []) {
  const q = raw.trim().toLowerCase();
  if (!/\?$|^(what|when|where|how|can|could|am|is|are|do|does|did|next|show|which|any|who|whats|should)\b/.test(q)) return null;
  const today = iso(now), p = parseQuick(q.replace(/\?/g, ''), now), d = p.date || today, t = hm(now), R = relDay(d, today), low = R.match(/day$|row$/) && R[0] === 'T' && R !== 'Tuesday' && R !== 'Thursday' ? R.toLowerCase() : 'on ' + R;
  const sub = [...new Set(s.classes.map(c => c.code))].find(c => q.includes(c.toLowerCase()) || (s.subjects[c]?.name && q.includes(s.subjects[c].name.toLowerCase())) || (/\d{3}/.test(c) && q.match(/\b\d{3}\b/)?.[0] === c.match(/\d{3}/)[0]));
  const line = c => `${subjName(s, c.code)} at ${fmt(c.s)}${c.room ? ` in ${c.room}` : ''}`;
  if (/\b(skip|bunk|miss|leave)\b/.test(q)) {
    const A = attendance(s, today), pick = sub ? [sub] : [...new Set(classesOn(s, d).map(c => c.code))];
    if (!pick.length) return `You have no classes ${low}.`;
    return pick.map(c => { const r = A.list.find(x => x.code === c); return `${r.name}: ${r.pct === null ? 'nothing marked yet, so I can’t tell' : `${Math.round(r.pct)}%. ${attText(r)}`}.`; }).join('\n');
  }
  if (/attendance|percent/.test(q)) {
    const A = attendance(s, today); if (A.pct === null) return 'No classes are marked yet.';
    const l = A.list.filter(x => x.pct !== null && (!sub || x.code === sub)); return `${sub ? '' : `Overall ${Math.round(A.pct)}%.\n`}${l.map(r => `${r.name}: ${Math.round(r.pct)}%. ${attText(r)}.`).join('\n')}`;
  }
  if (/\b(do now|should i do|what now|priority|important|urgent)\b/.test(q)) { const x = nowCard(s, now, cev), l = ranked(s, today).slice(0, 3); return x ? `${x.of ? x.of + ': ' : ''}${x.title}. ${x.why}.${l.length > 1 ? `\nThen: ${l.filter(t => t.id !== x.id).slice(0, 2).map(t => t.title).join(', ')}` : ''}` : l.length ? `Most important: ${l.map(t => t.title).join(', ')}` : 'Nothing needs you right now.'; }
  if (/holiday|day off|\bbreak\b/.test(q)) { const h = specialDays(s, today, 120).filter(x => ['holiday', 'nt', 'break'].includes(x.kind)).slice(0, 4); return h.length ? h.map(x => `${x.name}: ${fmtDate(x.from)}${x.to !== x.from ? ' to ' + fmtDate(x.to) : ''}`).join('\n') : 'No holidays in your academic calendar ahead.'; }
  if (/\b(mst|est|exams?)\b/.test(q)) { const k = /\bmst\b/.test(q) ? /mst/i : /\best\b/.test(q) ? /est starts/i : /./, c = countdowns(s, today, 200).filter(x => k.test(x.name)).slice(0, 3); return c.length ? c.map(x => `${x.name}: ${fmtDate(x.date)}, ${plural(x.days, 'day')} left`).join('\n') : 'No exams ahead that I know of.'; }
  if (/alarm|wake/.test(q)) { const a = p.date ? { ...smartAlarm(s, d), date: d } : nextAlarm(s, now); return a?.t ? `${fmt(a.t)} ${relDay(a.date, today).toLowerCase() === 'today' ? 'today' : 'on ' + fmtDate(a.date)}. ${a.why || ''}`.trim() : 'No alarm is set.'; }
  if (/next class|where/.test(q) && !/free/.test(q)) {
    for (let k = 0; k < 14; k++) { const x = addDays(today, k), c = classesOn(s, x).find(c => (k || c.s > t) && !isOff(s, x, c) && (!sub || c.code === sub)); if (c) return `${line(c)}, ${k ? relDay(x, today) : 'today'}.`; } return 'No classes in the next two weeks.';
  }
  if (/\bfree\b|gaps?\b/.test(q)) { const g = gaps(s, d, cev).filter(x => d !== today || x[1] > t); return g.length ? `Free ${low}: ${g.map(x => `${fmt(x[0])} to ${fmt(x[1])}`).join(', ')}.` : `No free gaps ${low} between 8 am and 6 pm.`; }
  if (/task|due|to ?do|deadline/.test(q)) { const k = p.date ? tasksOn(s, d, today) : openTasks(s).sort(byWhen).slice(0, 8); return k.length ? k.map(x => `${x.title}${x.date ? `, ${relDay(x.date, today)}` : ''}`).join('\n') : 'Nothing due.'; }
  if (/project/.test(q)) { const k = s.projects.filter(x => !x.done); return k.length ? k.map(x => `${x.name}: ${x.next || x.status || 'no next step'}`).join('\n') : 'No active projects.'; }
  if (/class|schedule|timetable|today|tomorrow|day\b|plan/.test(q)) {
    const c = classesOn(s, d).filter(x => !sub || x.code === sub), e = eventsOn(cev, d), i = dayInfo(s, d), o = [...(dayLabel(i) ? [dayLabel(i)] : []), ...c.map(x => `${fmt(x.s)} ${subjName(s, x.code)}${x.room ? ', ' + x.room : ''}`), ...e.map(x => `${x.allDay ? '' : fmt(x.s) + ' '}${x.title}`), ...tasksOn(s, d, today).map(x => '• ' + x.title)];
    return o.length ? `${R}:\n${o.join('\n')}` : `Nothing ${low}.`;
  }
  return 'I can answer about classes, free time, attendance, tasks, holidays, exams, alarms and projects.';
}
