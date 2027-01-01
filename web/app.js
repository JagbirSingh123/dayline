import * as C from './core.js';
import { N } from './native.js';

const Q = new URLSearchParams(location.search), MODE = Q.get('mode') || 'app';
const $ = s => document.querySelector(s);

/* ---------- small DOM helper: text always goes in as text, never as HTML ---------- */
function h(tag, a, ...kids) {
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(a || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'css') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'cls') { if (v) el.classList.add(...v.split(' ').filter(Boolean)); }
    else if (k === 'value') el.value = v; else if (k === 'disabled') el.disabled = true;
    else el.setAttribute(k, v === true ? '' : v);
  }
  if (name === 'button' && !el.type) el.type = 'button';
  el.append(...kids.flat(9).filter(x => x !== null && x !== undefined && x !== false));
  return el;
}
const P = {
  today: 'M6 3v18M6 7h.01M11 7h8M11 12h6M11 17h8', cal: 'M4 6.5h16v13H4zM4 10.5h16M8 3.5v4M16 3.5v4', list: 'M4 6.5l1.5 1.5L8 5M4 16.5l1.5 1.5L8 15M12 7h8M12 17h8', att: 'M5 20V11M12 20V4M19 20v-6', bell: 'M12 21a8 8 0 100-16 8 8 0 000 16zM12 9v4l2.5 2M4 5.5L6.5 3M20 5.5L17.5 3',
  plus: 'M12 5v14M5 12h14', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', mic: 'M12 3.5a3 3 0 013 3v5a3 3 0 01-6 0v-5a3 3 0 013-3zM5.5 11.5a6.5 6.5 0 0013 0M12 18v3', left: 'M15 5l-7 7 7 7', right: 'M9 5l7 7-7 7', play: 'M8 5.5v13l10-6.5z', vol: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9a4.5 4.5 0 010 6',
};
const ic = n => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', P[n]); s.append(p); return s; };

/* ---------- state ---------- */
let S = C.fresh(), cev = [], info = {}, tab = 'today', calDay = C.iso(new Date()), calMonth = calDay.slice(0, 7), lists = 'tasks', showDone = false, update = null, planTimer = 0;
const now = () => new Date(), today = () => C.iso(new Date());
function load() { const r = JSON.parse(N.load()); let j = null; try { j = r.json ? JSON.parse(r.json) : null; } catch { /* keep the fresh state */ } S = C.upgrade(j); return r.rev; }
/** Every change goes through here: read the newest state, change it, write it, redo if another window was faster. */
function mutate(fn, quiet) {
  for (let i = 0; i < 5; i++) { const rev = load(); const r = fn(S); if (N.save(rev, JSON.stringify(S))) { plan(); if (!quiet) render(); return r; } }
  toast('Could not save. Please try again.');
}
function pushPlan() { clearTimeout(planTimer); planTimer = 0; load(); N.setPlan(JSON.stringify(C.buildPlan(S, now(), visible()))); }
function plan() { clearTimeout(planTimer); if (MODE === 'headless') return; if (MODE === 'app') planTimer = setTimeout(pushPlan, 200); else pushPlan(); }
function takeInbox() {
  let a = []; try { a = JSON.parse(N.inbox()); } catch { return false; } if (!a.length) return false;
  let keep = false; try { keep = !mutate(s => { C.applyInbox(s, a, now()); C.tidy(s, now()); return true; }, true); } catch { N.clearInbox(a.length); return false; /* never let an item stop the app from starting */ }
  if (!keep) N.clearInbox(a.length); return !keep;
}
function loadCal() { try { info = JSON.parse(N.info()); const t = C.ts(today()); cev = info.cal ? JSON.parse(N.calEvents(t - 35 * 864e5, t + 100 * 864e5)) : []; } catch { cev = []; } }
// the version on screen; a newer one may already be on the phone, waiting for the next start
let RUN = 0, hushed = false; const waiting = () => info.web > RUN;
const visible = () => cev.filter(e => !S.settings.hidden.includes(e.cal));

/* ---------- bits ---------- */
let toastT;
function toast(msg, undo, label = 'Undo') { clearTimeout(toastT); const b = h('div', null, h('span', null, msg), undo ? h('button.', { onclick: () => { $('#toast').replaceChildren(); undo(); } }, label) : h('span')); $('#toast').replaceChildren(b); toastT = setTimeout(() => $('#toast').replaceChildren(), undo ? 6000 : 3000); }
/** Undo brings the old state back, but keeps what arrived meanwhile, such as a message from the class group. */
const undoable = (msg, fn) => {
  load(); const before = JSON.stringify(S); mutate(fn); const after = JSON.parse(JSON.stringify(S));
  toast(msg, () => { mutate(s => { const o = JSON.parse(before);
    for (const k of ['tasks', 'notes', 'projects', 'alarms', 'notices', 'classes']) { const known = new Set([...after[k], ...o[k]].map(x => x.id)); o[k].push(...s[k].filter(x => !known.has(x.id))); }
    for (const k of ['att', 'over']) for (const q of Object.keys(s[k])) if (s[k][q] !== after[k][q]) o[k][q] = s[k][q];
    for (const k of Object.keys(s)) delete s[k]; Object.assign(s, o); }); N.setLock(S.settings.lock); N.setChat?.(S.settings.wa.on, JSON.stringify(S.settings.wa.groups)); });
};
const row = (t, sub, o = {}) => h(o.onclick ? 'button.row' : 'div.row', { onclick: o.onclick, cls: o.cls }, o.pre, h('div.grow', null, h('div.t', { cls: o.b === false ? '' : 'b' }, t), sub ? h('div.sub.sm', { cls: o.sc }, sub) : null), o.r === undefined ? null : h('div.r', null, o.r));
const card = (...k) => h('div.card', null, ...k);
const tick = (on, label, f) => h('button.tick', { cls: on ? 'on' : '', 'aria-label': label, onclick: e => { e.stopPropagation(); N.haptic(); f(); } }, h('i', null, on ? ic('check') : null));
const sw = (on, label, f) => h('button.sw', { cls: on ? 'on' : '', role: 'switch', 'aria-checked': String(!!on), 'aria-label': label, onclick: f });
const field = (label, el) => h('label.f', null, h('span', null, label), el);
const inp = (type, value, o = {}) => h('input.in', { type, value: value ?? '', ...o });
const sel = (opts, v, f) => { const e = h('select.in', { onchange: f && (() => f(e.value)) }, opts.map(([k, t]) => h('option', { value: k, selected: String(k) === String(v) }, t))); return e; };
const chips = (opts, v, f) => h('div.chips', null, opts.map(([k, t, c]) => h('button.chip', { cls: k === v ? (c || 'on') : '', 'aria-pressed': String(k === v), onclick: () => f(k) }, t)));

const stack = [];
function sheet(title, build, o = {}) {
  let dirty = !!o.dirty; const box = h('div.sheet', { cls: o.full ? 'full' : '', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }), veil = h('div.veil', { onclick: e => { if (e.target === veil && !o.full) leave(); } }, box), before = document.activeElement;
  for (const k of ['input', 'change']) box.addEventListener(k, () => { dirty = true; });
  const leave = () => { if (!o.full && (o.clean ? !o.clean() : dirty)) sheet('Discard what you typed?', me => h('div.btns', null, h('button.btn.bad', { onclick: () => { me.close(); close(); } }, 'Discard'), h('button.btn', { onclick: me.close }, 'Keep editing'))); else close(); };
  const close = () => { const i = stack.indexOf(me); if (i < 0) return; stack.splice(i, 1); veil.remove(); if (before?.isConnected) before.focus({ preventScroll: true }); o.onclose?.(); if (MODE === 'quick' && !stack.length) N.close(); };
  const draw = () => { const y = box.scrollTop; box.replaceChildren(h('div.hd', null, h('div.tt', null, title), h('button.ic', { 'aria-label': 'Close', onclick: leave }, ic('x'))), ...[build({ close, draw, box })].flat(9).filter(Boolean)); box.scrollTop = y; };
  const me = { close, leave, draw, live: o.live }; stack.push(me); $('#layer').append(veil); draw(); box.focus({ preventScroll: true }); return me;
}

/* ---------- Today ---------- */
function timeline(d) {
  const T = today(), t = C.hm(now()), live = d === T, items = [];
  for (const c of C.classesOn(S, d)) items.push({ s: c.s, e: c.e, t: C.subjName(S, c.code), sub: [C.TYPE[c.type], c.room].filter(Boolean).join(', '), off: C.isOff(S, d, c), go: () => classDay(d, c), mark: S.att[C.attKey(d, c)] });
  for (const e of C.eventsOn(visible(), d)) if (!e.allDay) items.push({ s: e.s, e: e.e, t: e.title, sub: e.loc || 'Google Calendar', go: () => eventSheet(e) });
  items.sort((a, b) => a.s < b.s ? -1 : 1);
  if (!items.length) return null;
  const out = []; let end = null;
  for (const x of items) {
    if (end && C.mins(x.s) - C.mins(end) >= 30) out.push(h('div.slot.gap', { cls: live && t >= x.s ? 'past' : '' }, h('div'), h('div.rail'), h('div.bd', null, `${C.dur(C.mins(x.s) - C.mins(end))} free`)));
    const on = live && x.s <= t && x.e > t, past = d < T || (live && x.e <= t), len = Math.max(1, C.mins(x.e) - C.mins(x.s));
    out.push(h('button.slot', { cls: `${on ? 'now' : past ? 'past' : ''} ${x.off ? 'off' : ''}`, css: { '--p': on ? Math.round((C.mins(t) - C.mins(x.s)) / len * 100) + '%' : '0%', 'min-height': Math.min(104, 44 + len * .32) + 'px' }, onclick: x.go },
      h('div.tm', null, C.fmtShort(x.s)), h('div.rail'), h('div.bd', null, h('div.t', null, x.t), h('div.sub.sm', null, [x.sub, on ? `until ${C.fmt(x.e)}` : '', x.off ? 'not held' : x.mark === 'P' ? 'attended' : x.mark === 'A' ? 'missed' : ''].filter(Boolean).join(', ')))));
    if (!end || x.e > end) end = x.e;
  }
  return h('div.line', null, out);
}
const taskRow = (t, T = today()) => h('div.row', { cls: t.done ? 'done' : '' }, tick(!!t.done, (t.done ? 'Mark not done: ' : 'Mark done: ') + t.title, () => undoable(t.done ? 'Back on the list' : 'Done', s => C.toggleTask(s, t.id, T))),
  h('button.grow', { onclick: () => taskSheet(t) }, h('div.t.b', null, t.title, !t.done && t.date > T && C.priority(t, T).level === 2 ? h('span.pri', null, 'High') : null), t.date ? h('div.sm', { cls: !t.done && t.date < T ? 'warn' : 'sub' }, [t.date < T && !t.done ? `Carried over from ${C.fmtDate(t.date)}` : C.relDay(t.date, T), t.time ? C.fmt(t.time) : '', t.exam ? 'exam' : '', t.repeat || ''].filter(Boolean).join(', ')) : null));
function dayBanner(d) { const i = C.dayInfo(S, d), l = C.dayLabel(i); return l || i.swap ? h('div.bar', null, h('div', null, h('div.b', null, l || `${C.DOW[i.tt]}'s timetable`), h('div.sm.sub', null, l ? (i.kind === 'exam' ? 'Exam period, no regular classes' : 'No classes') : 'In place of a non-teaching day'))) : null; }
const allDay = d => { const e = C.eventsOn(visible(), d).filter(x => x.allDay); return e.length ? h('div.chips', { css: { 'margin-bottom': '16px' } }, e.map(x => h('button.chip', { onclick: () => eventSheet(x) }, x.title))) : null; };
function pToday() {
  const d = today(), a = C.nextAlarm(S, now()), tk = C.tasksOn(S, d, d), un = C.unmarked(S, now(), 7), cd = C.countdowns(S, d, 45).slice(0, 4), sp = C.specialDays(S, d, 8).filter(x => x.from > d && x.kind !== 'exam'), stale = C.staleProjects(S, d), miss = needs();
  const line = timeline(d), tm = C.addDays(d, 1), nextC = C.classesOn(S, tm);
  return [h('div.top', null, h('div', null, h('h1', null, C.DOW[C.dow(d)]), h('div.sub', null, `${+d.slice(8)} ${C.MON[+d.slice(5, 7) - 1]}`)), h('div', { css: { display: 'flex', gap: '12px' } }, h('button.wake', { onclick: () => go('alarm') }, ic('bell'), a ? (a.date === d || a.date === tm ? C.fmt(a.t) : `${C.DOW[C.dow(a.date)].slice(0, 3)} ${C.fmtShort(a.t)}`) : 'Off'), h('button.ic', { 'aria-label': 'Settings', onclick: settings }, ic('gear')))),
    update ? h('button.bar', { onclick: () => { toast('Downloading the update'); N.installUpdate(); } }, h('div.grow', null, h('div.b', null, 'Update ready'), h('div.sm.sub', null, 'Your data stays as it is')), h('span.link', null, 'Update')) : null,
    waiting() && !update ? h('button.bar', { onclick: () => N.close() }, h('div.grow', null, h('div.b', null, `Version ${info.shell}.${info.web} is ready`), h('div.sm.sub', null, 'Close the app and open it again')), h('span.link', null, 'Close')) : null,
    miss.length ? h('button.bar.w', { onclick: permSheet }, h('div.grow', null, h('div.b', null, 'The alarm needs a permission'), h('div.sm.sub', null, miss.map(x => x[1]).join(', '))), h('span.link', null, 'Fix')) : null,
    eveningOpen() ? h('button.bar', { onclick: checkSheet }, h('div.grow', null, h('div.b', null, 'Evening check'), h('div.sm.sub', null, 'Close today and get tomorrow ready')), h('span.link', null, 'Start')) : null,
    noticeBar(), nowBox(),
    dayBanner(d), allDay(d), line || (C.dayLabel(C.dayInfo(S, d)) ? null : S.classes.length ? h('div.card.empty', null, 'No classes today.') : card(row('Add your timetable', 'The alarm and attendance follow it', { onclick: () => importTimetable(), r: ic('right') }))),
    h('h2', null, 'Tasks', h('button.link', { onclick: () => quick() }, 'Add')), tk.length ? card(tk.map(t => taskRow(t, d))) : h('div.card.empty', null, 'Nothing due today.'),
    un.length ? [h('h2', null, 'Mark attendance', un.length > 3 ? h('button.link', { onclick: markSheet }, `All ${un.length}`) : null), card(un.slice(0, 3).map(markRow))] : null,
    h('h2', null, 'Tomorrow', h('button.link', { onclick: () => { calDay = tm; calMonth = tm.slice(0, 7); go('cal'); } }, 'Open')), card(row(nextC.length ? C.plural(nextC.length, 'class') : C.dayLabel(C.dayInfo(S, tm)) || 'No classes', nextC.length ? `${C.fmt(nextC[0].s)} to ${C.fmt(nextC[nextC.length - 1].e)}` : null, { r: C.plural(C.openTasks(S).filter(t => t.date === tm).length, 'task') })),
    cd.length || sp.length ? [h('h2', null, 'Coming up'), card(sp.map(x => row(x.name, x.from === x.to ? C.relDay(x.from, d) : `${C.fmtDate(x.from)} to ${C.fmtDate(x.to)}`, { r: C.plural(C.diffDays(d, x.from), 'day') })), cd.map(x => row(x.name, C.fmtDate(x.date), { r: x.days ? C.plural(x.days, 'day') : 'Today' })))] : null,
    stale.length ? [h('h2', null, 'Projects waiting on you'), card(stale.map(p => row(p.name, `No update in ${C.diffDays(p.touched, d)} days`, { onclick: () => projectSheet(p), r: ic('right') })))] : null];
}
/* the one thing to do now */
function nowBox() {
  const x = C.nowCard(S, now(), visible()), f = S.focus && S.focus.end > Date.now() ? S.focus : null;
  if (f) return h('button.now1', { onclick: () => focusSheet() }, h('div.sm.b.acc', null, 'In focus'), h('div.tt', null, f.title || 'Focus time'), h('div.sub.sm', null, `${Math.ceil((f.end - Date.now()) / 6e4)} minutes left`));
  if (!x) return null; const T = today(), done = () => x.project ? projectSheet(S.projects.find(p => p.id === x.id)) : undoable('Done', s => C.toggleTask(s, x.id, T));
  return h('div.now1', null, h('div.sm.b.acc', null, 'Do this now'), h('div.tt', null, x.title), h('div.sub.sm', null, [x.of, x.why, `${C.dur(x.free.min)} free${x.free.next ? ` before ${x.free.next}` : ''}`, x.fits ? '' : `start with ${x.work} min`].filter(Boolean).join('. ')),
    h('div.chips.mt', null, h('button.chip.on', { onclick: () => { N.haptic(); mutate(s => { s.focus = { end: Date.now() + x.work * 6e4, title: x.title }; }); toast(`${x.work} minutes. I’ll tell you when time is up.`); } }, ic('play'), `Start ${x.work} min`), h('button.chip', { onclick: () => undoable('Back in two hours', s => { s.later[x.id] = Date.now() + 72e5; }) }, 'Later'), h('button.chip', { onclick: done }, x.project ? 'Update' : 'Done')));
}
/* messages from the class group */
const noticeBar = () => { const n = C.waitingNotices(S).length; return n ? h('button.bar', { onclick: noticeSheet }, h('div.grow', null, h('div.b', null, `${C.plural(n, 'message')} to check`), h('div.sm.sub', null, 'From your class group')), h('span.link', null, 'Open')) : null; };
const noticeSheet = () => sheet('From your class group', () => {
  const w = C.waitingNotices(S), a = S.notices.filter(n => n.st === 'added').reverse().slice(0, 10);
  return [w.length ? w.map(n => h('div.card.msg', null, h('div.b', null, n.title), h('div.sub.sm', null, `${C.noticeWhen(n)}. ${n.from}`), h('div.quote', null, n.text), h('div.chips.mt', null, h('button.chip.on', { onclick: () => undoable(n.kind === 'off' ? 'Marked as not held' : 'Added', s => C.acceptNotice(s, n.id)) }, n.kind === 'off' ? 'Mark not held' : 'Add'), h('button.chip', { onclick: () => undoable('Ignored', s => C.refuseNotice(s, n.id)) }, 'Ignore')))) : h('div.sub', null, 'Nothing to check.'),
    a.length ? [h('h2', null, 'Added'), card(a.map(n => row(n.title, `${C.noticeWhen(n)}. ${n.from}`, { r: h('button.chip', { onclick: () => undoable('Removed', s => C.refuseNotice(s, n.id)) }, 'Remove') })))] : null];
}, { live: true });
function chatSheet() {
  sheet('Class group messages', ({ draw }) => {
    if (!N.chat) return h('div.sub', null, 'Update the app first.');
    const c = JSON.parse(N.chat()), w = S.settings.wa, set = f => { mutate(s => { f(s.settings.wa); }); N.setChat(S.settings.wa.on, JSON.stringify(S.settings.wa.groups)); draw(); }, flip = (k, v) => set(x => { x[k] = x[k].includes(v) ? x[k].filter(y => y !== v) : [...x[k], v]; });
    const groups = [...new Set([...w.groups, ...c.groups])], people = [...new Set([...w.people, ...w.groups.flatMap(g => c.people[g] || [])])];
    return [h('div.sub', { css: { 'margin-bottom': '16px' } }, 'Reads WhatsApp notifications from the groups you choose and turns dates into tasks. Messages stay on this phone. Other chats are ignored.'),
      card(row('Read class groups', null, { b: false, r: sw(w.on, 'Read class groups', () => set(x => { x.on = !x.on; })) }), w.on ? row('Notification access', c.allowed ? 'Allowed' : 'Android asks you to allow this by hand', { b: false, r: c.allowed ? h('span.acc', null, ic('check')) : h('button.chip', { onclick: () => N.ask('chat') }, 'Allow') }) : null),
      w.on && !c.allowed ? h('div.ans', null, h('div.b', null, 'If Android shows “Restricted setting”'), h('div.sm.sub', null, 'Open the app’s info page, tap the three dots at the top, choose “Allow restricted settings”, and try again.'), h('button.link', { onclick: () => N.ask('app') }, 'Open app info')) : null,
      w.on ? [h('h2', null, 'Groups'), groups.length ? card(groups.map(g => row(g, null, { b: false, r: sw(w.groups.includes(g), g, () => flip('groups', g)) }))) : h('div.card.empty', null, 'A group shows up here after its next message.')] : null,
      w.on && w.groups.length ? [h('h2', null, 'Who can add tasks directly'), h('div.sub.sm', { css: { 'margin-bottom': '10px' } }, 'Pick your class representative. Messages from others wait for your OK, and so does every cancelled class.'), people.length ? card(people.map(p => row(p, null, { b: false, r: sw(w.people.includes(p), p, () => flip('people', p)) }))) : h('div.card.empty', null, 'Names show up after their next message.'), h('div.mt'), card(row('Add without asking', 'Only for the people above', { b: false, r: sw(w.auto, 'Add without asking', () => set(x => { x.auto = !x.auto; })) }))] : null];
  }, { live: true });
}
/* two minutes in the evening */
const eveningOpen = () => S.checked !== today() && S.settings.evening && C.hm(now()) >= S.settings.evening;
function checkSheet() {
  sheet('Evening check', ({ close }) => {
    const T = today(), tm = C.addDays(T, 1), un = C.unmarked(S, now(), 7), open = C.ranked(S, T).filter(t => t.date && t.date <= T), a = C.smartAlarm(S, tm), cls = C.classesOn(S, tm), bag = C.carry(S, tm), due = C.ranked(S, tm).filter(t => t.date === tm), w = C.waitingNotices(S).length, lab = C.dayLabel(C.dayInfo(S, tm)), move = (t, d) => undoable(`Moved to ${C.relDay(d, T).toLowerCase()}`, s => { s.tasks.find(x => x.id === t.id).date = d; });
    return [un.length ? [h('h2', null, 'Attendance', h('button.link', { onclick: () => undoable('Marked as attended', s => { for (const x of C.unmarked(s, now(), 7)) s.att[C.attKey(x.date, x.c)] = 'P'; }) }, `Attended all ${un.length}`)), card(un.map(markRow))] : null,
      w ? noticeBar() : null,
      open.length ? [h('h2', null, 'Not finished'), card(open.map(t => h('div.row', { css: { 'flex-wrap': 'wrap' } }, h('button.grow', { css: { 'min-width': '130px' }, onclick: () => taskSheet(t) }, h('div.b', null, t.title), h('div.sub.sm', null, C.priority(t, T).why)), h('div.chips', null, h('button.chip', { onclick: () => undoable('Done', s => C.toggleTask(s, t.id, T)) }, 'Done'), h('button.chip', { onclick: () => move(t, tm) }, 'Tomorrow')))))] : null,
      h('h2', null, 'Tomorrow'), card(row(cls.length ? `${C.plural(cls.length, 'class')}, ${C.fmt(cls[0].s)} to ${C.fmt(cls[cls.length - 1].e)}` : lab || 'No classes', due.length ? `Due: ${due.slice(0, 3).map(t => t.title).join(', ')}` : 'Nothing due'), row(a.t ? `Alarm at ${C.fmt(a.t)}` : 'No alarm', a.why, { onclick: () => alarmDay(tm), r: h('span.link', null, 'Change') }), bag.length ? row('Take with you', bag.join(', ')) : null),
      C.dow(T) === 0 && S.projects.some(p => !p.done) ? [h('h2', null, 'Three projects for this week'), card(S.projects.filter(p => !p.done).map(activeRow))] : null,
      h('div.btns', null, h('button.btn', { onclick: () => { close(); mutate(s => { s.checked = T; }); toast('All set. Good night.'); } }, 'All set'))];
  }, { live: true });
}
const activeRow = p => row(p.name, p.next ? `Next: ${p.next}` : 'No next step', { b: false, r: sw(p.active, `${p.name} active this week`, () => { if (!p.active && S.projects.filter(x => !x.done && x.active).length >= 3) return toast('Three is the limit. Park one first.'); mutate(s => { const o = s.projects.find(x => x.id === p.id); o.active = !o.active; if (o.active) o.touched = today(); }); }) });
const MK = [['P', 'Attended'], ['A', 'Missed', 'no'], ['C', 'Not held']];
const markRow = ({ date, c }) => h('div.row', { css: { 'flex-wrap': 'wrap' } }, h('div.grow', { css: { 'min-width': '130px' } }, h('div.t.b', null, C.subjName(S, c.code)), h('div.sub.sm', null, `${C.relDay(date, today())}, ${C.fmt(c.s)}`)), chips(MK, S.att[C.attKey(date, c)], v => undoable('Marked', s => { s.att[C.attKey(date, c)] = v; })));
const markSheet = () => sheet('Mark attendance', () => { const u = C.unmarked(S, now(), 14); return u.length ? [card(u.map(markRow)), h('div.btns', null, h('button.btn.alt', { onclick: () => undoable('Marked as attended', s => { for (const x of C.unmarked(s, now(), 14)) s.att[C.attKey(x.date, x.c)] = 'P'; }) }, 'Attended all of these'))] : h('div.sub', null, 'Everything is marked.'); }, { live: true });
const classDay = (d, c) => sheet(C.subjName(S, c.code), () => [card(row('Time', null, { b: false, r: `${C.fmt(c.s)} to ${C.fmt(c.e)}` }), row('Type', null, { b: false, r: C.TYPE[c.type] }), c.room ? row('Room', null, { b: false, r: c.room }) : null, c.teacher ? row('Teacher', null, { b: false, r: c.teacher }) : null), h('h2', null, `Attended on ${C.fmtDate(d)}?`), chips([...MK, ['', 'Not marked']], S.att[C.attKey(d, c)] || '', v => mutate(s => { if (v) s.att[C.attKey(d, c)] = v; else delete s.att[C.attKey(d, c)]; }))], { live: true });

/* ---------- Calendar ---------- */
function pCal() {
  const [y, m] = calMonth.split('-').map(Number), first = `${calMonth}-01`, lead = (C.dow(first) + 6) % 7, n = new Date(y, m, 0).getDate(), T = today(), cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => h('div.h', null, x));
  const shift = k => { const d = new Date(y, m - 1 + k, 1); calMonth = C.iso(d).slice(0, 7); render(); };
  for (let i = 0; i < lead; i++) cells.push(h('div'));
  for (let i = 1; i <= n; i++) { const d = `${calMonth}-${C.pad(i)}`, k = C.dayInfo(S, d).kind, dot = C.eventsOn(visible(), d).length || C.openTasks(S).some(t => t.date === d); cells.push(h('button', { cls: `${d === calDay ? 'on' : d === T ? 'td' : ''} ${k === 'holiday' || k === 'nt' || k === 'break' ? 'free' : k === 'exam' ? 'ex' : k === 'weekend' ? 'we' : ''}`, 'aria-label': [C.fmtLong(d), C.dayLabel(C.dayInfo(S, d)), dot ? 'has entries' : ''].filter(Boolean).join(', '), onclick: () => { calDay = d; render(); } }, String(i), dot ? h('u') : null)); }
  const tk = C.openTasks(S).filter(t => t.date === calDay), a = C.alarmsOn(S, calDay);
  return [h('div.top', null, h('h1', null, C.MON[m - 1], m === +T.slice(5, 7) ? '' : ` ${y}`), h('div', { css: { display: 'flex', gap: '8px' } }, h('button.ic', { 'aria-label': 'Previous month', onclick: () => shift(-1) }, ic('left')), h('button.ic', { 'aria-label': 'Next month', onclick: () => shift(1) }, ic('right')))),
    h('div.mon', null, cells), h('h2', null, C.relDay(calDay, T) === C.fmtDate(calDay) ? C.fmtLong(calDay) : `${C.relDay(calDay, T)}, ${C.fmtDate(calDay).slice(4)}`, h('button.link', { onclick: () => eventSheet({ date: calDay }) }, 'Add event')),
    dayBanner(calDay), allDay(calDay), timeline(calDay) || (!tk.length ? h('div.sub', null, 'Nothing on this day.') : null), tk.length ? h('div.mt', null, card(tk.map(t => taskRow(t, T)))) : null,
    calDay >= T ? h('button.link.mt', { onclick: () => alarmDay(calDay) }, ic('bell'), a.length ? `Alarm at ${a.map(x => C.fmt(x.t)).join(', ')}` : 'No alarm') : null,
    !info.cal ? h('button.bar.w.mt', { onclick: () => N.ask('cal') }, h('div.grow', null, h('div.b', null, 'Google Calendar is not connected'), h('div.sm.sub', null, 'Allow calendar access to see and add events')), h('span.link', null, 'Allow')) : null];
}
function eventSheet(e) {
  const d = e.date || (e.start ? C.iso(new Date(e.start)) : calDay), old = !!e.id, v = { title: e.title || '', loc: e.loc || '', date: d, s: e.start ? C.hm(new Date(e.start)) : e.s && old ? e.s : e.time || '10:00', e: e.stop ? C.hm(new Date(e.stop)) : e.end || '', all: !!e.allDay };
  let cals = info.cal ? JSON.parse(N.calList()).filter(c => c.write) : []; const locked = old && (e.rep || !cals.some(c => c.id === e.cal));
  if (locked) return sheet(e.title, () => [e.loc ? h('div.sub', null, e.loc) : null, h('div.sub.mt', null, e.allDay ? 'All day' : `${C.fmt(e.s)} to ${C.fmt(e.e)}`), h('div.btns', null, h('button.btn', { onclick: () => N.calOpen(e.id) }, 'Open in Google Calendar'))]);
  return sheet(old ? 'Event' : 'New event', ({ close, draw }) => {
    if (!info.cal) return h('button.btn', { onclick: () => N.ask('cal') }, 'Allow calendar access');
    if (!cals.length) cals = JSON.parse(N.calList()).filter(c => c.write); 
    const bind = (k, el) => { el.addEventListener('input', () => { v[k] = el.value; }); return el; };
    const write = () => {
      if (!v.title.trim()) return toast('Give the event a name');
      const utc = x => Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8)), b = v.all ? utc(v.date) : C.ts(v.date, v.s); let z = v.all ? b + 864e5 : v.e ? C.ts(v.date, v.e) : b + 36e5; if (z <= b) z = b + 36e5;
      const o = { title: v.title.trim(), loc: v.loc.trim(), b, e: z, allDay: v.all }, ok = old ? N.calUpdate(e.id, JSON.stringify(o)) : N.calInsert(JSON.stringify({ ...o, cal: +(S.settings.calId || cals[0]?.id || 0) })) > 0;
      if (!ok) return toast('Google Calendar did not accept this'); close(); loadCal(); plan(); render(); toast(old ? 'Event changed' : 'Added to Google Calendar');
    };
    return [field('Name', bind('title', inp('text', v.title))), field('Date', bind('date', inp('date', v.date))), h('div.row.f', { css: { padding: '0 4px' } }, 'All day', sw(v.all, 'All day', () => { v.all = !v.all; draw(); })), v.all ? null : h('div.two', null, field('From', bind('s', inp('time', v.s))), field('To', bind('e', inp('time', v.e || C.fromMins(Math.min(1439, C.mins(v.s) + 60)))))), field('Place', bind('loc', inp('text', v.loc))),
      !old && cals.length > 1 ? field('Calendar', sel(cals.map(c => [c.id, c.name]), S.settings.calId || cals[0].id, x => mutate(s => { s.settings.calId = +x; }, true))) : null,
      h('div.btns', null, old ? h('button.btn.bad', { onclick: () => confirm('Delete this event from Google Calendar?', 'Delete', () => { if (N.calDelete(e.id)) { close(); loadCal(); plan(); render(); toast('Event deleted'); } }) }, 'Delete') : null, h('button.btn', { onclick: write }, 'Save'))];
  }, { live: !info.cal, dirty: !old && !!e.title });
}
const confirm = (q, yes, f) => sheet(q, ({ close }) => h('div.btns', null, h('button.btn.alt', { onclick: close }, 'Cancel'), h('button.btn', { onclick: () => { close(); f(); } }, yes)));

/* ---------- Lists ---------- */
function pLists() {
  const T = today(), head = h('div.top', null, h('h1', null, 'Lists')), seg = h('div.seg', null, [['tasks', 'Tasks'], ['projects', 'Projects'], ['notes', 'Notes']].map(([k, t]) => h('button', { cls: lists === k ? 'on' : '', 'aria-pressed': String(lists === k), onclick: () => { lists = k; render(); } }, t)));
  if (lists === 'notes') return [head, seg, h('button.btn.alt', { onclick: () => noteSheet({}) }, ic('plus'), 'New note'), h('div.mt'), S.notes.length ? card([...S.notes].sort((a, b) => b.at - a.at).map(n => row(n.text.split('\n')[0].slice(0, 90), C.relDay(C.iso(new Date(n.at)), T), { onclick: () => noteSheet(n) }))) : h('div.sub.ctr.mt', null, 'No notes yet.')];
  if (lists === 'projects') { const on = S.projects.filter(p => !p.done), off = S.projects.filter(p => p.done); return [head, seg, h('button.btn.alt', { onclick: () => projectSheet({}) }, ic('plus'), 'New project'), h('div.mt'), on.length ? [['Active this week', on.filter(p => p.active)], ['Parked', on.filter(p => !p.active)]].map(([n, l]) => l.length ? [h('h2', null, n, n === 'Parked' || on.length > 3 ? h('button.link', { onclick: () => sheet('Active this week', () => [h('div.sub', { css: { 'margin-bottom': '14px' } }, 'Only these show up in your brief and in “Do this now”.'), card(S.projects.filter(p => !p.done).map(activeRow))], { live: true }) }, 'Choose') : null), card(l.sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : 1).map(p => row(p.name, p.next ? `Next: ${p.next}` : p.status || 'No next step', { onclick: () => projectSheet(p), r: p.due ? h('div.sm', { cls: p.due < T ? 'warn' : 'sub' }, C.relDay(p.due, T)) : ic('right') })))] : null) : h('div.sub.ctr.mt', null, 'Add a project with its next step. It shows up in your morning brief.'), off.length ? [h('h2', null, 'Finished'), card(off.map(p => row(p.name, null, { onclick: () => projectSheet(p) })))] : null]; }
  const o = C.ranked(S, T), g = [['Overdue', t => t.date && t.date < T], ['Today', t => t.date === T], ['Tomorrow', t => t.date === C.addDays(T, 1)], ['Next 7 days', t => t.date > C.addDays(T, 1) && t.date <= C.addDays(T, 7)], ['Later', t => t.date > C.addDays(T, 7)], ['No date', t => !t.date]], done = S.tasks.filter(t => t.done).sort((a, b) => a.done < b.done ? 1 : -1);
  return [head, seg, o.length ? g.map(([n, f]) => { const l = o.filter(f); return l.length ? [h('h2', null, n), card(l.map(t => taskRow(t, T)))] : null; }) : h('div.card.empty', null, 'Nothing to do.'), done.length ? [h('button.link.mt', { onclick: () => { showDone = !showDone; render(); } }, showDone ? 'Hide finished' : `Show ${done.length} finished`), showDone ? card(done.slice(0, 40).map(t => taskRow(t, T))) : null] : null];
}
function taskSheet(t) {
  const v = { title: '', date: null, time: null, exam: false, repeat: '', ...t }, old = !!t.id;
  sheet(old ? 'Task' : 'New task', ({ close }) => {
    const ti = inp('text', v.title), da = inp('date', v.date), tm = inp('time', v.time), re = sel([['', 'Does not repeat'], ['daily', 'Every day'], ['weekly', 'Every week']], v.repeat || ''), pr = sel([['', 'Automatic'], ['high', 'High'], ['low', 'Low']], v.pri || ''), le = sel([['', old ? `About ${C.dur(C.taskMins({ ...v, mins: 0 }))}` : 'Automatic'], ...[10, 15, 30, 60, 90, 120, 180].map(x => [x, C.dur(x)])], v.mins || ''), ex = { on: !!v.exam }, x = sw(ex.on, 'This is an exam', () => { ex.on = !ex.on; x.classList.toggle('on', ex.on); x.setAttribute('aria-checked', String(ex.on)); x.dispatchEvent(new Event('change', { bubbles: true })); });
    const save = () => { if (!ti.value.trim()) return toast('Write what to do'); const n = { ...v, title: ti.value.trim(), date: da.value || (tm.value ? today() : null), time: tm.value || null, repeat: re.value || undefined, exam: ex.on, mine: v.src ? true : undefined, pri: pr.value || undefined, mins: +le.value || undefined }; close(); mutate(s => { const i = s.tasks.findIndex(y => y.id === t.id); if (i >= 0) s.tasks[i] = n; else s.tasks.push({ ...n, id: C.uid(), done: null }); }); };
    return [field('What', ti), h('div.two', null, field('Date', da), field('Time', tm)), old && !t.done ? h('div.sub.sm', { css: { margin: '-6px 0 14px' } }, `Priority now: ${['low', 'medium', 'high'][C.priority(t, today()).level]}. ${C.priority(t, today()).why}`) : null, h('div.two', null, field('Priority', pr), field('Takes', le)), field('Repeat', re), v.src ? [h('div.sub.sm', null, `From ${v.src.from} in ${v.src.g}`), h('div.quote', { css: { 'margin-bottom': '14px' } }, v.src.text)] : null, h('div.row.f', { css: { padding: '0 4px' } }, h('div.grow', null, h('div', null, 'Exam'), h('div.sub.sm', null, 'Counts down, and the alarm follows its time')), x), old && !t.done ? h('button.link', { onclick: () => { close(); focusSheet(t.title); } }, ic('play'), 'Start a focus timer') : null, h('div.btns', null, old ? h('button.btn.bad', { onclick: () => { close(); undoable('Task deleted', s => { s.tasks = s.tasks.filter(y => y.id !== t.id); }); } }, 'Delete') : null, h('button.btn', { onclick: save }, 'Save'))];
  });
}
function noteSheet(n) { sheet(n.id ? 'Note' : 'New note', ({ close }) => { const a = h('textarea.in', { rows: 8, value: n.text || '', 'aria-label': 'Note' }); return [a, h('div.btns', null, n.id ? h('button.btn.bad', { onclick: () => { close(); undoable('Note deleted', s => { s.notes = s.notes.filter(y => y.id !== n.id); }); } }, 'Delete') : null, h('button.btn', { onclick: () => { const x = a.value.trim(); close(); if (x) mutate(s => { const o = s.notes.find(y => y.id === n.id); if (o) Object.assign(o, { text: x, at: Date.now() }); else s.notes.push({ id: C.uid(), text: x, at: Date.now() }); }); } }, 'Save'))]; }); }
function projectSheet(p) {
  sheet(p.id ? 'Project' : 'New project', ({ close }) => {
    const na = inp('text', p.name), ne = inp('text', p.next, { placeholder: 'The very next thing to do' }), st = h('textarea.in', { rows: 3, value: p.status || '' }), du = inp('date', p.due);
    const save = done => { if (!na.value.trim()) return toast('Give the project a name'); const n = { name: na.value.trim(), next: ne.value.trim(), status: st.value.trim(), due: du.value || null, touched: today(), done: !!done }; close(); mutate(s => { const o = s.projects.find(y => y.id === p.id); if (o) Object.assign(o, n); else s.projects.push({ id: C.uid(), ...n, active: s.projects.filter(x => !x.done && x.active).length < 3 }); }); };
    return [field('Name', na), field('Next step', ne), field('Where it stands', st), field('Deadline', du), p.touched ? h('div.sub.sm', null, `Last updated ${C.relDay(p.touched, today()).toLowerCase()}`) : null, h('div.btns', null, p.id ? h('button.btn.alt', { onclick: () => save(!p.done) }, p.done ? 'Reopen' : 'Finished') : null, h('button.btn', { onclick: () => save(p.done) }, 'Save')), p.id ? h('button.btn.bad', { onclick: () => { close(); undoable('Project deleted', s => { s.projects = s.projects.filter(y => y.id !== p.id); }); } }, 'Delete project') : null];
  });
}
function focusSheet(title = '') {
  let m = S.settings.focusMins;
  sheet('Focus', ({ close, draw }) => { const f = S.focus && S.focus.end > Date.now() ? S.focus : null; return f ? [h('div.big.ctr', null, `${Math.ceil((f.end - Date.now()) / 6e4)}`, h('small', null, 'min left')), h('div.sub.ctr.mt', null, f.title || 'A notification tells you when time is up.'), h('div.btns', null, h('button.btn.alt', { onclick: () => { mutate(s => { s.focus = null; }); close(); } }, 'Stop'))] : [title ? h('div.b', { css: { 'margin-bottom': '14px' } }, title) : null, chips([[15, '15 min'], [25, '25 min'], [45, '45 min'], [60, '1 hour']], m, v => { m = v; draw(); }), h('div.btns', null, h('button.btn', { onclick: () => { mutate(s => { s.focus = { end: Date.now() + m * 6e4, title }; s.settings.focusMins = m; }); draw(); } }, 'Start'))]; }, { live: true });
}

/* ---------- Attendance ---------- */
function pAtt() {
  const A = C.attendance(S, today()), min = S.settings.min, un = C.unmarked(S, now(), 14);
  const low = A.pct !== null && A.pct < min;
  return [h('div.top', null, h('h1', null, 'Attendance')),
    h('div.card', { css: { padding: '20px 16px' } }, h('div.pct', { cls: low ? 'warn' : '' }, A.pct === null ? '0 marked' : `${A.pct.toFixed(A.pct === 100 ? 0 : 1)}%`), h('div.sub.mt', null, A.pct === null ? 'Classes appear here as you mark them.' : `${A.p} of ${C.plural(A.t, 'class')} attended. You need ${min}%.`)),
    un.length ? [h('h2', null, 'To mark', un.length > 3 ? h('button.link', { onclick: markSheet }, `All ${un.length}`) : null), card(un.slice(0, 3).map(markRow))] : null,
    A.list.length ? [h('h2', null, 'Subjects', h('button.link', { onclick: timetable }, 'Timetable')), card(A.list.map(r => { const w = r.pct !== null && r.pct + 1e-9 < min; return h('button.row', { onclick: () => subjSheet(r.code) }, h('div.grow', null, h('div', { css: { display: 'flex', 'justify-content': 'space-between', gap: '12px' } }, h('span.t.b', null, r.name), h('span.b', { cls: w ? 'warn' : '' }, r.pct === null ? '' : `${Math.round(r.pct)}%`)), h('div.meter', { cls: w ? 'w' : '' }, h('b', { css: { width: (r.pct || 0) + '%' } }), h('i', { css: { left: min + '%' } })), h('div.sm', { cls: w ? 'warn' : 'sub', css: { 'margin-top': '8px' } }, `${C.attText(r)}${r.t ? `. ${r.p} of ${r.t} attended` : ''}`))); }))] : h('div.card.empty.mt', null, 'Import your timetable in Settings to start.')];
}
function subjSheet(code) {
  sheet(code, ({ close }) => {
    const r = C.attendance(S, today()).list.find(x => x.code === code), o = S.subjects[code] || {}, na = inp('text', o.name, { placeholder: 'For example Power Systems' }), p = inp('number', o.p || 0, { min: 0, inputmode: 'numeric' }), t = inp('number', o.t || 0, { min: 0, inputmode: 'numeric' }), ca = inp('text', o.carry, { placeholder: 'Calculator, notebook' }), cp = inp('text', o.carryP, { placeholder: 'Lab file, apron' }), lab = S.classes.some(c => c.code === code && c.type === 'P'), log = Object.entries(S.att).filter(([k]) => k.split('|')[2] === code).sort((a, b) => a[0] < b[0] ? 1 : -1).slice(0, 30);
    const opts = [...new Set(S.classes.filter(c => c.code === code).flatMap(c => c.options || []))];
    return [r ? card(row('Now', null, { b: false, r: r.pct === null ? 'Nothing marked' : `${r.pct.toFixed(1)}%, ${r.p} of ${r.t}` }), row(C.attText(r), r.left ? `${C.plural(r.left, 'class')} left this semester${r.semMiss > 0 ? `. You can miss ${r.semMiss} of them in all` : ''}` : null)) : null, h('div.mt'), field('Subject name', na),
      opts.length ? field('Your elective', sel([['', 'Not decided yet'], ...opts.map(x => [x, x])], '', v => { if (!v) return; close(); mutate(s => { for (const c of s.classes) if (c.code === code && c.options) { c.code = v; } for (const k of Object.keys(s.att)) if (k.endsWith('|' + code)) { s.att[k.slice(0, -code.length) + v] = s.att[k]; delete s.att[k]; } if (s.subjects[code]) { s.subjects[v] = s.subjects[code]; delete s.subjects[code]; } }); toast(`Elective set to ${v}`); })) : null,
      field('Take to every class', ca), lab ? field('Take to the lab as well', cp) : null,
      h('div.sub.sm', { css: { margin: '4px 0 8px' } }, 'Classes from before you used this app'), h('div.two', null, field('Attended', p), field('Held', t)), log.length ? [h('h2', null, 'Recent'), card(log.map(([k, v]) => row(C.fmtDate(k.slice(0, 10)), C.fmt(k.slice(11, 16)), { b: false, r: h('span', { cls: v === 'A' ? 'warn' : '' }, { P: 'Attended', A: 'Missed', C: 'Not held' }[v]), onclick: () => undoable('Changed', s => { s.att[k] = { P: 'A', A: 'C', C: 'P' }[v]; }) })))] : null,
      h('div.btns', null, h('button.btn', { onclick: () => { const T = Math.max(0, +t.value || 0), a = Math.min(T, Math.max(0, +p.value || 0)); close(); mutate(s => { s.subjects[code] = { name: na.value.trim(), p: a, t: T, carry: ca.value.trim(), carryP: cp.value.trim() }; }); } }, 'Save'))];
  }, { live: false });
}
function timetable() {
  let day = C.dow(today()); if (day < 1 || day > 5) day = 1;
  sheet('Timetable', ({ draw }) => { const l = S.classes.filter(c => c.day === day).sort((a, b) => a.s < b.s ? -1 : 1); return [h('div.seg', null, [1, 2, 3, 4, 5, 6].map(d => h('button', { cls: d === day ? 'on' : '', onclick: () => { day = d; draw(); } }, C.DOW[d].slice(0, 3)))), l.length ? card(l.map(c => row(C.subjName(S, c.code), [`${C.fmt(c.s)} to ${C.fmt(c.e)}`, C.TYPE[c.type], c.room, c.teacher].filter(Boolean).join(', '), { onclick: () => classSheet(c) }))) : h('div.sub.ctr', null, 'No classes.'), h('div.btns', null, h('button.btn.alt', { onclick: () => classSheet({ day }) }, ic('plus'), 'Add a class'))]; }, { live: true });
}
function classSheet(c) {
  sheet(c.id ? 'Class' : 'New class', ({ close }) => {
    const co = inp('text', c.code), ty = sel([['L', 'Lecture'], ['T', 'Tutorial'], ['P', 'Lab']], c.type || 'L'), da = sel([1, 2, 3, 4, 5, 6].map(d => [d, C.DOW[d]]), c.day || 1), s1 = inp('time', c.s || '09:40'), e1 = inp('time', c.e || '10:30'), ro = inp('text', c.room), te = inp('text', c.teacher);
    return [field('Subject code', co), h('div.two', null, field('Day', da), field('Type', ty)), h('div.two', null, field('From', s1), field('To', e1)), h('div.two', null, field('Room', ro), field('Teacher', te)), h('div.btns', null, c.id ? h('button.btn.bad', { onclick: () => { close(); undoable('Class removed', s => { s.classes = s.classes.filter(x => x.id !== c.id); }); } }, 'Remove') : null, h('button.btn', { onclick: () => { if (!co.value.trim() || !s1.value || !(e1.value > s1.value)) return toast('Check the subject and times'); const n = { ...c, code: co.value.trim().replace(/\|/g, ' '), type: ty.value, day: +da.value, s: s1.value, e: e1.value, room: ro.value.trim(), teacher: te.value.trim() }; close(); mutate(s => { const i = s.classes.findIndex(x => x.id === c.id); if (i >= 0) s.classes[i] = n; else s.classes.push({ ...n, id: C.uid() }); }); } }, 'Save'))];
  });
}

/* ---------- Alarm ---------- */
const bigTime = t => { const [a, b] = C.fmt(t).split(' '); return h('div.big', null, a, h('small', null, b)); };
function pAlarm() {
  const T = today(), a = C.nextAlarm(S, now()), I = C.wakeInsight(S), days = Array.from({ length: 7 }, (_, i) => C.addDays(T, i)).filter(d => d !== T || (C.smartAlarm(S, d).t || '0') > C.hm(now())), L = S.settings.lead;
  return [h('div.top', null, h('h1', null, 'Alarm')), h('div.card', { css: { padding: '20px 16px' } }, a ? [bigTime(a.t), h('div.sub.mt', null, `${C.relDay(a.date, T)}${a.why ? `. ${a.why}` : a.label !== 'Alarm' ? `. ${a.label}` : ''}`)] : h('div.b', null, 'No alarm in the next two weeks')),
    I ? h('div.bar.mt', null, h('div.grow', null, I.text), h('button.link', { onclick: () => undoable(`Now ${C.dur(S.settings.lead + I.add)} before class`, s => { s.settings.lead += I.add; s.wakeLog = []; }) }, 'Yes')) : null,
    h('h2', null, 'This week'), card(days.map(d => { const x = C.smartAlarm(S, d); return row(C.relDay(d, T), x.why, { onclick: () => alarmDay(d), r: h('span.b', { cls: x.t ? '' : 'sub' }, x.t ? C.fmt(x.t) : 'Off') }); })),
    h('h2', null, 'Time to get ready', h('span.b.acc', null, C.dur(L))), card(h('div.row', null, h('div.grow.sub.sm', null, 'The alarm rings this long before your first class'), h('button.chip', { 'aria-label': '5 minutes less', onclick: () => mutate(s => { s.settings.lead = Math.max(10, L - 5); }) }, '−5'), h('button.chip', { 'aria-label': '5 minutes more', onclick: () => mutate(s => { s.settings.lead = Math.min(240, L + 5); }) }, '+5'))),
    h('h2', null, 'Other alarms', h('button.link', { onclick: () => alarmSheet({}) }, 'Add')), S.alarms.length ? card(S.alarms.map(x => h('div.row', null, h('button.grow', { onclick: () => alarmSheet(x) }, h('div.b', null, C.fmt(x.t)), h('div.sub.sm', null, [x.label, x.date ? C.relDay(x.date, T) : (x.days || []).length === 7 ? 'Every day' : (x.days || []).map(d => C.DOW[d].slice(0, 3)).join(' ')].filter(Boolean).join(', '))), sw(x.on, `Alarm at ${C.fmt(x.t)}`, () => mutate(s => { const y = s.alarms.find(z => z.id === x.id); y.on = !y.on; if (y.on && y.date && C.ts(y.date, y.t) <= Date.now()) y.date = y.t > C.hm(now()) ? T : C.addDays(T, 1); }))))) : h('div.card.empty', null, 'None.'),
    h('h2', null, 'Sound'), card(row('Alarm sound', null, { b: false, r: h('span.sub', null, info.tone || 'Default'), onclick: () => N.pickTone() }), row('Ring a test alarm in 10 seconds', null, { b: false, onclick: () => toast(N.testAlarm(10) === false ? 'A snoozed alarm is waiting. Try again after it.' : 'Lock your phone now and wait') }), row('Hear tomorrow’s brief', null, { b: false, r: ic('vol'), onclick: () => N.speak(C.brief(S, C.addDays(T, 1), visible()).speech) }))];
}
function alarmDay(d) { sheet(C.fmtLong(d), ({ close }) => { const x = C.smartAlarm(S, d), t = inp('time', x.t || '07:00'); return [h('div.sub', { css: { 'margin-bottom': '14px' } }, x.t ? `${C.fmt(x.t)}. ${x.why}` : x.why), field('Ring at', t), h('div.btns', null, h('button.btn.alt', { onclick: () => { close(); mutate(s => { s.over[d] = 'off'; }); toast('No alarm on this day'); } }, 'No alarm'), h('button.btn', { onclick: () => { if (!t.value) return; close(); mutate(s => { s.over[d] = t.value; }); toast(`Alarm at ${C.fmt(t.value)}`); } }, 'Set')), S.over[d] ? h('button.btn.bad', { onclick: () => { close(); mutate(s => { delete s.over[d]; }); } }, 'Back to automatic') : null]; }); }
function alarmSheet(a) {
  let days = [...(a.days || [])];
  sheet(a.id ? 'Alarm' : 'New alarm', ({ close }) => {
    const t = inp('time', a.t || '07:00'), l = inp('text', a.label, { placeholder: 'Optional' }), w = h('div.chips', null, [1, 2, 3, 4, 5, 6, 0].map(d => { const b = h('button.chip', { cls: days.includes(d) ? 'on' : '', 'aria-pressed': String(days.includes(d)), onclick: () => { days = days.includes(d) ? days.filter(x => x !== d) : [...days, d]; b.classList.toggle('on', days.includes(d)); } }, C.DOW[d].slice(0, 3)); return b; }));
    return [field('Time', t), field('Name', l), h('div.sub.sm', { css: { 'margin-bottom': '8px' } }, 'Repeat. Leave empty to ring once.'), w, h('div.btns', null, a.id ? h('button.btn.bad', { onclick: () => { close(); undoable('Alarm deleted', s => { s.alarms = s.alarms.filter(x => x.id !== a.id); }); } }, 'Delete') : null, h('button.btn', { onclick: () => { if (!t.value) return; close(); setAlarm({ ...a, t: t.value, label: l.value.trim(), days }); } }, 'Save'))];
  });
}
function setAlarm(a) { const n = { id: a.id || C.uid(), t: a.t, label: a.label || '', days: a.days || [], date: a.days?.length ? null : a.date || (a.t > C.hm(now()) ? today() : C.addDays(today(), 1)), on: true }; mutate(s => { const i = s.alarms.findIndex(x => x.id === n.id); if (i >= 0) s.alarms[i] = n; else s.alarms.push(n); }); return n; }

/* ---------- add or ask ---------- */
let heard = null, typing = null;
function quick(pre = '') {
  let kind = null, text = pre, over = {}, said = '', added = false, timer = 0, revert = () => {};
  const me = sheet('Add or ask', ({ close, box }) => {
    const i = h('input', { value: text, 'aria-label': 'Add or ask', enterkeyhint: 'done', autocomplete: 'off', placeholder: 'HV assignment Friday 5pm' }), out = h('div.mt');
    const cur = () => { const p = C.parseQuick(text || '', now()); if (kind) p.kind = kind; return { ...p, ...over }; };
    /** Saves what was understood: {m: the sentence to show, back: takes out just this item}. null after saying what is missing. */
    const apply = p => {
      const T = today(), id = C.uid(), without = k => () => mutate(s => { s[k] = s[k].filter(x => x.id !== id); });
      if (p.kind === 'note') { mutate(s => { s.notes.push({ id, text: p.title || text.trim(), at: Date.now() }); }); return { m: 'Note saved', back: without('notes') }; }
      if (p.kind === 'alarm') {
        if (!p.time) { toast('Add a time, such as 6:30'); return null; }
        const d = p.date || (p.time > C.hm(now()) ? T : C.addDays(T, 1)), wake = C.smartAlarm(S, d).t, m = `Alarm at ${C.fmt(p.time)}, ${C.relDay(d, T).toLowerCase()}`;
        if (C.ts(d, p.time) <= Date.now()) { toast('That time has passed'); return null; }
        // "wake me at 6 tomorrow" moves that day's morning alarm instead of adding a second one
        if (wake && C.mins(p.time) < 12 * 60 && C.ts(d, wake) > Date.now()) { const was = S.over[d]; mutate(s => { s.over[d] = p.time; }); return { m, back: () => mutate(s => { if (was) s.over[d] = was; else delete s.over[d]; }) }; }
        setAlarm({ id, t: p.time, date: d, label: p.title === 'Alarm' ? '' : p.title }); return { m, back: without('alarms') };
      }
      if (!p.title) { toast('Write what to do'); return null; }
      mutate(s => { s.tasks.push({ id, title: p.title, date: p.date, time: p.time, exam: !!p.exam, remind: !!p.remind, done: null }); });
      return { m: p.date ? `Added for ${C.relDay(p.date, T).toLowerCase()}` : 'Added', back: without('tasks') };
    };
    const save = () => {
      if (added) { me.close(); return; }
      const p = cur(); if (!text.trim()) return;
      if (said) { close(); return; }
      if (p.kind === 'event') { close2(); eventSheet({ title: p.title, date: p.date || today(), time: p.time || '10:00', end: p.end }); return; }
      const x = apply(p); if (x) done(x.m);
    };
    const unadd = () => { clearTimeout(timer); if (added) { added = false; revert(); } }; // typing on after a spoken item corrects it, it does not add a second one
    /** After speaking: add it at once and show what was added, with a way back. Unclear sentences stay in the box. */
    const auto = () => {
      const p = cur(), T = today(); let head = p.title, where;
      if (/^\W*(?:please )?(?:cancel|delete|remove)\b|\b(?:postpone\w*|prepone\w*|resched\w*)\b/i.test(text) || C.answer(text, S, now(), visible())) return;
      if (p.kind === 'event') {
        if (/\b(cancel\w*|submi\w+|notes?|prep\w*|by|postpone\w*|prepone\w*|resched\w*|shifted|moved)\b/i.test(text)) return; // perhaps not an event at all: leave it to the person
        const to = info.cal ? JSON.parse(N.calList()).filter(c => c.write) : []; if (!to.length || !p.title || !p.time) return;
        const b = C.ts(p.date, p.time), e = p.end ? C.ts(p.date, p.end) : b + 36e5, id = N.calInsert(JSON.stringify({ title: p.title, loc: '', b, e: e > b ? e : b + 36e5, allDay: false, cal: +(S.settings.calId || to[0].id) }));
        if (!(id > 0)) return; loadCal(); plan(); render(); where = 'Added to Google Calendar'; revert = () => { if (!N.calDelete(id)) toast('Could not remove it from Google Calendar'); loadCal(); plan(); render(); };
      } else {
        if (p.kind === 'task' && p.title.length < 3) return; const x = apply(p); if (!x) return; revert = x.back;
        where = p.kind === 'alarm' ? 'Alarm set' : p.kind === 'note' ? 'Added to notes' : p.exam ? 'Added to tasks, as an exam' : 'Added to tasks'; if (p.kind === 'note') head = p.title || text;
      }
      added = true; N.haptic(); document.activeElement?.blur(); timer = setTimeout(close, 6000);
      const d = p.date || (p.kind === 'alarm' ? (p.time > C.hm(now()) ? T : C.addDays(T, 1)) : null);
      out.replaceChildren(...[h('div.ans', null, h('div.sm.b.acc', null, where), h('div.tt', { css: { 'font-size': '22px', 'font-weight': '700' } }, head), p.kind === 'note' ? null : h('div.sub', null, [d ? C.relDay(d, T) : '', p.time ? C.fmt(p.time) + (p.end ? ` to ${C.fmt(p.end)}` : '') : ''].filter(Boolean).join(', ') || 'No date')),
        h('div.btns', null, h('button.btn.alt', { onclick: () => { unadd(); show(); } }, 'Undo'), h('button.btn', { onclick: close }, 'OK'))]);
    };
    const close2 = () => { const q = MODE === 'quick'; if (q) { const k = stack.indexOf(me); stack.splice(k, 1); box.parentNode.remove(); } else close(); };
    const done = m => { N.haptic(); toast(m); if (MODE === 'quick') { box.parentNode.classList.add('gone'); setTimeout(close, 500); } else close(); };
    const show = () => {
      said = kind ? '' : S.settings.lock && MODE === 'quick' ? '' : C.answer(text, S, now(), visible()) || ''; const p = cur(), T = today();
      if (said) { out.replaceChildren(h('div.ans', null, said), h('div.btns', null, h('button.btn.alt', { onclick: () => { kind = 'task'; show(); } }, 'Save as a task'), h('button.btn', { onclick: () => N.speak(said) }, ic('vol'), 'Read out'))); return; }
      out.replaceChildren(...[chips([['task', 'Task'], ['event', 'Event'], ['alarm', 'Alarm'], ['note', 'Note']], p.kind, k => { kind = k; show(); }),
        text.trim() ? h('div.ans', null, h('div.b', null, p.title || '…'), h('div.sub.sm', null, p.kind === 'note' ? 'Note' : [p.date ? C.relDay(p.date, T) : p.kind === 'alarm' && p.time ? (p.time > C.hm(now()) ? 'Today' : 'Tomorrow') : 'No date', p.time ? C.fmt(p.time) + (p.end ? ` to ${C.fmt(p.end)}` : '') : '', p.exam && p.kind === 'task' ? 'exam' : '', p.kind === 'event' ? 'Google Calendar' : ''].filter(Boolean).join(', '))) : h('div.sub.sm.mt', null, 'Tap the mic and say it: “I have a quiz on Monday at 10”. Or ask: “When am I free tomorrow?”'),
        text.trim() && p.kind !== 'note' ? h('div.chips.mt', null, [['Today', T], ['Tomorrow', C.addDays(T, 1)], [C.DOW[C.dow(C.addDays(T, 7))].slice(0, 3) + ' next week', C.addDays(T, 7)]].map(([n, d]) => h('button.chip', { cls: p.date === d ? 'on' : '', onclick: () => { over.date = d; show(); } }, n))) : null,
        h('div.btns', null, h('button.btn', { onclick: save, disabled: !text.trim() }, p.kind === 'event' ? 'Next' : 'Save'))].filter(Boolean));
    };
    i.addEventListener('input', () => { if (added) toast('Taken out again. Save to add it.'); unadd(); text = i.value; over = {}; show(); }); i.addEventListener('keydown', e => { if (e.key === 'Enter') save(); });
    heard = t => { clearTimeout(timer); kind = null; added = false; text = t; i.value = t; over = {}; show(); if (said) N.speak(said); else auto(); };
    const focus = () => { if (added) return; i.focus(); N.keyboard(); }; typing = focus; setTimeout(focus, 80); show();
    return [h('div.ask', null, i, h('button.ic', { 'aria-label': 'Speak', onclick: () => { clearTimeout(timer); N.listen(); } }, ic('mic'))), out];
  }, { onclose: () => { clearTimeout(timer); heard = typing = null; }, clean: () => !!said || added || !text.trim() });
}

/* ---------- settings, setup ---------- */
const NEED = [['notif', 'Notifications', 'For the alarm screen and reminders'], ['full', 'Show over the lock screen', 'So the alarm opens by itself'], ['battery', 'Run without battery limits', 'So Samsung never puts the alarm to sleep'], ['cal', 'Calendar', 'To show and add Google Calendar events'], ['install', 'Install its own updates', 'Only updates signed for this app are accepted']];
const needs = () => NEED.filter(([k]) => ['notif', 'full', 'battery'].includes(k) && !info[k]);
const permRows = () => card(NEED.map(([k, t, s]) => row(t, s, { r: info[k] ? h('span.acc.b', null, 'On') : h('button.chip', { onclick: () => N.ask(k) }, 'Allow') })));
const permSheet = () => sheet('Permissions', () => permRows(), { live: true });
function pickFile(f) { const i = h('input', { type: 'file', accept: '*/*' }); i.addEventListener('change', () => { const x = i.files[0]; if (!x) return; if (x.size > 8e6) return toast('This file is too large'); f(x).catch(e => toast(e.message || 'This file could not be read')); }); i.click(); }
function importTimetable(after) {
  pickFile(async file => {
    const I = await import('./import.js'), txt = await file.text(); if (/^(PK|%PDF)/.test(txt)) throw new Error('Save the timetable as a CSV file first.');
    const rows = I.parseCSV(txt), g = I.groupsIn(rows); if (!g.length) throw new Error('No groups found in this file.');
    const use = group => {
      const r = I.readTimetable(rows, group); let list = r.classes, fix = new Set(r.warnings.map(w => w.from));
      const me = sheet(`${group}: ${C.plural(list.length, 'class')}`, ({ close, draw }) => {
        const fin = list.map(c => { const w = r.warnings.find(x => x.from === c.code && fix.has(c.code)); return w ? { ...c, code: w.to } : c; });
        return [r.warnings.map(w => h('div.bar.w', null, h('div.grow', null, h('div.b', null, 'Likely a typo'), h('div.sm', null, `${w.text} ${fix.has(w.from) ? `Saved as ${w.to}.` : 'Kept as it is.'}`)), h('button.link', { onclick: () => { fix.has(w.from) ? fix.delete(w.from) : fix.add(w.from); draw(); } }, fix.has(w.from) ? 'Keep' : 'Fix'))),
          [1, 2, 3, 4, 5, 6].map(d => { const l = fin.filter(c => c.day === d); return l.length ? [h('h2', null, C.DOW[d]), card(l.map(c => row(c.code, [`${C.fmt(c.s)} to ${C.fmt(c.e)}`, C.TYPE[c.type], c.room].filter(Boolean).join(', '))))] : null; }),
          h('div.btns', null, h('button.btn', { onclick: () => { close(); mutate(s => { s.classes = fin.map(c => ({ ...c, id: C.uid() })); s.group = group; }); toast('Timetable saved'); after?.(); } }, 'Use this timetable'))];
      });
      return me;
    };
    const own = g.find(x => x.toUpperCase() === (S.group || '').toUpperCase());
    if (own) use(own); else sheet('Your group', ({ close }) => h('div.chips', null, g.map(x => h('button.chip', { onclick: () => { close(); try { use(x); } catch (e) { toast(e.message); } } }, x))));
  });
}
function importCalendar(after) {
  pickFile(async file => {
    const I = await import('./import.js'), cal = I.readCalendar(await I.pdfItems(await file.arrayBuffer())), tmp = { ...C.fresh(), cal }, sp = C.specialDays(tmp, cal.start, C.diffDays(cal.start, cal.end) + 1), teach = Object.values(cal.days).filter(d => d.k === 'teach').length;
    sheet('Check the dates', ({ close }) => [h('div.sub', null, `${C.fmtDate(cal.start)} to ${C.fmtDate(cal.end)} ${cal.end.slice(0, 4)}, ${teach} teaching days`), cal.warnings.length ? h('div.bar.w.mt', null, cal.warnings.slice(0, 3).join(' ')) : null, h('div.mt'), card(sp.map(x => row(x.name, x.from === x.to ? C.fmtDate(x.from) : `${C.fmtDate(x.from)} to ${C.fmtDate(x.to)}`, { r: h('span.sub.sm', null, { holiday: 'Holiday', nt: 'No classes', break: 'Break', exam: 'Exams', swap: 'Classes held' }[x.kind]) }))), h('div.btns', null, h('button.btn', { onclick: () => { close(); mutate(s => { s.cal = cal; }); toast('Calendar saved'); after?.(); } }, 'Use this calendar'))]);
  });
}
function restore() { pickFile(async f => { const o = JSON.parse(await f.text()); if (!o || o.app !== 'dayline' || !Array.isArray(o.state?.tasks) || !Array.isArray(o.state?.classes)) throw new Error('This is not a Dayline backup.'); confirm('Replace everything with this backup?', 'Replace', () => undoable('Backup restored', s => { const n = C.upgrade(o.state); for (const k of Object.keys(s)) delete s[k]; Object.assign(s, n); N.setLock(n.settings.lock); N.setChat?.(n.settings.wa.on, JSON.stringify(n.settings.wa.groups)); })); }); }
const LEADS = [45, 60, 75, 90, 105, 120].map(m => [m, C.dur(m)]);
function settings() {
  sheet('Settings', ({ draw }) => {
    const st = S.settings, set = (k, v) => { mutate(s => { s.settings[k] = v; }); if (k === 'lock') N.setLock(v); if (k === 'theme') theme(); draw(); }, T = (k, t, s) => row(t, s, { b: false, r: sw(st[k], t, () => set(k, !st[k])) }), time = (k, t, s) => { const i = inp('time', st[k], { css: { width: 'auto', 'min-width': '148px', 'padding-right': '10px' }, 'aria-label': t, onchange: () => set(k, i.value) }); return row(t, s, { b: false, r: i }); }, pick = (k, t, opts, num) => row(t, null, { b: false, r: sel(opts, st[k], v => set(k, num ? +v : v)) }), text = (v, t, f) => { const i = inp('text', v, { 'aria-label': t, onchange: () => f(i.value.trim()) }); return row(t, null, { b: false, r: i }); };
    const cals = info.cal ? JSON.parse(N.calList()) : [], stale = Math.max(0, C.diffDays(S.backup || today(), today()));
    return [h('h2', null, 'You and your semester'), card(text(st.name, 'Name', v => set('name', v)), row('Timetable', S.classes.length ? `${S.group}, ${C.plural(S.classes.length, 'class')} a week` : 'CSV file', { b: false, r: h('button.chip', { onclick: () => importTimetable(draw) }, S.classes.length ? 'Replace' : 'Import') }), row('Academic calendar', S.cal ? `Until ${C.fmtDate(S.cal.end)} ${S.cal.end.slice(0, 4)}` : 'PDF file', { b: false, r: h('button.chip', { onclick: () => importCalendar(draw) }, S.cal ? 'Replace' : 'Import') }), pick('min', 'Attendance needed', [60, 65, 70, 75, 80, 85, 90].map(x => [x, x + '%']), 1)),
      h('h2', null, 'Mornings'), card(pick('lead', 'Before first class', LEADS.some(x => x[0] === st.lead) ? LEADS : [...LEADS, [st.lead, C.dur(st.lead)]].sort((a, b) => a[0] - b[0]), 1), time('holidayWake', 'Holidays', 'Rings unless you skip it the night before'), time('examWake', 'Exam period'), time('weekend', 'Weekends', 'Leave empty for no alarm'), pick('snooze', 'Snooze', [5, 10, 15].map(x => [x, x + ' min']), 1), T('speak', 'Read the brief aloud', 'After you turn the alarm off')),
      h('h2', null, 'Reminders'), card(time('evening', 'Evening summary', 'Tomorrow’s classes, tasks and alarm'), T('bedtime', 'Bedtime reminder', 'Based on tomorrow’s alarm'), st.bedtime ? pick('sleepHrs', 'Sleep', [6, 6.5, 7, 7.5, 8, 8.5, 9].map(x => [x, x + ' hours']), 1) : null, pick('classAlert', 'Before the first class of a stretch', [[0, 'Off'], [5, '5 min'], [10, '10 min'], [15, '15 min']], 1), T('attAsk', 'Ask about attendance', 'After each class'), T('quiet', 'Vibrate during class', 'Stays on between back-to-back classes. Alarms still ring'), pick('taskBefore', 'Before a task is due', [[15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours']], 1), pick('nudge', 'Quiet projects', [[0, 'Off'], [5, '5 days'], [7, '1 week'], [14, '2 weeks']], 1)),
      h('h2', null, 'WhatsApp'), card(row('Class group messages', st.wa.on ? st.wa.groups.length ? st.wa.groups.join(', ') : 'Choose your group' : 'Turn dates in messages into tasks', { b: false, r: ic('right'), onclick: chatSheet })),
      cals.length ? [h('h2', null, 'Google Calendar'), card(pick('calId', 'Add events to', cals.filter(c => c.write).map(c => [c.id, c.name]), 1), cals.map(c => row(c.name, c.acc === c.name ? null : c.acc, { b: false, r: sw(!st.hidden.includes(c.id), c.name, () => set('hidden', st.hidden.includes(c.id) ? st.hidden.filter(x => x !== c.id) : [...st.hidden, c.id])) })))] : null,
      h('h2', null, 'Privacy and backup'), card(info.bio ? T('lock', 'Lock with fingerprint', 'Also hides the app in recent apps') : null, row('Save a backup', S.backup ? `Last saved ${stale ? C.plural(stale, 'day') + ' ago' : 'today'}. Not encrypted` : 'A file with all your data. Not encrypted', { b: false, r: h('button.chip', { onclick: () => N.exportFile(`dayline-${today()}.json`, JSON.stringify({ app: 'dayline', state: S })) }, 'Save') }), row('Restore a backup', null, { b: false, r: h('button.chip', { onclick: restore }, 'Open') })),
      h('h2', null, 'App'), card(pick('theme', 'Appearance', [['auto', 'Same as phone'], ['light', 'Light'], ['dark', 'Dark']]), row('Permissions', null, { b: false, r: ic('right'), onclick: permSheet }), row('Focus timer', null, { b: false, r: ic('right'), onclick: () => focusSheet() }), row('Check for updates', waiting() ? `Version ${info.shell}.${RUN}. ${info.shell}.${info.web} starts when you reopen the app` : `Version ${info.shell}.${RUN}`, { b: false, r: ic('right'), onclick: () => { hushed = false; toast('Checking'); N.checkUpdate(); } }))];
  }, { full: true });
}
function setup() {
  let step = 0, who = S.settings.name, grp = S.group; const last = 3;
  const me = sheet('Set up Dayline', ({ close, draw }) => {
    const next = () => { if (step < last) { step++; draw(); } else { mutate(s => { s.setup = true; }); close(); } }, head = (t, s) => [h('div.sub.sm', null, `Step ${step + 1} of ${last + 1}`), h('h1', { css: { margin: '4px 0 8px' } }, t), h('div.sub', { css: { 'margin-bottom': '20px' } }, s)];
    if (step === 0) { const a = inp('text', who, { autocomplete: 'off', oninput: () => { who = a.value; } }), b = inp('text', grp, { oninput: () => { grp = b.value; }, placeholder: 'For example 2A11', autocapitalize: 'characters' }); return [head('Hello', 'Everything you add stays on this phone. There is no account.'), field('Your name', a), field('Class group', b), h('div.btns', null, h('button.btn', { onclick: () => { mutate(s => { s.settings.name = a.value.trim(); s.group = b.value.trim().toUpperCase(); }); next(); } }, 'Continue'))]; }
    if (step === 1) return [head('Your semester', 'Alarms, holidays and attendance follow these two files.'), card(row('Timetable', S.classes.length ? `${C.plural(S.classes.length, 'class')} a week` : 'CSV file', { r: S.classes.length ? h('span.acc', null, ic('check')) : h('button.chip', { onclick: () => importTimetable(draw) }, 'Choose') }), row('Academic calendar', S.cal ? `Until ${C.fmtDate(S.cal.end)}` : 'PDF file', { r: S.cal ? h('span.acc', null, ic('check')) : h('button.chip', { onclick: () => importCalendar(draw) }, 'Choose') })), h('div.btns', null, h('button.btn', { onclick: next, cls: S.classes.length && S.cal ? '' : 'alt' }, S.classes.length && S.cal ? 'Continue' : 'Do this later'))];
    if (step === 2) { const c = C.classesOn(S, [0, 1, 2, 3, 4, 5, 6].map(i => C.addDays(today(), i)).find(d => C.classesOn(S, d).length) || today())[0]; return [head('Mornings', 'How long do you need before your first class?'), chips(LEADS, S.settings.lead, v => { mutate(s => { s.settings.lead = v; }); draw(); }), c ? h('div.ans', null, `For a class at ${C.fmt(c.s)}, the alarm rings at ${C.fmt(C.fromMins(C.mins(c.s) - S.settings.lead))}.`) : null, h('div.btns', null, h('button.btn', { onclick: next }, 'Continue'))]; }
    return [head('Permissions', 'The first three keep the alarm reliable.'), permRows(), h('div.btns', null, h('button.btn', { onclick: next }, needs().length ? 'Finish anyway' : 'Finish'))];
  }, { full: true, live: true, onclose: () => { if (!S.setup) mutate(s => { s.setup = true; }); } });
  return me;
}

/* ---------- frame ---------- */
const PAGES = { today: [pToday, 'Today', 'today'], cal: [pCal, 'Calendar', 'cal'], lists: [pLists, 'Lists', 'list'], att: [pAtt, 'Attendance', 'att'], alarm: [pAlarm, 'Alarm', 'bell'] };
function theme() { const t = S.settings.theme, d = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); document.documentElement.classList.toggle('dark', d); N.appearance(d); }
function go(t) { const same = tab === t; tab = t; render(); if (!same) scrollTo(0, 0); }
function render() {
  if (MODE !== 'app') return;
  $('#app').replaceChildren(h('main.page', null, PAGES[tab][0]()), h('button.add', { 'aria-label': 'Add or ask', onclick: () => quick() }, ic('plus')), h('nav', null, Object.entries(PAGES).map(([k, [, n, i]]) => h('button', { cls: tab === k ? 'on' : '', 'aria-current': tab === k ? 'page' : null, onclick: () => go(k) }, ic(i), n))));
  for (const x of stack) if (x.live) x.draw();
}
function route(r) { const [a, b] = String(r || '').split('/'), day = /^\d{4}-\d\d-\d\d$/.test(b) ? b : null; if (a === 'alarm') { go('alarm'); if (day) alarmDay(day); } else if (a === 'day' && day) { calDay = day; calMonth = day.slice(0, 7); go('cal'); } else if (a === 'quick') quick(); else if (a === 'check') { go('today'); checkSheet(); } else if (a === 'notices') { go('today'); noticeSheet(); } else if (PAGES[a]) go(a); }
const refresh = () => { load(); loadCal(); if (!takeInbox()) plan(); render(); };
window.dayline = { on(name, data) {
  if (name === 'resume') refresh(); else if (name === 'changed') { load(); render(); }
  else if (name === 'perm') { loadCal(); plan(); render(); if (MODE === 'quick') for (const x of stack) x.draw(); }
  else if (name === 'back') { if (stack.length) stack[stack.length - 1].leave(); else if (tab !== 'today') go('today'); else N.close(); }
  else if (name === 'focus') { if (MODE === 'quick' && !document.activeElement?.matches('input,select,textarea')) typing?.(); else if (MODE === 'quick') N.keyboard(); }
  else if (name === 'heard') heard?.(String(data)); else if (name === 'route') route(data); else if (name === 'theme') theme();
  else if (name === 'exported') { mutate(s => { s.backup = today(); }); toast('Backup saved'); }
  else if (name === 'update') { const silent = hushed; hushed = false; if (data === 'apk') { update = true; render(); } else if (data === 'web' || data === 'none') { loadCal(); if (waiting()) { render(); toast(`Version ${info.shell}.${info.web} is ready. Close the app and open it again.`, () => N.close(), 'Close'); } else if (!silent) toast('You have the newest version'); } else if (data === 'fail' && !silent) toast('Could not check for updates'); }
} };

load(); loadCal(); RUN = info.web; theme();
if (MODE === 'headless') { if (!takeInbox()) mutate(s => C.tidy(s, now()), true); pushPlan(); N.done(); }
else if (MODE === 'quick') { document.body.classList.add('quick'); quick(); if (Q.get('mic')) N.listen(); }
else { document.addEventListener('visibilitychange', () => { if (document.hidden && planTimer) pushPlan(); }); takeInbox(); render(); plan(); setTimeout(() => { hushed = true; N.checkUpdate(); }, 2500); /* the phone side may have told about an update before this page could listen */ for (const t of [4000, 15000]) setTimeout(pushPlan, t); if (!S.setup) setup(); if (Q.get('r')) route(Q.get('r')); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', theme); setInterval(() => { if (!document.hidden && !stack.length && (tab === 'today')) render(); }, 60000); }
N.ready();
