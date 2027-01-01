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
