// Recovery rules: when to hold, when to offer a lighter week, and how fast to add more.
// Pure rules, no DOM.
import { addDays, current, exById, isSafe, newItem, stepLoad, weekOf, ymd } from './logic.js';
import { hikeWeekNo, isEasy } from './hike.js';

const recent = (db, today, days) => Array.from({ length: days }, (_, i) => db.checkins?.[addDays(today, -i)]).filter(Boolean);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayOf = d => { const [y, m, n] = d.split('-').map(Number); return DAY[new Date(y, m - 1, n).getDay()]; };

/* ---------- lighter weeks ---------- */
// After a setback: 1 set, lighter weights, short walks, no running. Seven days at a time.
export const lightOn = (db, date) => !!db.light && date >= db.light.from && date <= db.light.to;
export function startLight(db, today = ymd(new Date())) { db.light = { from: today, to: addDays(today, 6), closed: false }; }
export const lightEnded = (db, today) => !!db.light && !db.light.closed && today > db.light.to && today <= addDays(db.light.to, 7);
export function endLight(db, today = ymd(new Date())) {
  if (lightOn(db, today)) db.light.to = addDays(today, -1);
  db.light.closed = true;
  if (db.light.to < db.light.from) db.light = null;
}
// The week after a lighter one repeats what she did before, with nothing added.
export const firstWeekBack = (db, date) => !!db.light && date > db.light.to && date <= addDays(db.light.to, 7);
const lower = (db, i) => { const e = exById(db, i.exId), l = stepLoad(e.loadType, i.load, -1, db.profile.weights); return l > 0 || ['band', 'wall'].includes(e.loadType) ? l : i.load; };
export const lighten = (db, i) => ({ ...i, sets: 1, load: lower(db, i) });

/* ---------- what her check-ins say ---------- */
// 'all': all-over aches. 'hold': keep everything the same for now. Otherwise null.
export function recovery(db, today = ymd(new Date())) {
  const last = recent(db, today, 3), aches = last.find(c => c.aches != null)?.aches;
  if (aches === 'all') return { state: 'all', why: 'You have aches all over' };
  if (aches === 'some' && last.filter(c => c.aches === 'some').length >= 2) return { state: 'hold', why: 'You’ve been sore for more than a day' };
  if (last.filter(c => (c.energy ?? 5) <= 2).length >= 2) return { state: 'hold', why: 'Your energy has been low' };
  const two = recent(db, today, 2);
  if ((two.find(c => c.pain != null)?.pain ?? 0) >= 4) return { state: 'hold', why: 'You’ve had pain' };
  return null;
}
// One change a week, and only when she's recovering well. Says why not, or ''.
export function noProgress(db, today = ymd(new Date())) {
  if (lightOn(db, today)) return 'This is a lighter week, so nothing goes up.';
  const r = recovery(db, today); if (r) return `${r.why}, so keep everything the same for now. Repeating a week is normal.`;
  if (firstWeekBack(db, today)) return 'It’s your first week back. Repeat what you did before adding anything.';
  const n = hikeWeekNo(db, today); if (n && isEasy(n)) return 'This is an easier week, so nothing goes up.';
  const c = db.lastChange, week = weekOf(today);
  if (c && c.date >= week[0] && c.date <= week[6]) return `One change a week is enough. You made one on ${dayOf(c.date)} (${c.what}), so the next can wait until Monday.`;
  return '';
}
export const noteChange = (db, what, date = ymd(new Date())) => { db.lastChange = { date, what }; };

/* ---------- mini workout ---------- */
// One set each of a squat, a press, a row and a hip thrust, for low-energy days.
export function miniPlan(db) {
  const all = ['A', 'B'].flatMap(id => current(db.templates[id]).main), used = [];
  for (const options of [['squat', 'sit-to-stand', 'single-leg-sts'], ['chest-press', 'incline-pushup', 'band-press'], ['db-row', 'band-row', 'wall-row'], ['hip-thrust', 'clamshell']]) {
    const id = options.find(x => exById(db, x) && isSafe(exById(db, x), db.profile)); if (!id) continue;
    used.push({ ...(all.find(i => i.exId === id) ?? newItem(exById(db, id))), sets: 1 });
  }
  return used;
}
