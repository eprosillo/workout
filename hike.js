// The hiking plan: 35 weeks that end with the hike. Pure rules, no DOM.
// Its sessions are worked out from the goal date, not stored, so they always follow
// the calendar, her chosen days and what she has really walked.
import { firstWeekBack, lightOn, noteChange, recovery } from './recovery.js';
import { addDays, current, dayOf, exById, isSafe, saveVersion, weekOf, ymd } from './logic.js';

export const WEEKS = 35;
export const PHASES = [
  { name: 'Base', from: 1, to: 8, aim: 'Build the habit and strong legs' },
  { name: 'Build', from: 9, to: 17, aim: 'Go longer and add a third strength day' },
  { name: 'Mountain practice', from: 18, to: 30, aim: 'Practice the hike itself, with hills and a pack' },
  { name: 'Peak and rest', from: 31, to: 35, aim: 'Two big walks, then arrive fresh' },
];
export const phaseOf = n => PHASES.find(p => n >= p.from && n <= p.to) ?? null;
// Planned long walk for each week, in minutes. The last week is the hike.
export const LONG = [60, 65, 70, 50, 75, 80, 90, 65, 100, 110, 120, 85, 130, 140, 150, 105, 160,
  170, 180, 125, 190, 205, 220, 155, 230, 240, 255, 180, 260, 270, 190, 285, 200, 130, 0];
// Every 4th week is easier. The last one comes a week early, so both of the biggest
// walks fit before the final rest.
const EASY = [4, 8, 12, 16, 20, 24, 28, 31];
export const isTaper = n => n >= WEEKS - 1 && n <= WEEKS;
export const isEasy = n => EASY.includes(n) || isTaper(n);

export const DEFAULT_DAYS = { A: 1, cardio: 2, flex: 3, easy: 4, B: 5, light: 6, long: 0 };
export const SESSIONS = ['cardio', 'flex', 'easy', 'light', 'long', 'third'];
export const hikeId = k => `hike-${k}`;

/* ---------- where she is ---------- */
export const hikeStart = date => addDays(weekOf(date)[0], -(WEEKS - 1) * 7);
const days = (a, b) => Math.round((Date.UTC(...split(b)) - Date.UTC(...split(a))) / 864e5);
const split = s => { const [y, m, d] = s.split('-').map(Number); return [y, m - 1, d]; };
export const daysUntil = days;
export const weekNo = (goalDate, date) => Math.floor(days(hikeStart(goalDate), date) / 7) + 1;
export const hikeOn = (db, date) => !!db.hike && date >= db.hike.from && !(db.hike.ended && date >= db.hike.ended);
// 1 to 35 while the plan runs, otherwise null.
export function hikeWeekNo(db, date) {
  if (!hikeOn(db, date)) return null;
  const n = weekNo(db.hike.goal.date, date);
  return n >= 1 && n <= WEEKS && date <= db.hike.goal.date ? n : null;
}
export const hikeDays = (db, date) => (db.hike.days.findLast(x => x.from <= date) ?? db.hike.days[0]).days;
// An easier week means 2 sets instead of 3.
export const easyStrength = (db, date) => { const n = hikeWeekNo(db, date); return !!n && isEasy(n); };
// No strength on the day before the hike or on the day itself.
export const restForHike = (db, date) => hikeOn(db, date) && date >= addDays(db.hike.goal.date, -1) && date <= db.hike.goal.date;

/* ---------- the long walk ---------- */
// Short walks and hill repeats say nothing about her long walk.
const isLong = a => ['Long walk', 'Hike'].includes(a.type) || (['Walk', 'Uphill walk'].includes(a.type) && a.min >= 45);
const down5 = n => Math.floor(n / 5) * 5;
// The plan is a ceiling. A week never asks for more than 15% above her longest walk
// of the last four weeks, and holds steady if the latest one hurt. Weeks still to
// come assume she does the ones before them.
export function longWalks(db, today = ymd(new Date())) {
  const start = hikeStart(db.hike.goal.date), at = d => Math.floor(days(start, d) / 7) + 1, now = at(today);
  const best = {}, latest = {};
  for (const a of db.activities) {
    if (!isLong(a) || a.date > today) continue;
    const n = at(a.date);
    if (n > WEEKS) continue;
    best[n] = Math.max(best[n] ?? 0, a.min);
    if (!latest[n] || a.date >= latest[n].date) latest[n] = a;
  }
  const out = {}, likely = { ...best };
  for (let n = 1; n < WEEKS; n++) {
    const past = [n - 4, n - 3, n - 2, n - 1], ref = Math.max(0, ...past.map(k => likely[k] ?? 0));
    const last = past.map(k => latest[k]).filter(Boolean).at(-1), sore = (last?.pain ?? 0) >= 4;
    const on = addDays(start, (n - 1) * 7 + (hikeDays(db, addDays(start, (n - 1) * 7)).long + 6) % 7), light = lightOn(db, on), back = firstWeekBack(db, on);
    const tired = n === now && !!recovery(db, today);
    const cap = light ? 30 : back ? Math.max(45, down5(ref * .75)) : isEasy(n) ? Math.max(45, down5(ref * .75)) : Math.max(60, down5(ref * (sore || tired ? 1 : 1.15)));
    const min = Math.min(LONG[n - 1], cap);
    out[n] = { min, plan: LONG[n - 1], done: best[n] ?? 0, ref, sore, light, back, tired };
    if (n >= now) likely[n] = Math.max(min, best[n] ?? 0);
  }
  return out;
}

export function longRules(n) {
  if (n >= WEEKS) return ['Start slower than feels natural.', 'Rest 5 minutes every 60 to 75 minutes, and 15 to 20 minutes halfway to eat.', 'Drink and eat the way you practiced.'];
  const r = n < 9 ? ['Keep a comfortable pace you can talk at.', 'Stop only 1 or 2 minutes at a time, for water.', 'No weighted vest yet.']
    : n < 18 ? ['Take a 5 minute break every hour.']
    : ['Rest 5 minutes every 60 to 75 minutes, and 15 to 20 minutes halfway to eat.', 'Practice the food and water you’ll take on the hike.',
      n < 26 ? 'Carry 5 to 10 lb in a vest or pack.' : 'Carry the pack you’ll use on the hike, 3 to 5 kg.'];
  if (n >= 14) r.push('Wear your trail boots.');
  return r;
}
// Minutes from the start when the timer says it's break time.
export function breaks(n, min) {
  if (n < 9) return [];
  const half = n >= 18 && min >= 150 ? Math.round(min / 2) : null, out = [];
  for (let t = 60; t < min - 10; t += 60) if (half == null || Math.abs(t - half) >= 30) out.push({ at: t, text: 'Time for a 5 minute break' });
  if (half) out.push({ at: half, text: 'Halfway. Time to sit down and eat' });
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- cardio ---------- */
// Walk and jog repeats: [times, jog minutes]. The walk part is always 4 minutes.
function repeats(n) {
  if (n <= 4) return [[4, 4, 5, 3][n - 1], 1.5];
  if (isEasy(n)) return [4, 1.5];
  return [5, n < 13 ? 1.5 : 2];
}
function intervals(n) {
  const [x, jog] = repeats(n), parts = [{ name: 'Warm-up walk', sec: 300 }];
  for (let i = 0; i < x; i++) parts.push({ name: 'Walk', sec: 240, of: `${i + 1} of ${x}` }, { name: 'Jog', sec: jog * 60, of: `${i + 1} of ${x}` });
  parts.push({ name: 'Cool-down walk', sec: 180 });
  return { min: Math.round(parts.reduce((t, p) => t + p.sec, 0) / 60), parts, text: `Walk 5 min to warm up. Then walk 4 min and jog ${jog === 1.5 ? '1½' : jog} min, ${x} times. Walk 3 min to finish.` };
}

/* ---------- one session ---------- */
const MIDWEEK = n => isEasy(n) ? 15 : n < 13 ? 15 : n < 18 ? 25 : 30;
export function hikeSession(db, key, n, long) {
  const base = { id: hikeId(key), hike: key, week: n };
  if (key === 'long') {
    if (n === WEEKS) return { ...base, type: 'Hike', min: 300, goal: true, tips: longRules(n), breaks: [] };
    const { min, plan, sore, ref, light, back, tired } = long[n];
    return { ...base, type: 'Long walk', min, plan, tips: longRules(n), breaks: breaks(n, min),
      why: min >= plan ? '' : light ? '' : back ? `The plan says ${plan} min. It’s shorter because you’re coming back from a lighter week.` : tired ? `The plan says ${plan} min. It stays shorter because your check-ins say you’re still recovering.` : sore ? `The plan says ${plan} min. It stays shorter because your last long walk hurt.` : `The plan says ${plan} min. This is shorter because ${ref >= 45 ? `your longest recent walk was ${ref} min` : 'you have no recent long walk logged'}.` };
  }
  if (key === 'cardio' || key === 'light') {
    if (key === 'cardio' && n >= 18) return { ...base, type: 'Uphill walk', min: isTaper(n) ? 25 : isEasy(n) ? 30 : 40, tips: ['Use a hill, or set the treadmill to an incline.', 'Warm up on the flat for 5 minutes and finish with 3 easy ones.'] };
    if (n >= 18) return { ...base, type: 'Walk and jog', min: isTaper(n) ? 20 : isEasy(n) ? 25 : 35, tips: ['Easy pace. You should be able to talk the whole time.'] };
    const { min, parts, text } = intervals(n);
    return { ...base, type: 'Walk and jog', min, parts, tips: [text, ...(key === 'light' ? ['Go easier than your other cardio day. You should be able to talk.'] : [])] };
  }
  if (key === 'flex') return { ...base, type: 'Pilates', min: 45, optional: true, tips: ['Pilates or hot yoga, if you feel like it.'] };
  if (key === 'easy') return { ...base, type: 'Walk', min: 20, optional: true, tips: ['Active rest: a light walk and some stairs.'] };
  return { ...base, type: 'Midweek strength', min: MIDWEEK(n), tips: ['Short strength with extra work for your back. Its exercises still need to be chosen.'] };
}

// The same session in a lighter week.
function lightSession(key, { parts, breaks, why, ...p }) {
  if (key === 'long') return { ...p, min: Math.min(p.min, 30), tips: ['Lighter week: a short, easy walk. No vest or pack.'] };
  if (key === 'cardio' || key === 'light') return { ...p, type: 'Walk', min: 20, tips: ['Lighter week: walk at an easy pace. No running.'] };
  if (key === 'flex') return { ...p, min: 20, type: 'Stretching', tips: ['Lighter week: gentle stretching instead of a class. No hot yoga.'] };
  if (key === 'third') return { ...p, optional: true, min: 10, type: 'Stretching', tips: ['Lighter week: gentle stretching instead of a third strength day.'] };
  return p;
}

/* ---------- a week of sessions ---------- */
// What else counts when it's logged without tapping the planned session.
const COUNTS = {
  long: a => ['Long walk', 'Hike'].includes(a.type) || (a.type === 'Walk' && a.min >= 45),
  cardio: a => ['Walk and jog', 'Uphill walk', 'Jog', 'Run', 'Elliptical', 'Bike', 'Swim'].includes(a.type),
  light: a => ['Walk and jog', 'Uphill walk', 'Jog', 'Run', 'Elliptical', 'Bike', 'Swim'].includes(a.type),
  flex: a => ['Pilates', 'Yoga'].includes(a.type), easy: a => a.type === 'Walk', third: a => a.type === 'Midweek strength',
};
// Slots for the week around `date`, each matched to what she logged: marked as that
// session, else the same kind on the day itself. A long walk counts on any day.
// `taken` holds logs that belong to her other plans.
export function hikeWeek(db, date, today = ymd(new Date()), taken = () => false) {
  if (!db.hike) return [];
  const week = weekOf(date), goal = db.hike.goal.date;
  if (!week.some(d => hikeWeekNo(db, d))) return [];
  const long = longWalks(db, today), slots = [];
  for (const d of week) {
    const n = hikeWeekNo(db, d); if (!n) continue;
    if (d === goal) { slots.push({ key: 'long', from: d, date: d, plan: hikeSession(db, 'long', WEEKS, long) }); continue; }
    if (restForHike(db, d)) continue;
    const day = hikeDays(db, d), late = n >= 9;
    const on = { cardio: day.cardio, light: day.light, ...(n < WEEKS ? { long: day.long } : {}),
      ...(late ? { third: day.flex, flex: day.easy } : { flex: day.flex, easy: day.easy }) };
    for (const key of SESSIONS) {
      if (on[key] !== dayOf(d) || (key === 'long' && days(d, goal) < 5)) continue;
      const to = db.moves.find(m => m.id === hikeId(key) && m.from === d)?.to ?? d;
      const plan = hikeSession(db, key, n, long);
      slots.push({ key, from: d, date: to, plan: lightOn(db, to) ? lightSession(key, plan) : plan });
    }
  }
  const logs = db.activities.filter(a => a.date >= week[0] && a.date <= week[6]);
  const take = (slot, ok) => { if (slot.log) return; const i = logs.findIndex(ok); if (i >= 0) slot.log = logs.splice(i, 1)[0]; };
  for (const s of slots) take(s, a => a.hike === s.key && a.date === s.date);
  for (const s of slots) take(s, a => a.hike === s.key);
  for (const s of slots) take(s, a => !a.hike && a.date === s.date && !taken(a) && (COUNTS[s.key](a) || a.type === s.plan.type));
  for (const s of slots) if (s.key === 'long') take(s, a => !a.hike && !taken(a) && ['Long walk', 'Hike'].includes(a.type));
  for (const s of slots) { s.moved = !!s.log && s.log.date !== s.date; s.skipped = !!db.skips?.[s.date]?.includes(hikeId(s.key)); }
  return slots;
}
export const hikeItem = (db, id, date, today) => hikeWeek(db, date, today).find(s => hikeId(s.key) === id && s.date === date)?.plan ?? null;

export function moveHike(db, id, from, to, today = ymd(new Date())) {
  const slot = hikeWeek(db, from, today).find(s => hikeId(s.key) === id && s.date === from);
  if (!slot || slot.plan.goal || slot.log || from === to || to < today || !weekOf(from).includes(to) || !hikeWeekNo(db, to) || restForHike(db, to)) return false;
  db.moves = db.moves.filter(m => !(m.id === id && m.from === slot.from));
  if (slot.from !== to) db.moves.push({ id, from: slot.from, to });
  return true;
}

/* ---------- starting, changing, stopping ---------- */
// Seven sessions, one weekday each. Weekday strength goes into the normal schedule.
function setDays(db, d, from) {
  const { A, B } = d, now = db.schedule.findLast(e => e.from <= from)?.days;
  if (!now || now.A.join() !== String(A) || now.B.join() !== String(B)) db.schedule = [...db.schedule.filter(e => e.from < from), { from, days: { A: [A], B: [B] } }];
  db.hike.days = [...db.hike.days.filter(x => x.from < from), { from, days: { ...d } }];
}
export function startHike(db, { goal, days: d, routine, keep }, today = ymd(new Date())) {
  const begin = hikeStart(goal.date), from = begin > today ? begin : today;
  db.hike = { goal: { ...goal }, from: today, days: [], checks: [], hingeNo: null };
  setDays(db, d, from);
  if (!keep) for (const p of [...db.plan]) if (!p.date && !(p.to && p.to < from)) {
    if (p.from >= from) db.plan = db.plan.filter(x => x !== p); else p.to = addDays(from, -1);
  }
  for (const w of [15, 20, 25]) if (!db.profile.weights.includes(w)) db.profile.weights.push(w);
  db.profile.weights.sort((a, b) => a - b);
  if (!db.profile.equipment.includes('gym')) db.profile.equipment.push('gym');
  if (routine) matchRoutine(db);
}
export function changeHike(db, { goal, days: d }, today = ymd(new Date())) {
  const begin = hikeStart(goal.date);
  db.hike.goal = { ...goal };
  if (JSON.stringify(hikeDays(db, today)) === JSON.stringify(d)) return;
  const from = begin > today ? begin : today;
  db.moves = db.moves.filter(m => m.from < from);
  setDays(db, d, from);
}
export const stopHike = (db, today = ymd(new Date())) => { db.hike.ended = today; };

// Her two workouts as the hiking plan has them: a row in A, a hinge in B.
function matchRoutine(db) {
  const put = (id, out, item) => {
    const t = db.templates[id], next = structuredClone(current(t)), i = next.main.findIndex(x => x.exId === out);
    if (i < 0 || next.main.some(x => x.exId === item.exId) || !isSafe(exById(db, item.exId), db.profile)) return;
    next.main[i] = { ...next.main[i], ...item };
    saveVersion(t, next, 'Changed for the hiking plan'); delete db.drafts[id];
    db.suggestions = db.suggestions.filter(s => s.templateId !== id || s.exId !== out);
  };
  put('A', 'chest-press', { exId: 'db-row', sets: 3, reps: 10, load: 7 });
  put('B', 'bicep-curl', { exId: 'good-morning', sets: 3, reps: 8, load: 0 });
}

/* ---------- the hinge path ---------- */
export const HINGE = [
  { from: 1, exId: 'good-morning', reps: 8, load: 0, when: 'Week 1' },
  { from: 2, exId: 'good-morning', reps: 10, load: 0, when: 'Week 2' },
  { from: 3, exId: 'wall-pull-through', reps: 10, load: 1, when: 'Weeks 3 and 4' },
  { from: 5, exId: 'rdl', reps: 8, load: 10, when: 'Weeks 5 to 8' },
  { from: 9, exId: 'rdl', reps: 8, load: 15, when: 'Weeks 9 to 17' },
  { from: 18, exId: 'floor-deadlift', reps: 8, load: 20, when: 'Weeks 18 to 22' },
  { from: 23, exId: 'trap-deadlift', reps: 8, load: 45, when: 'From week 23' },
];
// The next step, once its week has come. One step at a time, even if she's behind.
export function hingeStep(db, date) {
  const n = hikeWeekNo(db, date); if (!n || isTaper(n)) return null;
  const ids = HINGE.map(h => h.exId), item = current(db.templates.B).main.find(i => ids.includes(i.exId));
  if (!item) return null;
  const at = HINGE.findLastIndex(h => h.exId === item.exId && (item.load > h.load || (item.load === h.load && item.reps >= h.reps))), i = Math.max(at, ids.indexOf(item.exId)) + 1, step = HINGE[i];
  if (!step || step.from > n || db.hike.hingeNo === i || !isSafe(exById(db, step.exId), db.profile)) return null;
  return { ...step, i, now: item.exId };
}
export function takeHinge(db, date) {
  const s = hingeStep(db, date); if (!s) return null;
  const t = db.templates.B, next = structuredClone(current(t)), item = next.main.find(i => i.exId === s.now);
  Object.assign(item, { exId: s.exId, reps: s.reps, load: s.load });
  db.suggestions = db.suggestions.filter(x => x.templateId !== 'B' || x.exId !== s.now);
  delete db.drafts.B;
  noteChange(db, `next deadlift step`, date);
  return saveVersion(t, next, `Next deadlift step: ${exById(db, s.exId).name}`);
}

/* ---------- check-ins ---------- */
export const lowDay = c => !!c && ((c.energy ?? 5) <= 2 || (c.sleep ?? 5) <= 2 || (c.pain ?? 0) >= 4);
export const CHECKLIST = [
  ['route', 'Check the route, the weather and when the park closes'], ['tell', 'Tell someone where you’re going and when you’ll be back'],
  ['boots', 'Boots and socks you’ve already worn on long walks'], ['pack', 'The pack you trained with, 3 to 5 kg'],
  ['water', 'Water, as much as you’ve practiced with, and some extra'], ['food', 'The food you practiced with'],
  ['layers', 'A warm layer and a rain jacket'], ['sun', 'Hat, sunscreen and sunglasses'],
  ['phone', 'Charged phone with the map saved offline'], ['aid', 'Small first-aid kit and a light'],
];
