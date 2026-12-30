// Pure rules: no DOM and no storage, so they can be tested in Node.
import { BANDS, WEIGHTS } from './seed.js';

export const BLOCKS = ['warmup', 'main', 'cooldown'];
export const COMFORT = { maxEffort: 6, maxPain: 2 };

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const current = tpl => tpl.versions[tpl.versions.length - 1];
export const exById = (db, id) => db.exercises.find(e => e.id === id);

export const conflicts = (ex, profile) => ex.tags.filter(t => profile.limits.includes(t));
export const hasEquipment = (ex, profile) => ex.equipment === 'none' || profile.equipment.includes(ex.equipment);
export const isSafe = (ex, profile) => !ex.archived && hasEquipment(ex, profile) && !conflicts(ex, profile).length;

export function fmtLoad(type, load) {
  if (type === 'lb') return `${load} lb`;
  if (type === 'band') return BANDS[load] ?? BANDS[0];
  return 'Bodyweight';
}
// Dumbbells move to the next weight she owns, or stay put if there isn't one.
export function stepLoad(type, load, dir, weights = WEIGHTS) {
  if (type === 'lb') {
    if (dir < 0) return Math.max(0, ...weights.filter(w => w < load));
    const up = weights.filter(w => w > load);
    return up.length ? Math.min(...up) : load;
  }
  if (type === 'band') return Math.min(BANDS.length - 1, Math.max(0, load + dir));
  return 0;
}

export function newItem(ex) {
  const mobility = ex.area === 'Mobility';
  return { exId: ex.id, sets: mobility ? 1 : 3, reps: ex.unit === 'sec' ? 30 : 10, rest: mobility ? 0 : 60, load: ex.load };
}

// Warm-up, main and cool-down. The walk is separate and never counted.
export function estimateMinutes(db, ver) {
  let s = 0;
  for (const b of BLOCKS) for (const i of ver[b]) {
    const ex = exById(db, i.exId);
    if (!ex) continue;
    s += i.sets * (i.reps * (ex.unit === 'sec' ? 1 : 3.5) * (ex.perSide ? 2 : 1) + i.rest) + 20;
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
  if (goals.length === 1 && goals[0] === 'Strength') return { reps: 8, rest: 75 };
  if (goals.length === 1 && goals[0] === 'Weight loss') return { reps: 12, rest: 40 };
  return { reps: 10, rest: 60 };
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
  const over = () => estimateMinutes(db, out) > minutes;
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
export const planFor = (db, id, minutes) =>
  fitToTime(db, current(db.templates[id]), minutes, current(db.templates[id === 'A' ? 'B' : 'A']).main);

// Every save appends. Existing versions are never touched.
export function saveVersion(tpl, draft, note, now = new Date().toISOString()) {
  const { warmup, main, cooldown, walkMin } = structuredClone(draft);
  const ver = { v: current(tpl).v + 1, createdAt: now, note, warmup, main, cooldown, walkMin };
  tpl.versions.push(ver);
  return ver;
}

export function nextWorkout(db, today = new Date()) {
  for (let off = 0; off <= 7; off++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + off);
    for (const id of ['A', 'B']) {
      const done = db.sessions.some(s => s.templateId === id && s.date === ymd(d));
      if (db.profile.days[id] === d.getDay() && !done) return { id, date: d, inDays: off };
    }
  }
  return { id: 'A', date: today, inDays: 0 };
}

export function startSession(db, templateId, now = new Date(), minutes = null) {
  const ver = planFor(db, templateId, minutes);
  const steps = BLOCKS.flatMap(block => ver[block].map(i => {
    const e = exById(db, i.exId);
    return { block, exId: e.id, name: e.name, area: e.area, unit: e.unit, perSide: e.perSide, loadType: e.loadType,
      sets: i.sets, reps: i.reps, load: i.load, rest: i.rest, log: [], now: { reps: i.reps, load: i.load } };
  }));
  return { id: uid(), templateId, version: ver.v, date: ymd(now), startedAt: now.toISOString(), minutes,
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

export function progressionFor(db, session) {
  if (session.effort > COMFORT.maxEffort || session.pain > COMFORT.maxPain) return [];
  const ver = current(db.templates[session.templateId]);
  return session.steps.filter(s => s.block === 'main').flatMap(s => {
    const item = ver.main.find(i => i.exId === s.exId);
    const met = isDone(s) && s.log.every(l => l.reps >= s.reps && l.load >= s.load);
    if (!met || !item || item.reps !== s.reps || item.load !== s.load || item.sets !== s.sets) return [];
    const add = s.unit === 'sec' ? 5 : 1;
    const up = stepLoad(s.loadType, s.load, 1, db.profile.weights);
    return [{ id: uid(), templateId: session.templateId, exId: s.exId, name: s.name, unit: s.unit, loadType: s.loadType,
      fromReps: s.reps, fromLoad: s.load, toReps: s.reps + add, toLoad: up > s.load ? up : null }];
  });
}

// An uncomfortable workout clears that template's suggestions. A comfortable one
// replaces only those for exercises she did in full, so a short day keeps the rest.
export function updateSuggestions(db, session) {
  const comfy = session.effort <= COMFORT.maxEffort && session.pain <= COMFORT.maxPain;
  const main = current(db.templates[session.templateId]).main;
  const full = session.steps.filter(s => s.log.length && s.sets === main.find(i => i.exId === s.exId)?.sets).map(s => s.exId);
  db.suggestions = [...db.suggestions.filter(x => x.templateId !== session.templateId || (comfy && !full.includes(x.exId))), ...progressionFor(db, session)];
}

export function acceptSuggestion(db, id, kind) {
  const sug = db.suggestions.find(s => s.id === id);
  if (!sug) return null;
  const tpl = db.templates[sug.templateId];
  const patch = kind === 'load' ? { load: sug.toLoad } : { reps: sug.toReps };
  const next = structuredClone(current(tpl));
  const item = next.main.find(i => i.exId === sug.exId);
  db.suggestions = db.suggestions.filter(s => s.id !== id);
  if (!item) return null;
  Object.assign(item, patch);
  const draftItem = db.drafts[sug.templateId]?.main.find(i => i.exId === sug.exId);
  if (draftItem) Object.assign(draftItem, patch);
  const what = kind === 'load' ? fmtLoad(sug.loadType, sug.toLoad) : `${sug.toReps} ${sug.unit === 'sec' ? 'sec' : 'reps'}`;
  return saveVersion(tpl, next, `${sug.name} up to ${what}`);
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
  const rows = [['date', 'template', 'version', 'block', 'exercise', 'set', 'side', 'amount', 'unit', 'load', 'walk_minutes', 'effort', 'pain']];
  for (const s of db.sessions) {
    const tail = [s.walkMin, s.effort, s.pain];
    const head = [s.date, s.templateId, s.version];
    const sets = s.steps.flatMap(st => st.log.map(l => [...head, st.block, st.name, l.set, l.side, l.reps, st.unit, fmtLoad(st.loadType, l.load), ...tail]));
    rows.push(...(sets.length ? sets : [[...head, 'walk', '', '', '', '', '', '', ...tail]]));
  }
  return rows.map(r => r.map(q).join(',')).join('\n');
}

export function checkBackup(d) {
  const ok = d && d.schema === 1 && d.profile && Array.isArray(d.profile.limits) && Array.isArray(d.exercises) &&
    Array.isArray(d.sessions) && Array.isArray(d.suggestions) && d.drafts &&
    ['A', 'B'].every(k => d.templates?.[k]?.versions?.length &&
      d.templates[k].versions.every(v => BLOCKS.every(b => Array.isArray(v[b]) && v[b].every(i => d.exercises.some(e => e.id === i.exId)))));
  if (!ok) throw new Error('That file is not a backup from this app.');
  d.profile.weights ??= [...WEIGHTS]; // older saves had a fixed step instead
  return d;
}
