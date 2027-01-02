// The phone side. In a desktop browser (tests, previews) a small stand-in keeps state in memory.
const mem = { rev: 0, json: '', inbox: [], plan: null, ev: [], shared: '', clip: '' };
export const N = window.Native || {
  load: () => JSON.stringify({ rev: mem.rev, json: mem.json }), save: (r, j) => { if (r !== mem.rev) return false; mem.rev++; mem.json = j; return true; },
  setPlan: j => { mem.plan = j; }, inbox: () => JSON.stringify(mem.inbox), clearInbox: n => { mem.inbox.splice(0, n); },
  info: () => JSON.stringify({ notif: true, cal: true, full: true, battery: true, install: true, shell: 1, web: 0, tone: 'Default alarm', bio: true, mock: true }),
  ask() {}, calList: () => JSON.stringify([{ id: 1, name: 'you@example.com', acc: 'you@example.com', write: true }]), calEvents: () => JSON.stringify(mem.ev), calInsert: j => { mem.ev.push({ id: Date.now(), cal: 1, ...JSON.parse(j) }); return 1; }, calUpdate: () => true, calDelete: i => { mem.ev = mem.ev.filter(e => e.id !== i); return true; }, calOpen() {},
  keyboard() {}, shared: () => { const t = mem.shared; mem.shared = ''; return t; }, clip: () => mem.clip, speak() {}, hush() {}, listen() {}, exportFile() {}, haptic() {}, close() {}, checkUpdate() {}, installUpdate() {}, pickTone() {}, testAlarm() {}, ready() {}, done() {}, setLock() {}, appearance() {},
};
window.__mem = mem;
