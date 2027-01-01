// Made-up data for the emulator test, relative to today. Prints base64(gzip(json)).
import * as C from '../web/core.js'; import { gzipSync } from 'node:zlib';
const now = new Date(), T = C.iso(now), s = C.fresh(), what = process.argv[2], soon = +process.argv[3] || 30;
s.setup = true; s.group = '2Z11'; s.settings.name = 'Asha';
for (let d = 1; d <= 6; d++) s.classes.push({ id: 'a' + d, day: d, s: '08:50', e: '09:40', code: 'EEE210', type: 'L', room: 'R102', teacher: '' }, { id: 'b' + d, day: d, s: '10:30', e: '12:10', code: 'EEE216', type: 'P', room: 'Lab 3', teacher: '' }, { id: 'c' + d, day: d, s: '13:50', e: '14:40', code: 'EEE250', type: 'T', room: 'R201', teacher: '' });
const days = {}; for (let i = -5; i < 90; i++) { const d = C.addDays(T, i); if (C.dow(d)) days[d] = { k: 'teach' }; } days[C.addDays(T, 5)] = { k: 'holiday', n: 'Spring Festival' }; s.cal = { start: C.addDays(T, -5), end: C.addDays(T, 89), days };
s.tasks = [{ id: 't1', title: 'Order motor drivers', date: T, done: null }, { id: 't2', title: 'Lab report 3', date: T, time: '23:50', done: null }, { id: 't3', title: 'Quiz on circuits', date: C.addDays(T, 4), time: '09:00', exam: true, done: null }];
s.projects = [{ id: 'p', name: 'Line follower', next: 'Tune the turns', touched: C.addDays(T, -9) }];
let out = s;
if (what === 'rowoff') { const m = soon; s.classes = [0, 1].map(k => ({ id: 'r' + k, day: C.dow(T), s: C.fromMins(m + k * 30), e: C.fromMins(m + k * 30 + 30), code: 'EEE21' + k, type: 'L', room: '', teacher: '' })); days[T] = { k: 'teach' }; for (const c of s.classes) s.att[C.attKey(T, c)] = 'C'; }
if (what === 'row') { // three one-minute classes in a row, starting at the minute given
  const m = soon; s.classes = [0, 1, 2].map(k => ({ id: 'r' + k, day: C.dow(T), s: C.fromMins(m + k), e: C.fromMins(m + k + 1), code: 'EEE21' + k, type: 'L', room: '', teacher: '' })); days[T] = { k: 'teach' };
}
if (what === 'chat') s.settings.wa = { on: true, groups: ['EE 2Z11'], people: ['Riya CR'], auto: true };
if (what === 'plan') { const at = Date.now() + soon * 1000, b = C.brief(s, T, []), key = `${T}|08:50|EEE210`; out = { ...C.buildPlan(s, now), alarms: soon > 9000 ? [] : [{ id: 'smart-' + T, at, label: 'Wake up', sub: '1 h 15 min before EEE210', brief: { title: b.title, rows: b.rows.map(r => ({ t: r.t ? C.fmtShort(r.t) : '', h: r.h, s: r.s || '' })), speech: b.speech } }], events: [{ at: Date.now() + (+process.argv[4] || 99999) * 1000, k: 'notif', until: Date.now() + 9e6, id: 'att-' + key, ch: 'att', title: 'Did you attend EEE210?', text: '8:50 am Lecture', open: 'att', actions: [['Attended', { act: 'att', key, v: 'P' }], ['Missed', { act: 'att', key, v: 'A' }]] }] }; }
process.stdout.write(gzipSync(JSON.stringify(out)).toString('base64'));
