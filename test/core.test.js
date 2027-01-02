import test from 'node:test'; import assert from 'node:assert/strict';
import * as C from '../web/core.js'; import { readTimetable, groupsIn, parseCSV, readCalendar } from '../web/import.js';
const eq = assert.deepEqual, NOW = new Date(2027, 0, 1, 18, 0); // a Friday
const q = t => { const r = C.parseQuick(t, NOW); return [r.kind, r.title, r.date, r.time]; };
test('typing', () => {
  eq(q('HV assignment Friday 5pm'), ['task', 'HV assignment', '2027-01-08', '17:00']);
  eq(q('wake me at 6:30 tomorrow'), ['alarm', 'Alarm', '2027-01-02', '06:30']);
  eq(q('wake me up at 6'), ['alarm', 'Alarm', '2027-01-02', '06:00']);
  eq(q('set an alarm for 7'), ['alarm', 'Alarm', '2027-01-02', '07:00']);
  eq(q('remind me to call mom at 8pm'), ['task', 'Call mom', '2027-01-01', '20:00']);
  eq(q('buy 2 resistors tomorrow'), ['task', 'Buy 2 resistors', '2027-01-02', null]);
  eq(q('submit lab report 12 jan'), ['task', 'Submit lab report', '2027-01-12', null]);
  eq(q('Jan 15 at 4 project demo'), ['task', 'Project demo', '2027-01-15', '16:00']);
  eq(q('note: order ESP32 boards'), ['note', 'order ESP32 boards', null, null]);
  eq(q('meeting with Aman tomorrow 4 to 5pm'), ['event', 'Meeting with Aman', '2027-01-02', '16:00']);
  eq(C.parseQuick('meeting 11 to 1pm', NOW).time, '11:00');
  eq(q('read chapter 3'), ['task', 'Read chapter 3', null, null]);
  eq(q('pay fees by 10/01'), ['task', 'Pay fees', '2027-01-10', null]);
  eq(q('UEE610 quiz next monday 9am'), ['task', 'UEE610 quiz', '2027-01-04', '09:00']);
  eq(C.parseQuick('UEE610 quiz monday', NOW).exam, true);
  eq(q('remind me in 20 min to check print'), ['task', 'Check print', '2027-01-01', '18:20']);
  eq(q('charge drone battery tonight'), ['task', 'Charge drone battery', '2027-01-01', '20:00']);
  eq(q('finish march report'), ['task', 'Finish march report', null, null]);
  eq(q('31 feb thing')[2], null);
});
test('attendance numbers', () => {
  eq(C.standing(3, 4, 40, .75).canMiss, 0); eq(C.standing(6, 6, 40, .75).canMiss, 2); eq(C.standing(2, 4, 40, .75).need, 4);
  for (let t = 1; t < 50; t++) for (let p = 0; p <= t; p++) { const r = C.standing(p, t, 999, .75); if (p / t >= .75) { assert(p / (t + r.canMiss) >= .75 - 1e-9); assert(p / (t + r.canMiss + 1) < .75); } else { assert((p + r.need) / (t + r.need) >= .75 - 1e-9); assert((p + r.need - 1) / (t + r.need - 1) < .75); } }
});
const sem = () => { const s = C.fresh(); s.classes = [{ id: 1, day: 1, s: '09:40', e: '10:30', code: 'AAA101', type: 'L', room: 'R1' }, { id: 2, day: 1, s: '10:30', e: '12:10', code: 'AAA102', type: 'P', room: 'R2' }, { id: 3, day: 2, s: '08:00', e: '08:50', code: 'AAA101', type: 'L', room: 'R1' }]; const days = {}; for (let i = 0; i < 40; i++) { const d = C.addDays('2027-01-04', i); if (C.dow(d)) days[d] = { k: C.dow(d) === 6 ? 'weekend' : 'teach' }; } days['2027-01-26'] = { k: 'holiday', n: 'Republic Day' }; days['2027-01-30'] = { k: 'teach', tt: 1 }; s.cal = { start: '2027-01-04', end: '2027-02-12', days }; return s; };
test('alarm follows the calendar', () => {
  const s = sem();
  eq(C.smartAlarm(s, '2027-01-04').t, '08:25'); eq(C.smartAlarm(s, '2027-01-05').t, '06:45'); eq(C.smartAlarm(s, '2027-01-30').t, '08:25');
  eq(C.smartAlarm(s, '2027-01-26').ask, true); eq(C.smartAlarm(s, '2027-01-26').t, '08:30'); eq(C.smartAlarm(s, '2027-01-02').t, null); eq(C.smartAlarm(s, '2027-01-09').t, null);
  s.over['2027-01-04'] = 'off'; eq(C.smartAlarm(s, '2027-01-04').t, null); eq(C.nextAlarm(s, NOW).date, '2027-01-05');
  s.att['2027-01-05|08:00|AAA101'] = 'C'; eq(C.smartAlarm(s, '2027-01-05').t, null);
});
test('coming up', () => { const s = sem(); eq(C.countdowns(s, '2027-01-01', 60)[0], { name: 'Semester starts', date: '2027-01-04', days: 3 }); eq(C.countdowns(s, '2027-01-04', 60).length, 0); });
test('plan', () => {
  const s = sem(), n = new Date(2027, 0, 3, 20, 0), p = C.buildPlan(s, n);
  eq(p.alarms[0].at, new Date(2027, 0, 4, 8, 25).getTime()); assert(p.alarms[0].brief.rows.length >= 2);
  const att = p.events.filter(e => e.ch === 'att'); eq(att[0].at, new Date(2027, 0, 4, 10, 30).getTime()); eq(att[0].actions.map(a => a[0]), ['Attended', 'Missed']); eq(att.length, new Set(att.map(a => a.id)).size);
  const ring = p.events.filter(e => e.k === 'ring').slice(0, 2); eq(ring.map(r => [r.mode, new Date(r.at).getHours()]), [['vibrate', 9], ['normal', 12]]);
  assert(p.events.some(e => e.id === 'evening' && e.title.startsWith('Tomorrow: 2 classes')));
  for (let i = 1; i < p.events.length; i++) assert(p.events[i].at >= p.events[i - 1].at);
  assert(JSON.stringify(p).length < 90000);
});
test('inbox ignores bad input', () => { const s = sem(); C.applyInbox(s, [{ act: 'att', key: '2027-01-04|09:40|AAA101', v: 'P' }, { act: 'att', key: '__proto__', v: 'P' }, { act: 'zzz' }, { act: 'done', id: 'none' }], NOW); eq(Object.keys(s.att), ['2027-01-04|09:40|AAA101']); });
test('repeat and undo', () => { const s = C.fresh(); s.tasks.push({ id: 'a', title: 'x', date: '2026-12-20', repeat: 'weekly' }); C.toggleTask(s, 'a', '2027-01-01'); eq(s.tasks[1].date, '2027-01-03'); });
test('answers', () => {
  const s = sem(), n = new Date(2027, 0, 4, 9, 0); eq(C.answer('buy milk', s, n), null); eq(C.answer('next class?', s, n), 'AAA101 at 9:40 am in R1, today.');
  assert.match(C.answer('when am i free today?', s, n), /12:10 pm to 6:00 pm/); assert.match(C.answer('next holiday?', s, n), /Republic Day: Tue 26 Jan/); assert.match(C.answer('can I skip AAA101?', s, n), /nothing marked/);
});
test('timetable file', () => {
  const csv = ',,X,HOURS,2Z1,,,,2Y1,\n,,T,,2Z11,,2Z12,,2Y11,2Y12\nM,1,,8:00 AM,UAA101L,,,,UBB101L,\n,,,,R1,,,TCH,R9,\n,2,,8:50:AM,UAA102P,,UAA103P,,,\n,,,,LABX(C1),,LABY(C2),,,\n,3,,9:40: AM,LAB,,LAB,,,\n,,,,AB,,CD,,,\nT,1,,8:00 AM,UAA101P/UAB102/UAC103P,,,,,\n,,,,R1/R2,,,,,\n,2,,8:50 AM,LAB,,,,,\n';
  const rows = parseCSV(csv); eq(groupsIn(rows), ['2Z11', '2Z12', '2Y11', '2Y12']);
  const r = readTimetable(rows, '2Z12').classes; eq(r.map(c => [c.day, c.s, c.e, c.code, c.type, c.room, c.teacher]), [[1, '08:00', '08:50', 'UAA101', 'L', 'R1', 'TCH'], [1, '08:50', '10:30', 'UAA103', 'P', 'C2', 'CD']]);
  eq(readTimetable(rows, '2Z11').classes.length, 3); assert.throws(() => readTimetable(rows, '9Z99'));
});
test('calendar file refuses other PDFs', () => assert.throws(() => readCalendar([{ x: 1, y: 1, w: 5, s: 'Hello' }])));
test('calendar days', () => { const e = { id: 1, title: 'T', allDay: true, b: Date.UTC(2027, 0, 5), e: Date.UTC(2027, 0, 6) }; eq(C.eventsOn([e], '2027-01-05').length, 1); eq(C.eventsOn([e], '2027-01-06').length, 0); eq(C.eventsOn([e], '2027-01-04').length, 0); });
test('three classes in a row stay on vibrate', () => {
  const s = sem(), mk = (a, b) => ({ id: a, day: 3, s: a, e: b, code: 'AAA101', type: 'L', room: '' }); s.classes = [mk('08:50', '09:40'), mk('09:40', '10:30'), mk('10:30', '11:20'), mk('14:40', '15:30')];
  const r = C.buildPlan(s, new Date(2027, 0, 6, 6, 0)).events.filter(e => e.k === 'ring' && C.iso(new Date(e.at)) === '2027-01-06').map(e => [C.hm(new Date(e.at)), e.mode]);
  eq(r, [['08:50', 'vibrate'], ['11:20', 'normal'], ['14:40', 'vibrate'], ['15:30', 'normal']]);
  s.settings.quiet = false; eq(C.buildPlan(s, new Date(2027, 0, 6, 6, 0)).events.filter(e => e.k === 'ring').length, 0);
});
import { readNotice, readShared, addShared, messagesIn } from '../web/notices.js'; import { readFileSync } from 'node:fs';
const S3 = () => { const s = sem(); s.group = '2A11'; s.subjects.AAA102 = { name: 'Machines' }; return s; };
const TUE = new Date(2027, 0, 5, 18, 0);
const N1 = t => readNotice(t, TUE, S3()).map(x => [x.kind, x.title, x.date, x.time, !!x.exam, x.sure]);
test('class group messages', () => {
  eq(N1('Dear all, please submit AAA101 assignment 2 by Friday 5pm'), [['task', 'Submit AAA101 assignment 2', '2027-01-08', '17:00', false, true]]);
  eq(N1('Guys quiz of AAA102 is on 12th Jan 🙏'), [['task', 'Quiz of AAA102', '2027-01-12', null, true, true]]);
  eq(N1('*Reminder*\nLab file submission kal tak'), [['task', 'Lab file submission', '2027-01-06', null, false, true]]);
  eq(N1('Machines ka test hai monday ko 11 baje')[0].slice(2, 5), ['2027-01-11', '11:00', true]);
  eq(N1('Kal AAA102 ki class nahi hogi').map(x => [x[0], x[2], x[5]]), [['off', '2027-01-06', false]]);
  eq(N1("Tomorrow's AAA101 lecture is cancelled")[0][0], 'off');
  eq(N1('AAA101 class shifted to Thursday 2:40 pm')[0].filter((_, i) => i !== 1), ['move', '2027-01-07', '14:40', false, false]);
  eq(N1('Is there any assignment due tomorrow?')[0][5], false); eq(N1('2A12 quiz tomorrow')[0][5], false); eq(N1('2A1 quiz tomorrow')[0][5], true);
  for (const t of ['ok', 'Thanks sir', 'kal milte hai', 'Happy new year 2027 everyone', 'call me 98765 43210', 'movie tomorrow?', 'Result of quiz is out', 'assignment 10/10 marks']) eq(N1(t), [], t);
  eq(N1('Submission dates:\n1. AAA101 report - 11 Jan\n2. Machines file - 13 Jan').map(x => [x[1], x[2]]), [['AAA101 report', '2027-01-11'], ['Machines file', '2027-01-13']]);
  eq(N1('Assignment 3 has been uploaded on LMS.\nLast date is 15 January.')[0].slice(2, 3), ['2027-01-15']);
});
test('a shared message', () => {
  const s = S3(), say = (x, n = TUE) => readShared(s, x, n), sum = l => l.map(x => [x.kind, x.title, x.date, x.time, x.sure, x.have]);
  const a = say('Dear all, please submit AAA101 assignment 2 by Friday 5pm'); eq(sum(a), [['task', 'Submit AAA101 assignment 2', '2027-01-08', '17:00', true, false]]);
  const back = addShared(s, a[0]); eq(s.tasks.length, 1); eq(say('Reminder: AAA101 assignment 2 on Friday')[0].have, true); back(s); eq(s.tasks.length, 0);
  const off = say('AAA101 lecture on Monday is cancelled')[0]; eq([off.kind, off.sure], ['off', false]); eq(C.smartAlarm(s, '2027-01-11').t, '08:25');
  const b2 = addShared(s, off); eq(C.smartAlarm(s, '2027-01-11').t, '09:15'); b2(s); eq(C.smartAlarm(s, '2027-01-11').t, '08:25');
  eq(say('ok thanks'), []); eq(say('AAA102 quiz on 12 Jan?')[0].sure, false);
  // several messages copied at once: each is read from the day it was sent
  eq(sum(say('[04/01, 9:15 pm] Riya CR: Submit lab file tomorrow\n[05/01/27, 18:02] Aman: AAA102 quiz kal hai\nsyllabus unit 1')), [['task', 'Submit lab file', '2027-01-05', null, true, false], ['task', 'AAA102 quiz', '2027-01-06', null, true, false]]);
  eq(messagesIn('[1/13/27, 9:15 PM] X: a', new Date(2027, 0, 20))[0].sent.getDate(), 13); eq(messagesIn('[31/12, 9:15 pm] X: a', TUE)[0].sent.getFullYear(), 2026); eq(messagesIn('[99/99, 9:15 pm] X: a', TUE)[0].sent, TUE);
  eq(say('[20/12/26, 9:15 pm] Riya: submit form by tomorrow'), []); // long over
  assert(say(Array.from({ length: 200 }, (_, k) => `[05/01/27, 6:0${k % 9} pm] A: submit work${k}x on ${6 + k % 20} Jan`).join('\n')).length <= 12); readShared(s, '[['.repeat(3000), TUE); readShared(s, null, TUE);
});
test('nothing that Google blocks on install', () => { const m = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8'); for (const p of ['NOTIFICATION_LISTENER', 'ACCESSIBILITY', 'READ_SMS', 'RECEIVE_SMS']) assert(!m.includes(p), p); });
test('priority and the one thing to do', () => {
  const s = S3(), T = '2027-01-05', t = (id, title, date, o) => ({ id, title, date, done: null, ...o }); const lv = x => C.priority(x, T).level;
  eq([lv(t('a', 'x', '2027-01-04')), lv(t('a', 'x', '2027-01-06')), lv(t('a', 'Submit report', '2027-01-08')), lv(t('a', 'x', '2027-01-30')), lv(t('a', 'x', null)), lv(t('a', 'x', null, { pri: 'high' })), lv(t('a', 'x', T, { pri: 'low' }))], [2, 2, 2, 0, 0, 2, 0]);
  s.tasks = [t('a', 'Read notes', '2027-01-20'), t('b', 'Write lab report', '2027-01-06'), t('c', 'Pay fees', '2027-01-07')];
  eq(C.nowCard(s, TUE).id, 'b'); s.later.b = TUE.getTime() + 1e6; eq(C.nowCard(s, TUE).id, 'c');
  const mon = new Date(2027, 0, 4, 9, 15); eq(C.nowCard(s, mon).id, 'c'); eq(C.nowCard(s, new Date(2027, 0, 4, 9, 50)), null); // 25 min before class: the short one; in class: nothing
  s.projects = [1, 2, 3, 4].map(i => ({ id: 'p' + i, name: 'P' + i, next: 'n' + i, touched: T })); eq(C.upgrade(s).projects.filter(p => p.active).length, 3);
});
test('carry list and one alert per stretch', () => {
  const s = S3(); s.subjects.AAA101 = { carry: 'Calculator' }; s.subjects.AAA102 = { carry: 'calculator', carryP: 'Lab file, apron' }; eq(C.carry(s, '2027-01-04'), ['Calculator', 'Lab file', 'apron']);
  const p = C.buildPlan(s, new Date(2027, 0, 3, 20, 0)); eq(p.events.filter(e => e.id === 'class' && C.iso(new Date(e.at)) === '2027-01-04').length, 1); assert(p.events.find(e => e.id === 'evening').lines.includes('Take: Calculator, Lab file, apron'));
});
test('a cancelled lecture leaves the lab alone', () => { const s = S3(); s.classes.push({ id: 9, day: 3, s: '09:00', e: '09:50', code: 'AAA102', type: 'L' }, { id: 10, day: 3, s: '14:00', e: '15:40', code: 'AAA102', type: 'P' }); eq(readShared(s, 'Tomorrow AAA102 lecture is cancelled', TUE)[0].keys, ['2027-01-06|09:00|AAA102']); });

test('a harmless message can never stop the app', () => {
  const s = S3(); for (const t of ['Results: minimum CGPA 9.0 is required', 'Meet me at 10.00 near LT', 'submit 5/0 ok', 'We won the match 3-0', 'Room 5.0 tomorrow', '0/0/0000', 'submit by 99/99', 'due 31.02']) { C.parseQuick(t, TUE); readNotice(t, TUE, s); }
  const a = [{ act: 'wa', g: 'EE 2A11', from: 'Aman', text: null, t: 'x' }, { act: 'attAll' }, null, { act: 'over', date: '2027-01-06', t: '05:00' }]; C.applyInbox(s, a, TUE); eq(s.over['2027-01-06'], '05:00');
  let x = 7; const r = n => (x = (x * 1103515245 + 12345) % 2147483648) % n, W = ['submit', 'kal', 'quiz', '5.0', '0-3', '12/13', 'monday', '24:61', 'at 0', 'by 13pm', '31 feb', 'AAA101', '\n', '*', 'in 999 days', 'report', '00:00 to 12am', 'next'];
  for (let i = 0; i < 6000; i++) { const t = Array.from({ length: 1 + r(9) }, () => W[r(W.length)]).join(' '); readNotice(t, TUE, s); C.parseQuick(t, TUE); }
});
test('messages cannot pull the alarm into the night', () => {
  for (const t of ['Submit viva form by 12 am tomorrow', 'Quiz tomorrow at 1 am', 'MST tomorrow at 5:30 am']) { const s = S3(); s.classes.push({ id: 5, day: 3, s: '08:00', e: '08:50', code: 'AAA101', type: 'L' }); for (const x of readShared(s, t, TUE)) addShared(s, x); eq(s.tasks.length, 1, t); eq(C.smartAlarm(s, '2027-01-06').t, '06:45', t); }
});
test('tapping done twice, and a damaged backup', () => {
  const s = C.fresh(); s.tasks.push({ id: 'a', title: 'x', date: '2027-01-05', repeat: 'daily', done: null }); C.applyInbox(s, [{ act: 'done', id: 'a' }, { act: 'done', id: 'a' }], TUE); eq(s.tasks.map(t => !!t.done), [true, false]);
  const u = C.upgrade({ tasks: [], classes: [], projects: 5, att: null, settings: { wa: 'x' } }); eq([u.projects, u.att, u.settings.wa], [[], {}, undefined]); C.buildPlan(u, TUE);
});
test('broken entries in a backup', () => { const u = C.upgrade({ tasks: [null, 5, { id: 'a', title: 'x', date: null, done: null }], cal: {}, classes: ['x'], notices: [null] }); eq([u.tasks.length, u.cal, u.classes.length], [1, null, 0]); C.buildPlan(u, TUE); C.attendance(u, '2027-01-05'); });

test('spoken sentences', () => {
  eq(q('I have a high voltage assignment at 5 p.m.'), ['task', 'High voltage assignment', '2027-01-02', '17:00']);
  const noon = new Date(2027, 0, 1, 12, 0), v = t => { const r = C.parseQuick(t, noon); return [r.kind, r.title, r.date, r.time, !!r.exam]; };
  eq(v('I have a high voltage assignment at 5 p.m.'), ['task', 'High voltage assignment', '2027-01-01', '17:00', false]);
  eq(v('please add I have a quiz on Monday at 10'), ['task', 'Quiz', '2027-01-04', '10:00', true]);
  eq(v('okay so tomorrow I have to submit the DSA file by 3 p.m.'), ['task', 'Submit the DSA file', '2027-01-02', '15:00', false]);
  eq(v('I have a meeting with Aman on Tuesday at 4 p.m.'), ['event', 'Meeting with Aman', '2027-01-05', '16:00', false]);
  eq(v('I need to buy jumper wires'), ['task', 'Buy jumper wires', null, null, false]);
  eq(v('we have an evaluation on 12th January at 11:30 a.m.'), ['task', 'Evaluation', '2027-01-12', '11:30', true]);
  eq(v('wake me up at 6:30 tomorrow'), ['alarm', 'Alarm', '2027-01-02', '06:30', false]);
});
test('spoken time ranges', () => { const r = C.parseQuick('I have a meeting with Aman on Friday from 4 to 5 p.m.', NOW); eq([r.kind, r.title, r.time, r.end], ['event', 'Meeting with Aman', '16:00', '17:00']); });
