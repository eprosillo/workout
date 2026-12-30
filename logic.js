// Pure rules: no DOM and no storage, so they can be tested in Node.
import { DEFAULT_DAYS, changeHike, easyStrength, hikeId, hikeWeek, hikeWeekNo, hikeDays, isEasy, longWalks, moveHike, phaseOf, restForHike, daysUntil, SESSIONS, WEEKS } from './hike.js';
import { lightOn, lighten, miniPlan, noProgress, noteChange, recovery } from './recovery.js';
import { ACTIVITIES, BANDS, EXERCISES, REST, WALL_BANDS, WEIGHTS } from './seed.js';

export const BLOCKS = ['warmup', 'main', 'cooldown'];
export const COMFORT = { maxEffort: 7, maxPain: 2 };
export const PAIN_STOP = 4; // from here on, no increase is suggested

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Timers store a start time, not a count, so they stay right while the phone is locked.
export const elapsed = (t, now = Date.now()) => t.ms + (t.since ? now - t.since : 0);
export const current = tpl => tpl.versions[tpl.versions.length - 1];
export const exById = (db, id) => db.exercises.find(e => e.id === id);

export const conflicts = (ex, profile) => ex.tags.filter(t => profile.limits.includes(t));
export const hasEquipment = (ex, profile) => ex.equipment === 'none' || profile.equipment.includes(ex.equipment);
export const isSafe = (ex, profile) => !ex.archived && hasEquipment(ex, profile) && !conflicts(ex, profile).length;

export function fmtLoad(type, load) {
  if (type === 'lb' || type === 'bar') return `${load} lb`;
  if (type === 'band') return BANDS[load] ?? BANDS[0];
  if (type === 'wall') return WALL_BANDS[load] ?? WALL_BANDS[0];
  return 'Bodyweight';
}
// Dumbbells move to the next weight she owns, or stay put if there isn't one.
export function stepLoad(type, load, dir, weights = WEIGHTS) {
  if (type === 'bar') return Math.min(500, Math.max(5, load + dir * 5)); // plates at the gym
  if (type === 'lb') {
    if (dir < 0) return Math.max(0, ...weights.filter(w => w < load));
    const up = weights.filter(w => w > load);
    return up.length ? Math.min(...up) : load;
  }
  if (type === 'band' || type === 'wall') return Math.min(BANDS.length - 1, Math.max(0, load + dir));
  return 0;
}

export function newItem(ex) {
  const mobility = ex.area === 'Mobility';
  return { exId: ex.id, sets: mobility ? 1 : 3, reps: ex.unit === 'sec' ? 30 : 10, rest: mobility ? 0 : REST, load: ex.load };
}

// Starting pace, set so her Monday comes to the 20 min it really took.
export const REP_SEC = 3, SETUP_SEC = 5;
const workSec = (unit, reps) => reps * (unit === 'sec' ? 1 : REP_SEC);

const setTimes = session => session.steps.flatMap(st => st.log.map((l, n) => ({
  at: l.at, part: st.block === 'main' ? 'main' : 'fixed',
  expected: workSec(st.unit, l.reps) + (l.side === 'Left' ? 0 : st.rest) + (n ? 0 : SETUP_SEC),
})));

// Real time per part of a finished workout, from when each set was tapped Done.
// It runs from Start to the last set, so the walk and the ratings never count.
// A gap over 5 minutes is an interruption and counts as the expected time.
export function timing(session) {
  const sets = setTimes(session).sort((x, y) => x.at - y.at);
  const out = { main: { real: 0, expected: 0 }, fixed: { real: 0, expected: 0 } };
  if (session.tookMin) { // added by hand: only the total is known, so warm-up and cool-down count as expected
    for (const x of sets) out[x.part].expected += x.expected;
    out.fixed.real = Math.min(out.fixed.expected, session.tookMin * 60);
    out.main.real = session.tookMin * 60 - out.fixed.real;
    return out;
  }
  if (!sets.length || sets.some(x => !x.at)) return null; // no set times to go by
  let prev = Date.parse(session.startedAt);
  for (const x of sets) {
    const gap = (x.at - prev) / 1000;
    out[x.part].real += gap < 0 || gap > 300 ? x.expected : gap;
    out[x.part].expected += x.expected;
    prev = x.at;
  }
  return out;
}

// How her time compares with the estimate: the middle value of her last 5 usable
// workouts, once there are 2. Under half the estimate means the sets were ticked
// off in one go, not timed, so those are ignored.
export function pace(db) {
  const recent = [...db.sessions].sort((x, y) => y.startedAt.localeCompare(x.startedAt));
  const learn = part => {
    const r = [];
    for (const s of recent) {
      if (s.tookMin && part === 'fixed') continue;
      const t = timing(s)?.[part];
      if (t && t.expected >= 120 && t.real / t.expected >= .5) r.push(t.real / t.expected);
      if (r.length === 5) break;
    }
    const n = r.length, m = n >> 1;
    r.sort((x, y) => x - y);
    return { n, x: n < 2 ? 1 : Math.min(2, n % 2 ? r[m] : (r[m - 1] + r[m]) / 2) };
  };
  return { main: learn('main'), fixed: learn('fixed') };
}

// Warm-up, main and cool-down at her pace. The walk is separate and never counted.
export function estimateMinutes(db, ver, p = pace(db)) {
  let s = 0;
  for (const b of BLOCKS) for (const i of ver[b]) {
    const ex = exById(db, i.exId);
    if (!ex) continue;
    s += (i.sets * (workSec(ex.unit, i.reps) * (ex.perSide ? 2 : 1) + i.rest) + SETUP_SEC) * p[b === 'main' ? 'main' : 'fixed'].x;
  }
  return Math.round(s / 60);
}

// Safe replacements: same target area first, then the rest.
export function swapOptions(db, exId, usedIds = []) {
  const from = exById(db, exId);
  return db.exercises
    .filter(e => e.id !== exId && !usedIds.includes(e.id) && isSafe(e, db.profile))
    .filter(e => (e.area === 'Mobility') === (from.area === 'Mobility'))
    .sort((a, b) => (b.area === from.area) - (a.area === from.area) || (b.unit === from.unit) - (a.unit === from.unit) || a.name.localeCompare(b.name));
}

function scheme(goals) {
  if (goals.length === 1 && goals[0] === 'Strength') return { reps: 8, rest: 30 };
  if (goals.length === 1 && goals[0] === 'Weight loss') return { reps: 12, rest: REST };
  return { reps: 10, rest: REST };
}

// Builds a new main block. Warm-up, cool-down and walk always carry over; any
// move in those blocks that conflicts is replaced so the block itself stays.
export function generateRoutine(db, base, rng = Math.random) {
  const out = structuredClone(base);
  for (const b of ['warmup', 'cooldown']) {
    const used = out[b].map(x => x.exId);
    out[b] = out[b].flatMap(i => {
      const ex = exById(db, i.exId);
      if (isSafe(ex, db.profile)) return [i];
      const alt = swapOptions(db, i.exId, used)[0];
      if (!alt) return [];
      used.push(alt.id);
      const item = newItem(alt);
      return [alt.unit === ex.unit ? { ...item, sets: i.sets, reps: i.reps } : item];
    });
  }
  out.main = [];
  const { reps, rest } = scheme(db.profile.goals);
  const pools = ['Glutes', 'Legs', 'Back', 'Core', 'Chest', 'Shoulders', 'Arms'].map(area =>
    db.exercises.filter(e => e.area === area && isSafe(e, db.profile))
      .map(e => [rng(), e]).sort((a, b) => a[0] - b[0]).map(p => p[1]));
  while (pools.some(p => p.length) && out.main.length < 8) {
    for (const pool of pools) {
      const ex = pool.shift();
      if (!ex || out.main.length >= 8) continue;
      const kept = base.main.find(i => i.exId === ex.id);
      const item = kept ? { ...kept } : { ...newItem(ex), rest, reps: ex.unit === 'sec' ? 30 : reps };
      const trial = { ...out, main: [...out.main, item] };
      if (out.main.length >= 3 && estimateMinutes(db, trial) > db.profile.targetMin) return out;
      out.main.push(item);
    }
  }
  return out;
}

// Fits one day's workout to the minutes she has. The saved plan is not touched,
// and warm-up, cool-down and the walk always stay whole.
// Short on time: drop to 2 sets (last exercise first), then leave exercises off
// the end. Extra time: bring in exercises from her other workout, as saved there.
export function fitToTime(db, ver, minutes, extras = []) {
  const out = structuredClone(ver);
  if (!minutes) return out;
  const p = pace(db), over = () => estimateMinutes(db, out, p) > minutes;
  while (over()) {
    const most = Math.max(...out.main.map(i => i.sets));
    if (most <= 2) break;
    out.main.findLast(i => i.sets === most).sets--;
  }
  while (over() && out.main.length > 1) out.main.pop();
  if (out.main.length === ver.main.length && out.main.every((i, n) => i.sets === ver.main[n].sets)) {
    for (const x of extras) {
      if (out.main.some(i => i.exId === x.exId) || !isSafe(exById(db, x.exId), db.profile)) continue;
      out.main.push(structuredClone(x));
      if (over()) out.main.pop();
    }
  }
  return out;
}
// The first version guessed 60 sec of rest. Correct it once, as a new version,
// on phones that already have the app. Rests she chose herself are left alone.
export function correctRest(db) {
  if (db.restChecked) return;
  db.restChecked = true;
  const fix = v => v.main.forEach(i => { if (i.rest === 60) i.rest = REST; });
  for (const t of Object.values(db.templates)) {
    if (!current(t).main.some(i => i.rest === 60)) continue;
    const next = structuredClone(current(t)); fix(next);
    saveVersion(t, next, `Rest set to ${REST} sec to match your pace`);
  }
  Object.values(db.drafts).forEach(fix);
}
// In an easier week of the hiking plan every exercise has 2 sets at most.
export function planFor(db, id, minutes, date = ymd(new Date())) {
  const easy = easyStrength(db, date), light = lightOn(db, date);
  const main = k => current(db.templates[k]).main.map(i => light ? lighten(db, i) : easy ? { ...i, sets: Math.min(2, i.sets) } : i);
  if (light) return fitToTime(db, { ...current(db.templates[id]), main: main(id), walkMin: 0 }, minutes);
  return fitToTime(db, { ...current(db.templates[id]), main: main(id) }, minutes, main(id === 'A' ? 'B' : 'A'));
}

// Every save appends. Existing versions are never touched.
export function saveVersion(tpl, draft, note, now = new Date().toISOString()) {
  const { warmup, main, cooldown, walkMin } = structuredClone(draft);
  const ver = { v: current(tpl).v + 1, createdAt: now, note, warmup, main, cooldown, walkMin };
  tpl.versions.push(ver);
  return ver;
}

/* ---------- the week ---------- */
export const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const dayOf = s => parseYmd(s).getDay();
export function weekOf(date) { // Monday to Sunday
  const mon = addDays(date, -((dayOf(date) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(mon, i));
}
export const mondayFirst = (a, b) => (a + 6) % 7 - (b + 6) % 7;
// Strength days in force on a date. Changing them never rewrites earlier weeks.
export const daysOn = (db, date) => db.schedule.findLast(e => e.from <= date)?.days ?? db.schedule[0].days;

// The week's scheduled strength workouts, each matched to what she did: first on
// the day itself, then (moved) by the same workout done on another day that week.
export function strengthWeek(db, date) {
  const week = weekOf(date);
  const slots = week.flatMap(d => ['A', 'B'].filter(id => daysOn(db, d)[id].includes(dayOf(d)) && !restForHike(db, d)).map(id => {
    const to = db.moves.find(m => m.id === id && m.from === d)?.to ?? d; // moved for this week only
    return { id, from: d, date: to, skipped: isSkipped(db, id, to) };
  })).sort((a, b) => a.date.localeCompare(b.date));
  const left = db.sessions.filter(s => s.date >= week[0] && s.date <= week[6]).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const take = (slot, ok) => { const n = left.findIndex(s => s.templateId === slot.id && ok(s)); return n < 0 ? null : left.splice(n, 1)[0]; };
  for (const x of slots) x.session = take(x, s => s.date === x.date);
  for (const x of slots) if (!x.session && !x.skipped && (x.session = take(x, () => true))) x.moved = true;
  return slots;
}
const isSkipped = (db, id, date) => !!db.skips?.[date]?.includes(id);

// Whole workout including its walk. Falls back to the expected time if it wasn't timed.
export function sessionMinutes(s) {
  const t = timing(s), sec = t ? t.main.real + t.fixed.real : setTimes(s).reduce((n, x) => n + x.expected, 0);
  return Math.round(sec / 60) + (s.walkMin || 0);
}

// Everything on one day. Planned items carry a status: planned, done, moved (a
// strength workout done on another day that week), skipped or missed.
// `extra` is what she did that wasn't planned.
export function dayItems(db, date, today = ymd(new Date())) {
  const sessions = db.sessions.filter(s => s.date === date);
  const mine = p => p.date ? p.date === date : p.day === dayOf(date) && date >= p.from && !(p.to && date > p.to);
  // A log that fits one of her own plans that day belongs to it, not to the hiking plan.
  const own = a => db.plan.some(p => p.type === a.type && (p.date ? p.date === a.date : p.day === dayOf(a.date) && a.date >= p.from && !(p.to && a.date > p.to)));
  const hike = hikeWeek(db, date, today, own), used = new Set(hike.map(h => h.log?.id).filter(Boolean));
  const all = db.activities.filter(a => a.date === date), logs = all.filter(a => !used.has(a.id));
  const open = id => isSkipped(db, id, date) ? 'skipped' : date < today ? 'missed' : 'planned';
  const planned = [];
  for (const { id, session, moved } of strengthWeek(db, date).filter(x => x.date === date)) {
    if (session && !moved) { planned.push({ kind: 'strength', id, status: 'done', session }); sessions.splice(sessions.indexOf(session), 1); }
    else if (session) planned.push({ kind: 'strength', id, status: 'moved', session });
    else if (date >= db.since || isSkipped(db, id, date)) planned.push({ kind: 'strength', id, status: open(id) });
  }
  for (const p of db.plan) {
    if (!mine(p)) continue;
    const n = logs.findIndex(a => a.type === p.type);
    if (n >= 0) planned.push({ kind: 'activity', id: p.id, plan: p, status: 'done', log: logs.splice(n, 1)[0] });
    else planned.push({ kind: 'activity', id: p.id, plan: p, status: open(p.id) });
  }
  for (const h of hike.filter(h => h.date === date)) {
    const x = { kind: 'activity', id: h.plan.id, plan: h.plan };
    if (h.log) planned.push({ ...x, status: h.moved ? 'moved' : 'done', log: h.log });
    else if (!h.plan.optional || date >= today || h.skipped) planned.push({ ...x, status: open(x.id) }); // optional ones are never missed
  }
  // Done on another day than planned: listed on the day she did it too.
  logs.push(...all.filter(a => used.has(a.id) && hike.some(h => h.log?.id === a.id && h.moved)));
  return { planned, extra: [...sessions.map(session => ({ kind: 'strength', id: session.templateId, session })), ...logs.map(log => ({ kind: 'activity', log }))] };
}

export function weekSummary(db, date, today) {
  const days = weekOf(date), planned = days.flatMap(d => dayItems(db, d, today).planned).filter(i => i.status !== 'skipped' && !(i.plan?.optional && i.status === 'planned'));
  const inWeek = x => x.date >= days[0] && x.date <= days[6];
  const by = new Map(), add = (k, n) => by.set(k, (by.get(k) || 0) + n);
  for (const s of db.sessions.filter(inWeek)) { const all = sessionMinutes(s), w = s.walkMin || 0; if (all - w) add('Strength', all - w); if (w) add('Walk', w); }
  for (const a of db.activities.filter(inWeek)) add(a.type, a.min);
  return { planned: planned.length, done: planned.filter(i => ['done', 'moved'].includes(i.status)).length,
    minutes: [...by.values()].reduce((a, b) => a + b, 0), by: [...by].sort((a, b) => b[1] - a[1]) };
}

// Ends a plan from `date` on. Earlier weeks keep it.
export function removePlan(db, id, date) {
  const p = db.plan.find(x => x.id === id);
  if (!p || (p.to && p.to < date)) return;
  if (p.date || p.from >= date) db.plan = db.plan.filter(x => x.id !== id);
  else p.to = addDays(date, -1);
}
export function savePlan(db, { id, type, min, date, repeat }, today = ymd(new Date())) {
  const start = date < today ? today : date;
  if (id) removePlan(db, id, start);
  db.plan.push(repeat ? { id: uid(), type, min, day: dayOf(date), from: start } : { id: uid(), type, min, date });
}
/* ---------- planning a whole week ---------- */
// Sensible days for n strength workouts, with rest between where possible.
export const spreadStrength = n => [[], [1], [1, 4], [1, 3, 5], [1, 2, 4, 5], [1, 2, 3, 5, 6]][n] ?? [1, 2, 3, 4, 5, 6, 0].slice(0, n);
// Days for n cardio sessions: spread over the days without strength, then shared days.
export function spreadCardio(n, strength) {
  const all = [1, 2, 3, 4, 5, 6, 0], free = all.filter(d => !strength.includes(d));
  if (n >= free.length) return [...free, ...all.filter(d => strength.includes(d))].slice(0, n).sort(mondayFirst);
  return Array.from({ length: n }, (_, i) => free[Math.floor((i + .5) * free.length / n)]);
}
// Workouts alternate A, B, A... from Monday.
export function assignStrength(days) {
  const out = { A: [], B: [] };
  [...days].sort(mondayFirst).forEach((d, i) => out[i % 2 ? 'B' : 'A'].push(d));
  return out;
}
export function weekAdvice(strength, active) {
  return { backToBack: strength.filter(d => strength.includes((d + 1) % 7)).sort(mondayFirst), restDays: 7 - new Set([...strength, ...active]).size };
}
// Replaces the repeating week from `start` on. One-off plans, skips, logs and
// earlier weeks stay as they are.
export function applyWeek(db, { start, strength, activities }) {
  db.schedule = [...db.schedule.filter(e => e.from < start), { from: start, days: assignStrength(strength) }];
  db.moves = db.moves.filter(m => m.from < start);
  for (const p of db.plan.filter(p => !p.date)) removePlan(db, p.id, start);
  for (const { day, type, min } of activities) db.plan.push({ id: uid(), type, min, day, from: start });
}

export function saveActivity(db, { id, type, min, distance, effort, pain, date, hike }) {
  const a = { id: id || uid(), type, min, distance: distance || null, effort: effort ?? null, pain: pain ?? null, date, ...(hike ? { hike } : {}) };
  const n = db.activities.findIndex(x => x.id === id);
  if (n < 0) db.activities.push(a); else db.activities[n] = a;
}
export function toggleSkip(db, id, date) {
  const l = db.skips[date] || [];
  db.skips[date] = l.includes(id) ? l.filter(x => x !== id) : [...l, id];
  if (!db.skips[date].length) delete db.skips[date];
}
// Adds what newer versions need to data saved by older ones.
// Wall bands used to be plain bands. Finished workouts keep the label they were saved with.
const WAS_BAND = { 'dead-bug': 'Dead bug with band', 'band-curl': 'Seated band hamstring curl', 'band-press': 'Standing band press', 'external-rotation': 'Band external rotation', pallof: 'Band Pallof press' };
function addWallBands(db) {
  if (db.wallBands) return;
  db.wallBands = true;
  if (!db.profile.equipment.includes('wall')) db.profile.equipment.push('wall');
  for (const e of EXERCISES.filter(e => e.loadType === 'wall')) {
    const mine = exById(db, e.id);
    if (!mine) { if (!WAS_BAND[e.id]) db.exercises.push(structuredClone(e)); continue; }
    if (mine.loadType !== 'band') continue; // she changed it herself
    const name = mine.name === WAS_BAND[e.id] ? e.name : mine.name;
    Object.assign(mine, { name, loadType: 'wall', equipment: 'wall' });
    for (const x of [...(db.active?.steps ?? []), ...(db.past?.steps ?? []), ...db.suggestions]) if (x.exId === e.id) Object.assign(x, { name, loadType: 'wall' });
  }
}
// Exercises the hiking plan brings in.
function addHinge(db) {
  if (db.hingePath) return;
  db.hingePath = true;
  for (const id of ['good-morning', 'floor-deadlift', 'trap-deadlift']) if (!exById(db, id)) db.exercises.push(structuredClone(EXERCISES.find(e => e.id === id)));
}
export function upgrade(db, today = ymd(new Date())) {
  correctRest(db); addWallBands(db); addHinge(db);
  db.schedule ??= [{ from: '2000-01-01', days: { A: [db.profile.days.A].flat(), B: [db.profile.days.B].flat() } }];
  delete db.profile.days;
  db.since ??= today; db.plan ??= []; db.activities ??= []; db.notes ??= {}; db.skips ??= {}; db.moves ??= [];
  db.hike ??= null; db.checkins ??= {}; db.light ??= null; db.lastChange ??= null; db.about ??= {}; db.lastBackup ??= null; db.backupLater ??= null;
  // Suggestions from before the 8 to 10 rep range are worked out again after her next workout.
  if (!db.range10) { db.range10 = true; db.suggestions = []; }
}

export function nextWorkout(db, today = new Date()) {
  for (let off = 0; off <= 14; off++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + off);
    const slot = strengthWeek(db, ymd(d)).find(x => x.date === ymd(d) && !x.session && !x.skipped);
    if (slot) return { id: slot.id, date: d, inDays: off };
  }
  return null; // no strength days planned
}

export function startSession(db, templateId, now = new Date(), minutes = null, mini = false) {
  const full = planFor(db, templateId, minutes, ymd(now));
  const ver = mini ? { ...full, main: miniPlan(db), cooldown: [], walkMin: 0 } : full;
  const steps = BLOCKS.flatMap(block => ver[block].map(i => {
    const e = exById(db, i.exId);
    return { block, exId: e.id, name: e.name, area: e.area, unit: e.unit, perSide: e.perSide, loadType: e.loadType,
      sets: i.sets, reps: i.reps, load: i.load, rest: i.rest, log: [], now: { reps: i.reps, load: i.load } };
  }));
  return { id: uid(), templateId, version: ver.v, date: ymd(now), startedAt: now.toISOString(), minutes, ...(mini ? { mini: true } : {}),
    steps, i: 0, walkTarget: ver.walkMin, walk: { ms: 0, since: null }, timer: null, effort: null, pain: null };
}

export const slots = step => step.sets * (step.perSide ? 2 : 1);
export const isDone = step => step.log.length >= slots(step);
export function nextSlot(step) {
  const n = step.log.length;
  return step.perSide
    ? { set: Math.floor(n / 2) + 1, side: n % 2 ? 'Right' : 'Left' }
    : { set: n + 1, side: null };
}

// Could anything go up after this workout? Mild pain she has pinned on certain
// exercises only holds those back. Pain with no exercise marked holds back all.
export function mayProgress(session) {
  const pinned = session.steps.some(s => s.hurt);
  return session.effort <= COMFORT.maxEffort && (session.pain <= COMFORT.maxPain || (pinned && session.pain < PAIN_STOP));
}

export const RANGE = { low: 8, top: 10 };
const SLOWER = ['dead-bug']; // these get harder by going slower, not by adding reps
export function progressionFor(db, session) {
  if (!mayProgress(session)) return [];
  const ver = current(db.templates[session.templateId]);
  return session.steps.filter(s => s.block === 'main' && !s.hurt).flatMap(s => {
    const item = ver.main.find(i => i.exId === s.exId);
    const met = isDone(s) && s.log.every(l => l.reps >= s.reps && l.load >= s.load);
    if (!met || !item || item.reps !== s.reps || item.load !== s.load || item.sets !== s.sets) return [];
    const add = s.unit === 'sec' ? 5 : 1;
    const up = stepLoad(s.loadType, s.load, 1, db.profile.weights);
    if (SLOWER.includes(s.exId)) return [];
    // Reps first, up to the top of the range. Then more load and back to the bottom of
    // it, or a bit lower when the jump in weight is big.
    if (s.unit === 'reps') {
      const top = s.reps >= RANGE.top, heavier = up > s.load;
      if (top && !heavier) return [];
      return [{ id: uid(), templateId: session.templateId, exId: s.exId, name: s.name, unit: s.unit, loadType: s.loadType, fromReps: s.reps, fromLoad: s.load,
        toReps: top ? null : s.reps + 1, toLoad: top ? up : null, lowReps: s.loadType === 'lb' && s.load && up / s.load > 1.25 ? 6 : RANGE.low }];
    }
    return [{ id: uid(), templateId: session.templateId, exId: s.exId, name: s.name, unit: s.unit, loadType: s.loadType,
      fromReps: s.reps, fromLoad: s.load, toReps: s.reps + add, toLoad: up > s.load ? up : null }];
  });
}

// An uncomfortable workout clears that template's suggestions. A comfortable one
// replaces only those for exercises she did in full, so a short day keeps the rest.
export function updateSuggestions(db, session) {
  const comfy = mayProgress(session), hurt = session.steps.filter(s => s.hurt).map(s => s.exId);
  const main = current(db.templates[session.templateId]).main;
  const full = session.steps.filter(s => s.log.length && s.sets === main.find(i => i.exId === s.exId)?.sets).map(s => s.exId);
  db.suggestions = [...db.suggestions.filter(x => !hurt.includes(x.exId) && (x.templateId !== session.templateId || (comfy && !full.includes(x.exId)))), ...progressionFor(db, session)];
}

export function acceptSuggestion(db, id, kind, today = ymd(new Date())) {
  const sug = db.suggestions.find(s => s.id === id);
  if (!sug) return null;
  const tpl = db.templates[sug.templateId];
  const patch = kind === 'load' ? { load: sug.toLoad, ...(sug.lowReps ? { reps: sug.lowReps } : {}) } : { reps: sug.toReps };
  const next = structuredClone(current(tpl));
  const item = next.main.find(i => i.exId === sug.exId);
  db.suggestions = db.suggestions.filter(s => s.id !== id);
  if (!item) return null;
  Object.assign(item, patch);
  const draftItem = db.drafts[sug.templateId]?.main.find(i => i.exId === sug.exId);
  if (draftItem) Object.assign(draftItem, patch);
  const what = kind === 'load' ? fmtLoad(sug.loadType, sug.toLoad) : `${sug.toReps} ${sug.unit === 'sec' ? 'sec' : 'reps'}`;
  noteChange(db, `${sug.name} up to ${what}`, today);
  return saveVersion(tpl, next, `${sug.name} up to ${what}`);
}

// Every exercise that has hurt: how often, out of the times she did it, and when last.
// `latest` is true if it hurt the most recent time.
export function painList(db) {
  const seen = new Map();
  for (const s of [...db.sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt)))
    for (const st of s.steps) {
      if (!st.log.length && !st.hurt) continue;
      const row = seen.get(st.exId) || { exId: st.exId, hurt: 0, done: 0, last: null };
      row.name = st.name; row.done++; row.latest = !!st.hurt;
      if (st.hurt) { row.hurt++; row.last = s.date; }
      seen.set(st.exId, row);
    }
  for (const a of [...db.activities].sort((x, y) => x.date.localeCompare(y.date))) {
    if (a.pain == null) continue;
    const key = `activity:${a.type}`, row = seen.get(key) || { exId: key, name: a.type, hurt: 0, done: 0, last: null };
    row.done++; row.latest = a.pain > 0;
    if (a.pain > 0) { row.hurt++; row.last = a.date; }
    seen.set(key, row);
  }
  return [...seen.values()].filter(r => r.hurt).sort((a, b) => b.last.localeCompare(a.last) || b.hurt - a.hurt);
}

// A workout done without the app. It starts as the whole plan done as written
// (`got` is what she really did) and she changes what was different.
export function startPast(db, templateId, today = new Date()) {
  let date = ymd(today); // the latest scheduled day not logged yet, else today
  for (let off = 0; off < 7; off++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - off);
    if (daysOn(db, ymd(d))[templateId].includes(d.getDay()) && !db.sessions.some(s => s.templateId === templateId && s.date === ymd(d))) { date = ymd(d); break; }
  }
  const { steps, version, walkTarget } = startSession(db, templateId, today);
  return { made: ymd(today), templateId, version, date, tookMin: null, walkMin: walkTarget, effort: null, pain: null,
    steps: steps.map(({ now, ...s }) => ({ ...s, did: true, got: { sets: s.sets, reps: s.reps, load: s.load } })) };
}
export function savePast(db, p) {
  const [y, m, d] = p.date.split('-').map(Number), noon = new Date(y, m - 1, d, 12).toISOString();
  const steps = p.steps.map(({ did, got, ...s }) => {
    const step = { ...s, log: [], hurt: !!(did && s.hurt) };
    if (did) while (step.log.length < slots({ ...s, sets: got.sets })) step.log.push({ ...nextSlot(step), reps: got.reps, load: got.load });
    return step;
  });
  const s = { id: uid(), templateId: p.templateId, version: p.version, date: p.date, startedAt: noon, endedAt: noon, byHand: true,
    tookMin: p.tookMin || null, minutes: null, steps, walkMin: p.walkMin, effort: p.effort, pain: p.pain };
  const newest = !db.sessions.some(x => x.templateId === s.templateId && x.date > s.date);
  db.sessions.push(s);
  if (newest) updateSuggestions(db, s); // an old workout says nothing about what to do next
  return s;
}

// First logged vs latest logged, best set of each session.
export function progressList(db) {
  const seen = new Map();
  for (const s of [...db.sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt)))
    for (const st of s.steps) {
      if (st.block !== 'main' || !st.log.length) continue;
      const best = [...st.log].sort((a, b) => b.load - a.load || b.reps - a.reps)[0];
      const p = { reps: best.reps, load: best.load, loadType: st.loadType, unit: st.unit };
      const row = seen.get(st.exId);
      if (row) { row.last = p; row.count++; row.name = st.name; }
      else seen.set(st.exId, { name: st.name, first: p, last: p, count: 1 });
    }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function toCsv(db) {
  const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = [['date', 'template', 'version', 'block', 'exercise', 'set', 'side', 'amount', 'unit', 'load', 'walk_minutes', 'effort', 'pain', 'this_exercise_hurt']];
  for (const s of db.sessions) {
    const tail = [s.walkMin, s.effort, s.pain];
    const head = [s.date, s.templateId, s.version];
    const sets = s.steps.flatMap(st => (st.log.length || !st.hurt ? st.log : [{ set: '', side: '', reps: 0, load: st.load }]).map(l => [...head, st.block, st.name, l.set, l.side, l.reps, st.unit, fmtLoad(st.loadType, l.load), ...tail, st.hurt ? 'yes' : 'no']));
    rows.push(...(sets.length ? sets : [[...head, 'walk', '', '', '', '', '', '', ...tail, '']]));
  }
  for (const a of db.activities) rows.push([a.date, '', '', 'activity', a.type, '', '', a.min, 'min', a.distance ? `${a.distance} mi` : '', '', a.effort, a.pain, a.pain == null ? '' : a.pain > 0 ? 'yes' : 'no']);
  for (const [d, text] of Object.entries(db.notes)) rows.push([d, '', '', 'note', text, '', '', '', '', '', '', '', '', '']);
  for (const [d, c] of Object.entries(db.checkins ?? {})) rows.push([d, '', '', 'check-in', Object.entries(c).filter(([, v]) => v != null && v !== '' && v !== false).map(([k, v]) => v === true ? k : `${k} ${v}`).join(', '), '', '', '', '', '', '', '', c.pain ?? '', '']);
  const head = rows.shift(); rows.sort((x, y) => x[0].localeCompare(y[0])); rows.unshift(head);
  return rows.map(r => r.map(q).join(',')).join('\n');
}

// Everything lives on one phone, so ask for a backup once there's something to lose,
// then every two weeks while she keeps logging.
export function backupDue(db, today = ymd(new Date())) {
  if (db.backupLater && today < db.backupLater) return false;
  const dates = [...db.sessions.map(s => s.date), ...db.activities.map(a => a.date), ...Object.keys(db.notes)];
  if (!db.lastBackup) return dates.length >= 3;
  return today >= addDays(db.lastBackup, 14) && dates.some(d => d >= db.lastBackup);
}
export function checkBackup(d) {
  const ok = d && d.schema === 1 && d.profile && Array.isArray(d.profile.limits) && Array.isArray(d.exercises) &&
    Array.isArray(d.sessions) && Array.isArray(d.suggestions) && d.drafts &&
    ['plan', 'activities'].every(k => d[k] === undefined || Array.isArray(d[k])) &&
    ['A', 'B'].every(k => d.templates?.[k]?.versions?.length &&
      d.templates[k].versions.every(v => BLOCKS.every(b => Array.isArray(v[b]) && v[b].every(i => d.exercises.some(e => e.id === i.exId)))));
  if (!ok) throw new Error('That file is not a backup from this app.');
  d.profile.weights ??= [...WEIGHTS]; // older saves had a fixed step instead
  return d;
}

/* ---------- changes suggested by the AI chat ---------- */
// The chat only ever suggests. Every change is checked here against the same rules
// as the rest of the app, and nothing is saved until she taps Apply.
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayName = d => `${WEEKDAY[dayOf(d)]} ${d.slice(5).replace('-', '/')}`;
// A strength workout can't be added as a plain activity: it would have no exercises.
const goodType = t => typeof t === 'string' && t.trim().length > 0 && t.trim().length <= 40 && !/^(strength\s+)?workout\s+[ab]\b/i.test(t.trim());
const goodMin = m => Number.isInteger(m) && m >= 1 && m <= 300;
const goodDays = a => Array.isArray(a) && new Set(a).size === a.length && a.every(d => Number.isInteger(d) && d >= 0 && d <= 6);

const DAY_LABEL = { A: 'Workout A', B: 'Workout B', cardio: 'Cardio', light: 'Easy cardio', long: 'Long walk', flex: 'Pilates or yoga', easy: 'Easy walk' };
const CHANGES = {
  week(db, c, today) {
    if (db.hike && !db.hike.ended) return null; // it would wipe out the hiking plan
    if (!goodDays(c.strength) || !Array.isArray(c.activities) || c.activities.length > 21) return null;
    if (!c.activities.every(a => goodDays([a.day]) && goodType(a.activity) && goodMin(a.minutes))) return null;
    const start = c.start === 'monday' ? addDays(weekOf(today)[0], 7) : today;
    applyWeek(db, { start, strength: c.strength, activities: c.activities.map(a => ({ day: a.day, type: a.activity.trim(), min: a.minutes })) });
    return { date: start, text: `Change every week from ${dayName(start)} on` };
  },
  add(db, c, today, ok) {
    if (!ok(c.date) || !goodType(c.activity) || !goodMin(c.minutes)) return null;
    const n = hikeWeekNo(db, c.date);
    if (n && n < WEEKS && /walk|hik/i.test(c.activity) && c.minutes > longWalks(db, today)[n].min) return null; // longer than her long walk may be
    savePlan(db, { type: c.activity.trim(), min: c.minutes, date: c.date, repeat: false }, today);
    return { date: c.date, text: `Add ${c.activity.trim()}, ${c.minutes} min, on ${dayName(c.date)}` };
  },
  skip(db, c, today, ok) {
    if (!ok(c.date)) return null;
    const i = dayItems(db, c.date, today).planned.find(x => x.id === c.id && x.status === 'planned');
    if (!i) return null;
    toggleSkip(db, c.id, c.date);
    return { date: c.date, text: `Skip ${i.kind === 'strength' ? db.templates[i.id].name : i.plan.type} on ${dayName(c.date)}` };
  },
  move(db, c, today, ok) {
    if (!ok(c.from) || !ok(c.to) || c.from === c.to || !weekOf(c.from).includes(c.to)) return null;
    if (SESSIONS.includes(c.workout)) {
      const id = hikeId(c.workout), slot = hikeWeek(db, c.from, today).find(x => hikeId(x.key) === id && x.date === c.from && !x.skipped);
      if (!slot || !moveHike(db, id, c.from, c.to, today)) return null;
      return { date: c.from, text: `Move ${slot.plan.type} from ${dayName(c.from)} to ${dayName(c.to)}` };
    }
    const slot = strengthWeek(db, c.from).find(x => x.id === c.workout && x.date === c.from && !x.session && !x.skipped);
    if (!slot || strengthWeek(db, c.to).some(x => x.date === c.to && !x.skipped) || restForHike(db, c.to)) return null;
    db.moves = db.moves.filter(m => !(m.id === slot.id && m.from === slot.from));
    if (slot.from !== c.to) db.moves.push({ id: slot.id, from: slot.from, to: c.to });
    return { date: c.from, text: `Move ${db.templates[slot.id].name} from ${dayName(c.from)} to ${dayName(c.to)}` };
  },
  day(db, c, today) { // the weekday of one hiking plan session, every week
    if (!db.hike || db.hike.ended || !Object.hasOwn(DEFAULT_DAYS, c.session) || !goodDays([c.day])) return null;
    const now = hikeDays(db, today); if (now[c.session] === c.day) return null;
    changeHike(db, { goal: db.hike.goal, days: { ...now, [c.session]: c.day } }, today);
    return { date: today, text: `${DAY_LABEL[c.session]} on ${WEEKDAY[c.day]}s, every week from now on` };
  },
  swap(db, c) {
    const t = Object.hasOwn(db.templates, c.workout) && db.templates[c.workout], to = exById(db, c.to), from = exById(db, c.from);
    if (!t || !to || !from || !isSafe(to, db.profile) || to.area === 'Mobility') return null;
    const next = structuredClone(current(t)), i = next.main.find(x => x.exId === c.from);
    if (!i || next.main.some(x => x.exId === c.to)) return null;
    Object.assign(i, { exId: to.id, load: to.load, reps: to.unit === from.unit ? i.reps : to.unit === 'sec' ? 30 : 10 });
    saveVersion(t, next, `${from.name} swapped for ${to.name} with AI`);
    return { text: `${t.name}: ${to.name} instead of ${from.name}, from now on` };
  },
};
// Applies the changes to a copy. Returns the copy, what changes in plain words, and
// how many suggestions were left out because they broke a rule.
export function tryChanges(db, changes, today = ymd(new Date())) {
  const next = structuredClone(db), lines = [], last = addDays(today, 60);
  const ok = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && ymd(parseYmd(d)) === d && d >= today && d <= last;
  let dropped = 0;
  for (const c of (Array.isArray(changes) ? changes : []).slice(0, 30)) {
    const done = c && Object.hasOwn(CHANGES, c.type) ? CHANGES[c.type](next, c, today, ok) : null;
    if (done) lines.push(done); else dropped++;
  }
  const dates = lines.map(l => l.date).filter(Boolean).sort();
  return { next, lines: lines.map(l => l.text), dropped, week: dates[0] ?? null };
}

// What the AI gets to see. No name, and notes only if she turned them on.
export function chatContext(db, { notes = false, about = false } = {}, today = ymd(new Date())) {
  const item = i => ({ id: i.plan?.id ?? i.id, what: i.kind === 'strength' ? db.templates[i.id].name : (i.plan ?? i.log).type, kind: i.kind, status: i.status ?? 'done',
    ...(i.kind === 'activity' ? { minutes: (i.log ?? i.plan).min, repeats: !!(i.plan && !i.plan.date), ...(i.plan?.hike ? { hikingSession: i.plan.hike, optional: !!i.plan.optional } : {}) } : {}) });
  const week = d => weekOf(d).map(x => { const { planned, extra } = dayItems(db, x, today); return { date: x, day: WEEKDAY[dayOf(x)], items: [...planned, ...extra].map(item) }; });
  const from = addDays(today, -28), recent = l => l.filter(x => x.date >= from).sort((a, b) => a.date.localeCompare(b.date));
  const hikeN = hikeWeekNo(db, today) ?? hikeWeekNo(db, addDays(today, 7));
  const main = v => v.main.map(i => { const e = exById(db, i.exId); return { id: e.id, name: e.name, sets: i.sets, amount: `${i.reps} ${e.unit}${e.perSide ? ' each side' : ''}`, load: fmtLoad(e.loadType, i.load), involves: e.tags }; });
  return {
    today, weekday: WEEKDAY[dayOf(today)], goals: db.profile.goals, limitations: db.profile.limits, equipment: db.profile.equipment, usualMinutes: db.profile.targetMin,
    thisWeek: week(today), nextWeek: week(addDays(today, 7)),
    workouts: ['A', 'B'].map(id => { const v = current(db.templates[id]); return { id, name: db.templates[id].name, minutes: estimateMinutes(db, v), walkAfter: v.walkMin, exercises: main(v) }; }),
    exercisesSheCanUse: db.exercises.filter(e => e.area !== 'Mobility' && isSafe(e, db.profile)).map(e => ({ id: e.id, name: e.name, area: e.area })),
    commonActivities: ACTIVITIES,
    lastFourWeeks: [
      ...recent(db.sessions).map(x => ({ date: x.date, what: db.templates[x.templateId].name, minutes: sessionMinutes(x), effort: x.effort, pain: x.pain, hurt: x.steps.filter(st => st.hurt).map(st => st.name) })),
      ...recent(db.activities).map(x => ({ date: x.date, what: x.type, minutes: x.min, miles: x.distance ?? null, effort: x.effort ?? null, pain: x.pain ?? null })),
    ].sort((a, b) => a.date.localeCompare(b.date)),
    ...(db.hike && !db.hike.ended && db.hike.goal.date >= today ? { hikingPlan: {
      hikeDate: db.hike.goal.date, daysLeft: daysUntil(today, db.hike.goal.date), trail: { km: db.hike.goal.km || null, climbMeters: db.hike.goal.gain || null, altitudeMeters: db.hike.goal.altitude || null },
      ...(hikeN ? { week: hikeN, ofWeeks: WEEKS, phase: phaseOf(hikeN).name, aim: phaseOf(hikeN).aim, easierWeek: isEasy(hikeN), longestWalkAllowed: hikeN < WEEKS ? longWalks(db, today)[hikeN].min : null } : { startsLater: true }),
      usualDays: Object.fromEntries(Object.entries(hikeDays(db, today)).map(([k, d]) => [k, WEEKDAY[d]])),
    },
    checkIns: Object.entries(db.checkins).filter(([d]) => d >= addDays(today, -7)).map(([date, c]) => ({ date, energy: c.energy ?? null, sleep: c.sleep ?? null, soreness: c.aches ?? null, pain: c.pain ?? null })) } : {}),
    recovery: { lighterWeek: lightOn(db, today), advice: recovery(db, today)?.why ?? null, nothingGoesUp: noProgress(db, today) || null },
    ...(about ? { about: Object.fromEntries(Object.entries(db.about).filter(([, v]) => v?.trim()).map(([k, v]) => [k, v.slice(0, 1500)])) } : {}),
    ...(notes ? { notes: Object.fromEntries(Object.entries(db.notes).filter(([d]) => d >= addDays(today, -14)).map(([d, t]) => [d, t.slice(0, 500)])) } : {}),
  };
}
