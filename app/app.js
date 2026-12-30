import { freshDb, AREAS, BANDS } from './seed.js';
import * as L from './logic.js';

const VERSION = 8; // keep in step with CACHE in sw.js
const KEY = 'workout-v1';
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const GOALS = ['General fitness', 'Strength', 'Weight loss'];
const BLOCK = { warmup: 'Warm-up', main: 'Main', cooldown: 'Cool-down', walk: 'Walk' };

let db, loadFailed = false;
try {
  const raw = localStorage.getItem(KEY);
  db = raw ? L.checkBackup(JSON.parse(raw)) : freshDb();
  L.correctRest(db);
} catch { loadFailed = true; db = freshDb(); }

function save() {
  if (loadFailed) return; // never overwrite data we could not read
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { toast('Could not save. Export a backup from Profile.'); }
}

/* ---------- helpers ---------- */
const amount = (n, unit) => unit === 'sec' ? `${n} sec` : `${n} reps`;
const dose = (i, e) => `${i.sets} × ${amount(i.reps, e.unit)}${e.perSide ? ' each side' : ''}`;
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const niceDate = s => parseDay(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const walkMs = a => a.walk.ms + (a.walk.since ? Date.now() - a.walk.since : 0);
const stepper = (label, value, act, attrs = '') => `<div class="step"><span>${label}</span><span class="ctl">
  <button data-act="${act}" data-dir="-1" ${attrs} aria-label="Less: ${label}">−</button><output>${esc(value)}</output>
  <button data-act="${act}" data-dir="1" ${attrs} aria-label="More: ${label}">+</button></span></div>`;
const chip = (text, on, act, attrs = '') => `<button class="chip" aria-pressed="${on}" data-act="${act}" ${attrs}>${esc(text)}</button>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');
const ptNote = `<p class="note">Limitations come from your PT. This app doesn’t replace medical advice.</p>`;

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
function openSheet(html) { const d = $('#sheet'); d.innerHTML = html; if (!d.open) d.showModal(); d.scrollTop = 0; }
const closeSheet = () => $('#sheet').close();
let onConfirm;
function ask(title, body, yes, fn, danger = true) {
  onConfirm = fn;
  openSheet(`<h2>${esc(title)}</h2><p>${esc(body)}</p><div class="stack"><button class="btn ${danger ? 'danger' : ''}" data-act="confirmYes">${esc(yes)}</button><button class="btn quiet" data-act="closeSheet">Cancel</button></div>`);
}

/* ---------- routing ---------- */
const route = () => (location.hash.slice(2) || 'today').split('/').map(decodeURIComponent);
const go = path => { if (location.hash === '#/' + path) render(true); else location.hash = '#/' + path; };
const TABS = [['today', 'Today'], ['workouts', 'Workouts'], ['history', 'History'], ['profile', 'Profile']];
const TAB_OF = { edit: 'workouts', versions: 'workouts', log: 'history', add: 'history', library: 'profile', exercise: 'profile' };

function render(top = false) {
  const [name, arg] = route();
  const f = document.activeElement, key = f?.dataset?.act && f.closest('#view') ? { ...f.dataset } : null;
  const inSession = name === 'session' && db.active;
  const view = $('#view');
  view.className = inSession ? 'session' : '';
  view.innerHTML = (loadFailed ? `<div class="note warn"><p>Your saved data could not be read, so nothing new is being saved. The old data is untouched.</p><button class="link" data-act="rawExport">Download the unreadable data</button><br><button class="link" data-act="importPick">Import a backup</button></div>` : '')
    + (screens[name] || screens.today)(arg);
  const tab = TAB_OF[name] || (screens[name] ? name : 'today');
  $('#tabs').hidden = inSession;
  $('#tabs').innerHTML = TABS.map(([id, t]) => `<button data-act="go" data-to="${id}" ${tab === id ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  if (top) scrollTo(0, 0);
  else if (key) [...view.querySelectorAll('[data-act]')].find(b => Object.keys(key).every(k => k === 'from' || b.dataset[k] === key[k]))?.focus({ preventScroll: true });
  tick();
}

/* ---------- screens ---------- */
const hurtLast = exId => L.painList(db).some(r => r.exId === exId && r.latest);
function planHtml(ver, today = false) {
  return L.BLOCKS.map(b => `<section class="block" style="--c:var(--${b})"><h3>${BLOCK[b]}</h3><ul>${ver[b].map(i => {
    const e = L.exById(db, i.exId), bad = L.conflicts(e, db.profile);
    return `<li><span>${esc(e.name)}${bad.length ? `<br><span class="bad">Conflicts: ${esc(bad.join(', '))}</span>` : ''}${today && hurtLast(i.exId) ? '<br><span class="bad">Hurt last time</span>' : ''}</span><span>${dose(i, e)}${e.loadType !== 'none' ? `<br>${L.fmtLoad(e.loadType, i.load)}` : ''}</span></li>`;
  }).join('')}</ul></section>`).join('') + `<section class="block" style="--c:var(--walk)"><h3>Walk</h3><ul><li><span>Timed walk</span><span>${ver.walkMin} min</span></li></ul></section>`;
}
const conflictCount = ver => L.BLOCKS.flatMap(b => ver[b]).filter(i => L.conflicts(L.exById(db, i.exId), db.profile).length).length;

function suggestionsHtml() {
  if (!db.suggestions.length) return '';
  return `<h2>Ready for a little more?</h2>` + db.suggestions.map(s => `<div class="card"><p><b>${esc(s.name)}</b><br><span class="soft">${esc(db.templates[s.templateId].name)}. You finished every set comfortably at ${amount(s.fromReps, s.unit)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, s.fromLoad)}` : ''}.</span></p>
    <div class="row"><button class="btn quiet" data-act="accept" data-id="${esc(s.id)}" data-kind="reps">${amount(s.toReps, s.unit)}</button>
    ${s.toLoad != null ? `<button class="btn quiet" data-act="accept" data-id="${esc(s.id)}" data-kind="load">${L.fmtLoad(s.loadType, s.toLoad)}</button>` : ''}</div>
    <button class="link" data-act="dismiss" data-id="${esc(s.id)}">Not now</button></div>`).join('');
}

const plusWalk = v => v.walkMin ? `, plus a ${v.walkMin} min walk` : '';
function paceHtml() {
  const p = L.pace(db), n = p.main.n, off = Math.round((p.main.x - 1) * 100);
  const text = n < 2
    ? `The app times your sets and learns how long workouts really take you. It needs ${n ? 'one more timed workout' : 'two timed workouts'} first. Past workouts you add count if you enter the minutes.`
    : `${Math.abs(off) < 5 ? 'Your main exercises take about as long as the app first guessed.' : `Your main exercises take about ${Math.abs(off)}% ${off > 0 ? 'longer' : 'less time'} than the app first guessed.`} Based on your last ${n} timed workouts.`;
  return `<h2>Your pace</h2><p class="soft">${text}</p><p class="soft small">For the best estimate, tap Done as you finish each set.</p>`;
}
const todayMin = () => db.today?.date === L.ymd(new Date()) ? db.today.min : null;
function timeHtml(plan, ver, min) {
  const full = L.estimateMinutes(db, plan), est = L.estimateMinutes(db, ver), changes = [];
  if (min) {
    const fewer = ver.main.filter(i => i.sets < plan.main.find(p => p.exId === i.exId)?.sets).map(i => L.exById(db, i.exId).name);
    const off = plan.main.filter(p => !ver.main.some(i => i.exId === p.exId)).map(p => L.exById(db, p.exId).name);
    if (fewer.length) changes.push(`Fewer sets: ${fewer.join(', ')}`);
    if (off.length) changes.push(`Left out: ${off.join(', ')}`);
    const added = ver.main.filter(i => !plan.main.some(p => p.exId === i.exId)).map(i => L.exById(db, i.exId).name);
    if (added.length) changes.push(`Added from your other workout: ${added.join(', ')}`);
    if (est > min) changes.push(`This is as short as it gets, about ${est} min`);
    if (min - est > 5 && !off.length && !fewer.length) changes.push(`That’s everything that fits from both workouts, about ${est} min`);
  }
  return `<div class="card time"><h2 id="tm">How long do you want to work out today?</h2><div class="chips" role="group" aria-labelledby="tm">${chip(`Full plan, ${full} min`, !min, 'time', 'data-min=""')}${[10, 15, 30, 45].map(m => chip(`${m} min`, min === m, 'time', `data-min="${m}"`)).join('')}</div>
    ${stepper('Minutes', min ?? full, 'timeStep', `data-from="${min ?? full}"`)}
    ${changes.length ? `<ul class="soft small">${changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}${min ? '<p class="soft small">Just for today. Your walk and saved plan stay the same.</p>' : ''}${L.pace(db).main.n >= 2 ? '<p class="soft small">Times are based on your recent workouts.</p>' : ''}</div>`;
}

function whatHurtHtml(a, act = 'hurt') {
  const done = a.steps.map((s, i) => ({ s, i })).filter(x => act === 'pastHurt' ? x.s.did : x.s.log.length || x.s.hurt), any = done.some(x => x.s.hurt);
  if (!done.length || !(a.pain > 0 || any)) return '';
  return `<h2 id="wh">What hurt?</h2><div class="chips" role="group" aria-labelledby="wh">${done.map(({ s, i }) => chip(s.name, !!s.hurt, act, `data-i="${i}"`)).join('')}</div>
    <p class="soft small" style="margin-top:10px">${any ? 'The app won’t suggest more for these until you do them without pain.' : 'Tap any that hurt. Leave it blank if you’re not sure.'}</p>`;
}

const scaleHtml = (from, to, val, act) => Array.from({ length: to - from + 1 }, (_, i) => i + from).map(n => `<button data-act="${act}" data-n="${n}" aria-pressed="${val === n}">${n}</button>`).join('');
const sameDay = p => db.sessions.some(s => s.date === p.date && s.templateId === p.templateId) ? `You already have ${db.templates[p.templateId].name} on this day.` : '';
let pastOpen = null;
function pastItem(s, i) {
  const open = pastOpen === i && s.did, g = s.got, at = `data-i="${i}"`;
  return `<div class="item"><header><button data-act="pastOpen" ${at} aria-expanded="${open}" ${s.did ? '' : 'disabled'}>${esc(s.name)}<small>${s.did ? `${dose(g, s)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, g.load)}` : ''}` : 'Not done'}</small></button>
    <button class="link" style="flex:none" data-act="pastDid" ${at}>${s.did ? 'Didn’t do it' : 'I did it'}</button></header>
    ${open ? stepper('Sets', g.sets, 'pastNum', `${at} data-f="sets"`) + stepper(s.unit === 'sec' ? 'Seconds' : 'Reps', g.reps, 'pastNum', `${at} data-f="reps"`) + (s.loadType === 'none' ? '' : stepper('Load', L.fmtLoad(s.loadType, g.load), 'pastNum', `${at} data-f="load"`)) : ''}</div>`;
}

const screens = {
  add() {
    const p = db.past;
    if (!p) return screens.history();
    const part = b => p.steps.some(s => s.block === b && s.did), missing = p.effort == null || p.pain == null;
    return `<button class="link" data-act="pastCancel">Cancel</button><h1>Add a past workout</h1><p class="soft">This starts as your full plan. Change anything that was different.</p>
    <h2 id="pw">Which workout?</h2><div class="chips" role="group" aria-labelledby="pw">${['A', 'B'].map(id => chip(`${db.templates[id].name}, ${DAYS[db.profile.days[id]]}`, p.templateId === id, 'pastTpl', `data-id="${id}"`)).join('')}</div>
    <label class="field"><span>Date</span><input type="date" data-change="pastDate" value="${p.date}" max="${L.ymd(new Date())}" required></label><p class="bad" id="sameDay">${esc(sameDay(p))}</p>
    <h2>What you did</h2><p class="soft small">Tap an exercise to change its sets, reps or load.</p>
    ${p.steps.map((s, i) => s.block === 'main' ? pastItem(s, i) : '').join('')}
    <div class="chips" style="margin-top:14px">${chip('Warm-up', part('warmup'), 'pastPart', 'data-b="warmup"')}${chip('Cool-down', part('cooldown'), 'pastPart', 'data-b="cooldown"')}</div>
    <h2>Time</h2><label class="field"><span>Workout minutes, without the walk</span><input type="number" inputmode="numeric" min="1" max="240" data-change="pastTook" value="${p.tookMin ?? ''}" placeholder="Leave blank if you’re not sure"></label>
    ${stepper('Walk minutes', p.walkMin, 'pastWalk')}
    <h2 id="ef">Effort</h2><div class="scale five" role="group" aria-labelledby="ef">${scaleHtml(1, 10, p.effort, 'pastEffort')}</div><div class="ends"><span>Very easy</span><span>All I had</span></div>
    <h2 id="pa">Pain</h2><div class="scale" role="group" aria-labelledby="pa">${scaleHtml(0, 10, p.pain, 'pastPain')}</div><div class="ends"><span>None</span><span>Worst</span></div>
    ${whatHurtHtml(p, 'pastHurt')}${p.pain >= L.PAIN_STOP ? '<p class="note warn">Consider telling your PT about this before your next workout.</p>' : ''}
    <p style="margin-top:22px"><button class="btn big" data-act="pastSave" ${missing ? 'disabled' : ''}>Save workout</button></p>${missing ? '<p class="soft small" style="text-align:center">Pick an effort and a pain score to save.</p>' : ''}`;
  },

  today() {
    const n = L.nextWorkout(db), tpl = db.templates[n.id], plan = L.current(tpl), min = todayMin(), ver = L.planFor(db, n.id, min), other = n.id === 'A' ? 'B' : 'A';
    const when = n.inDays === 0 ? 'Today' : n.inDays === 1 ? 'Tomorrow' : n.date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const bad = conflictCount(ver), a = db.active;
    return `<p class="soft">${when}</p><h1>${esc(tpl.name)}</h1><p class="soft">About ${L.estimateMinutes(db, ver)} min${plusWalk(ver)}</p>
    ${a ? `<div class="note"><p>You have ${esc(db.templates[a.templateId].name)} in progress from ${niceDate(a.date)}.</p></div><button class="btn big" data-act="go" data-to="session">Resume</button>`
      : `${bad ? `<div class="note warn"><p>${bad} ${bad === 1 ? 'exercise conflicts' : 'exercises conflict'} with your limitation tags.</p><button class="link" data-act="go" data-to="edit/${n.id}">Choose swaps</button></div>` : ''}
      ${timeHtml(plan, ver, min)}<button class="btn big" data-act="start" data-id="${n.id}">Start</button>`}
    ${suggestionsHtml()}
    <h2>What’s in it</h2>${planHtml(ver, true)}
    ${a ? '' : `<p style="margin-top:24px"><button class="btn quiet" data-act="start" data-id="${other}">Start ${esc(db.templates[other].name)} instead</button></p>`}`;
  },

  session() {
    const a = db.active;
    if (!a) return screens.today();
    const groups = [...L.BLOCKS.map(b => a.steps.filter(s => s.block === b)).map((ss, i) => ({
      c: L.BLOCKS[i], n: ss.length, p: ss.length ? ss.reduce((t, s) => t + Math.min(1, s.log.length / L.slots(s)), 0) / ss.length : 0 })),
      { c: 'walk', n: 2, p: Math.min(1, walkMs(a) / (Math.max(1, a.walkTarget) * 60000)) }];
    const band = `<div class="band" aria-hidden="true">${groups.filter(g => g.n).map(g => `<i style="--n:${g.n};--c:var(--${g.c});--p:${g.p * 100}%"></i>`).join('')}</div>`;
    const top = label => `<div class="top"><button class="link" data-act="go" data-to="today">Close</button><span class="where">${label}</span><button class="link" data-act="endEarly">End</button></div>${band}`;
    const back = `<button class="btn quiet" data-act="stepBy" data-dir="-1" ${a.i === 0 ? 'disabled' : ''}>Back</button>`;

    if (a.i < a.steps.length) {
      const s = a.steps[a.i], done = L.isDone(s), slot = L.nextSlot(s), c = `--c:var(--${s.block})`;
      const next = a.steps[a.i + 1]?.name ?? 'Walk';
      return `${top(`${BLOCK[s.block]}, ${a.i + 1} of ${a.steps.length}`)}
      <h1>${esc(s.name)}</h1><p class="soft">Goal: ${dose(s, s)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, s.load)}` : ''}</p>
      <p class="count">${done ? 'All sets done' : `Set ${slot.set} of ${s.sets}${slot.side ? `, ${slot.side.toLowerCase()} side` : ''}`}</p>
      ${hurtLast(s.exId) && !s.hurt ? '<p class="note warn">This hurt last time. Skip it if it hurts again.</p>' : ''}
      <div class="dots" style="${c}" aria-hidden="true">${Array.from({ length: L.slots(s) }, (_, i) => `<i class="${i < s.log.length ? 'on' : ''}"></i>`).join('')}</div>
      ${a.timer ? `<div class="timer"><div>${a.timer.kind === 'rest' ? 'Rest' : 'Hold'}</div><div class="clock" data-clock="timer"></div><button class="link" data-act="skipTimer">${a.timer.kind === 'rest' ? 'Skip rest' : 'Stop'}</button></div>` : ''}
      ${done ? '' : stepper(s.unit === 'sec' ? 'Seconds' : 'Reps', s.now.reps, 'nowReps') + (s.loadType === 'none' ? '' : stepper('Load', L.fmtLoad(s.loadType, s.now.load), 'nowLoad'))
        + (s.unit === 'sec' && !a.timer ? `<button class="btn quiet" data-act="hold">Start ${s.now.reps} sec timer</button>` : '')}
      <div class="grow"></div><div class="stack" style="margin-top:18px">
      ${done ? `<button class="btn big" data-act="stepBy" data-dir="1">Next: ${esc(next)}</button>` : `<button class="btn big" data-act="setDone">Done</button>`}
      <div class="row">${s.log.length ? `<button class="btn quiet" data-act="undoSet">Undo last set</button>` : ''}<button class="btn ${s.hurt ? 'danger' : 'quiet'}" data-act="hurt" data-i="${a.i}" aria-pressed="${!!s.hurt}">${s.hurt ? 'Marked: hurts' : 'This hurts'}</button></div>
      <div class="row">${back}${done ? '' : `<button class="btn quiet" data-act="stepBy" data-dir="1">Skip</button>`}</div></div>`;
    }
    if (a.i === a.steps.length) {
      const on = !!a.walk.since;
      return `${top('Walk')}<h1>Walk</h1><p class="soft">Goal: ${a.walkTarget} min</p><div class="clock huge" data-clock="walk"></div>
      <button class="btn big ${on ? 'quiet' : ''}" data-act="walkToggle">${on ? 'Pause' : walkMs(a) ? 'Continue' : 'Start walk'}</button>
      ${stepper('Minutes', Math.round(walkMs(a) / 60000), 'walkAdj')}<p class="soft small">Walked without the timer? Set the minutes here.</p>
      <div class="grow"></div><div class="row">${back}<button class="btn" data-act="stepBy" data-dir="1">${walkMs(a) ? 'Finish walk' : 'Skip walk'}</button></div>`;
    }
    const scale = (from, to, val, act) => Array.from({ length: to - from + 1 }, (_, i) => i + from).map(n => `<button data-act="${act}" data-n="${n}" aria-pressed="${val === n}">${n}</button>`).join('');
    return `${top('Finish')}<h1>How did it go?</h1>
      <h2 id="ef">Effort</h2><div class="scale five" role="group" aria-labelledby="ef">${scale(1, 10, a.effort, 'effort')}</div><div class="ends"><span>Very easy</span><span>All I had</span></div>
      <h2 id="pa">Pain</h2><div class="scale" role="group" aria-labelledby="pa">${scale(0, 10, a.pain, 'pain')}</div><div class="ends"><span>None</span><span>Worst</span></div>
      ${whatHurtHtml(a)}
      ${a.pain >= L.PAIN_STOP ? `<p class="note warn">Consider telling your PT about this before your next workout.</p>` : ''}
      <div class="grow"></div><div class="stack" style="margin-top:22px"><button class="btn big" data-act="finish" ${a.effort == null || a.pain == null ? 'disabled' : ''}>Save workout</button>
      ${a.effort == null || a.pain == null ? '<p class="soft small" style="text-align:center">Pick an effort and a pain score to save.</p>' : ''}${back}</div>`;
  },

  workouts() {
    return `<h1>Workouts</h1><p class="soft">Every change is saved as a new version. The original is always kept.</p><div class="stack">${['A', 'B'].map(id => {
      const t = db.templates[id], v = L.current(t), bad = conflictCount(v);
      return `<div class="card"><h2 style="margin:0">${esc(t.name)}</h2><p class="soft">${DAYS[db.profile.days[id]]}, about ${L.estimateMinutes(db, v)} min${plusWalk(v)}, version ${v.v}</p>
      <p>${v.main.map(i => esc(L.exById(db, i.exId).name)).join(', ')}</p>${bad ? `<p class="bad">${bad} to swap</p>` : ''}${db.drafts[id] ? '<p class="bad">Unsaved changes</p>' : ''}
      <div class="row"><button class="btn" data-act="go" data-to="edit/${id}">Edit</button><button class="btn quiet" data-act="go" data-to="versions/${id}">Versions</button></div></div>`;
    }).join('')}</div>`;
  },

  edit(id) {
    const t = db.templates[id]; if (!t) return screens.workouts();
    const d = db.drafts[id] || L.current(t), dirty = !!db.drafts[id];
    return `<button class="link" data-act="go" data-to="workouts">Back</button><h1>Edit ${esc(t.name)}</h1><p class="soft">About ${L.estimateMinutes(db, d)} min${plusWalk(d)}. Your usual length is ${db.profile.targetMin} min.</p>
    <button class="btn quiet" data-act="generate" data-id="${id}">Generate a new main block</button>
    ${L.BLOCKS.map(b => `<section class="block" style="--c:var(--${b})"><h3>${BLOCK[b]}</h3>${b === 'main' ? '' : '<p class="soft small">Always included.</p>'}${d[b].map((i, n) => itemHtml(d, id, b, i, n)).join('')}
      <button class="link" data-act="pick" data-id="${id}" data-b="${b}">Add exercise</button></section>`).join('')}
    <section class="block" style="--c:var(--walk)"><h3>Walk</h3>${stepper('Minutes', d.walkMin, 'editWalk', `data-id="${id}"`)}</section>
    ${dirty ? `<div class="savebar row"><button class="btn quiet" data-act="discard" data-id="${id}">Discard</button><button class="btn" data-act="saveDraft" data-id="${id}">Save version ${L.current(t).v + 1}</button></div>` : ''}`;
  },

  versions(id) {
    const t = db.templates[id]; if (!t) return screens.workouts();
    return `<button class="link" data-act="go" data-to="workouts">Back</button><h1>${esc(t.name)} versions</h1><div class="stack" style="margin-top:16px">${[...t.versions].reverse().map((v, n) => `<details class="card"><summary><b>Version ${v.v}</b>${n === 0 ? ' (in use)' : ''}<br><span class="soft small">${esc(v.note)}, ${niceDate(L.ymd(new Date(v.createdAt)))}</span></summary>${planHtml(v)}
      ${n ? `<p style="margin:16px 0 0"><button class="btn quiet" data-act="restore" data-id="${id}" data-v="${v.v}">Use this version</button></p>` : ''}</details>`).join('')}</div>`;
  },

  history() {
    const ss = [...db.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt)), prog = L.progressList(db), pains = L.painList(db);
    const pt = p => `${amount(p.reps, p.unit)}${p.loadType !== 'none' ? `, ${L.fmtLoad(p.loadType, p.load)}` : ''}`;
    if (!ss.length) return `<h1>History</h1><p class="soft">Finished workouts will show up here with your pain scores and progress.</p><div class="stack"><button class="btn" data-act="go" data-to="today">Go to today’s workout</button><button class="btn quiet" data-act="pastStart">Add a past workout</button></div>`;
    return `<h1>History</h1><p style="margin-top:14px"><button class="btn quiet" data-act="pastStart">Add a past workout</button></p><h2>Workouts</h2><ul class="list">${ss.map(s => `<li><button data-act="go" data-to="log/${esc(s.id)}"><span><b>${niceDate(s.date)}</b><small>${esc(db.templates[s.templateId].name)}, ${s.walkMin} min walk</small></span><span class="end">Pain ${s.pain}<br>Effort ${s.effort}</span></button></li>`).join('')}</ul>
    ${pains.length ? `<h2>Pain by exercise</h2><p class="soft small">Worth showing your PT.</p><ul class="list">${pains.map(r => `<li><div><span><b>${esc(r.name)}</b><small>Last hurt ${niceDate(r.last)}</small></span><span class="end">Hurt ${r.hurt} of ${r.done} ${r.done === 1 ? 'time' : 'times'}${r.latest ? '' : '<br>Fine last time'}</span></div></li>`).join('')}</ul>` : ''}
    ${prog.length ? `<h2>Progress</h2><p class="soft small">Your best set, first time and latest.</p><ul class="list">${prog.map(p => `<li><div><span><b>${esc(p.name)}</b><small>${p.count} ${p.count === 1 ? 'workout' : 'workouts'}</small></span><span class="end">${p.count > 1 ? `${pt(p.first)}<br><b style="color:var(--ink)">${pt(p.last)}</b>` : pt(p.last)}</span></div></li>`).join('')}</ul>` : ''}`;
  },

  log(id) {
    const s = db.sessions.find(x => x.id === id); if (!s) return screens.history();
    const t = L.timing(s), took = t && Math.round((t.main.real + t.fixed.real) / 60);
    return `<button class="link" data-act="go" data-to="history">Back</button><h1>${niceDate(s.date)}</h1><p class="soft">${esc(db.templates[s.templateId].name)}, version ${s.version}${s.minutes ? `, fitted to ${s.minutes} min` : ''}${s.byHand ? ', added by hand' : ''}</p>
    <ul class="list"><li><div><span>Pain</span><b>${s.pain} of 10</b></div></li><li><div><span>Effort</span><b>${s.effort} of 10</b></div></li>${took ? `<li><div><span>Workout time</span><b>${took} min</b></div></li>` : ''}<li><div><span>Walk</span><b>${s.walkMin} min</b></div></li></ul>
    ${L.BLOCKS.map(b => `<section class="block" style="--c:var(--${b})"><h3>${BLOCK[b]}</h3><ul>${s.steps.filter(x => x.block === b).map(x => `<li><span>${esc(x.name)}${x.hurt ? '<br><span class="bad">Hurt</span>' : ''}</span><span>${x.log.length ? x.log.map(l => `${l.side ? `${l.set} ${l.side.toLowerCase()}: ` : ''}${amount(l.reps, x.unit)}${x.loadType !== 'none' ? `, ${L.fmtLoad(x.loadType, l.load)}` : ''}`).join('<br>') : 'Skipped'}</span></li>`).join('')}</ul></section>`).join('')}
    <p style="margin-top:26px"><button class="btn danger" data-act="deleteLog" data-id="${esc(s.id)}">Delete this workout</button></p>`;
  },

  profile() {
    const p = db.profile;
    return `<h1>Profile</h1>
    <h2>Limitations</h2><p class="soft">Turn on the ones your PT set. Exercises that conflict are left out of generated workouts and flagged in yours.</p>
    <div class="chips">${p.tagList.map(t => chip(t, p.limits.includes(t), 'limit', `data-t="${esc(t)}"`)).join('')}<button class="chip" data-act="addTag">Add another</button></div>${ptNote}
    <h2>Goals</h2><div class="chips">${GOALS.map(g => chip(g, p.goals.includes(g), 'goal', `data-t="${g}"`)).join('')}</div>
    <h2>Equipment</h2><div class="chips">${chip('Bands', p.equipment.includes('bands'), 'equip', 'data-t="bands"')}${chip('Dumbbells', p.equipment.includes('dumbbells'), 'equip', 'data-t="dumbbells"')}</div>
    <h2>Weekly schedule</h2><div class="card">${['A', 'B'].map(id => `<label class="field" style="margin-top:0"><span>${esc(db.templates[id].name)}</span><select data-change="day" data-id="${id}">${options(DAYS.map((d, i) => [i, d]), p.days[id])}</select></label>`).join('')}
    ${stepper('Usual length', `${p.targetMin} min`, 'target')}<p class="soft small" style="margin:0">Without the walk. Used when the app generates a workout.</p></div>
    ${paceHtml()}
    <h2>Dumbbells</h2><p class="soft">Load changes move between these weights.</p><div class="chips">${p.weights.map(w => `<button class="chip" data-act="dropWeight" data-w="${esc(w)}" aria-label="Remove ${esc(w)} lb">${esc(w)} lb ×</button>`).join('')}<button class="chip" data-act="addWeight">Add a weight</button></div>
    <h2>Exercises</h2><button class="btn quiet" data-act="go" data-to="library">Open exercise library</button>
    <h2>Your data</h2><p class="soft">Everything stays on this phone. Export a backup now and then, because deleting the app deletes its data.</p>
    <div class="stack"><button class="btn quiet" data-act="exportJson">Export backup</button><button class="btn quiet" data-act="exportCsv">Export workouts as a spreadsheet</button><button class="btn quiet" data-act="importPick">Import backup</button></div><p class="soft small" style="margin-top:24px">App version ${VERSION}. Updates install by themselves when you’re online.</p>`;
  },

  library() {
    return `<button class="link" data-act="go" data-to="profile">Back</button><h1>Exercises</h1><p><button class="btn" data-act="go" data-to="exercise/new">New exercise</button></p>${AREAS.map(ar => {
      const list = db.exercises.filter(e => e.area === ar && !e.archived);
      return list.length ? `<h2>${ar}</h2><ul class="list">${list.map(e => `<li><button data-act="go" data-to="exercise/${esc(e.id)}"><span><b>${esc(e.name)}</b>${e.tags.length ? `<small>${esc(e.tags.join(', '))}</small>` : ''}</span><span class="end">${L.fmtLoad(e.loadType, e.load)}</span></button></li>`).join('')}</ul>` : '';
    }).join('')}`;
  },

  exercise(id) {
    const e = id === 'new' ? { id: 'new', name: '', area: 'Glutes', loadType: 'lb', load: 5, tags: [], unit: 'reps', perSide: false } : L.exById(db, id);
    if (!e) return screens.library();
    return `<button class="link" data-act="go" data-to="library">Back</button><h1>${id === 'new' ? 'New exercise' : esc(e.name)}</h1>
    <form id="exForm" data-id="${esc(e.id)}"><label class="field"><span>Name</span><input name="name" value="${esc(e.name)}" required maxlength="60" autocomplete="off"></label>
    <label class="field"><span>Target area</span><select name="area">${options(AREAS.map(a => [a, a]), e.area)}</select></label>
    <label class="field"><span>Equipment</span><select name="loadType">${options([['none', 'Bodyweight'], ['lb', 'Dumbbells'], ['band', 'Band']], e.loadType)}</select></label>
    <label class="field" data-for="lb"><span>Default load in pounds</span><input name="lb" type="number" inputmode="decimal" min="0" max="500" step="any" value="${e.loadType === 'lb' ? e.load : 5}"></label>
    <label class="field" data-for="band"><span>Default band</span><select name="band">${options(BANDS.map((b, i) => [i, b]), e.loadType === 'band' ? e.load : 1)}</select></label>
    <label class="field"><span>Counted in</span><select name="unit">${options([['reps', 'Reps'], ['sec', 'Seconds']], e.unit)}</select></label>
    <label class="field"><span>Sides</span><select name="perSide">${options([['', 'Both together'], ['1', 'One side at a time']], e.perSide ? '1' : '')}</select></label>
    <h2>What it involves</h2><p class="soft">If one of these is on in your profile, this exercise counts as a conflict.</p><div class="chips">${db.profile.tagList.map(t => chip(t, e.tags.includes(t), 'exTag', `type="button" data-t="${esc(t)}"`)).join('')}</div>
    <p style="margin-top:24px"><button class="btn">Save exercise</button></p></form>
    ${id === 'new' ? '' : `<button class="btn danger" data-act="archive" data-id="${esc(e.id)}">Remove from library</button>`}`;
  },
};

let openItem = null;
function itemHtml(d, id, b, i, n) {
  const e = L.exById(db, i.exId), bad = L.conflicts(e, db.profile), key = `${id}-${b}-${i.exId}`, open = openItem === key;
  const at = `data-id="${id}" data-b="${b}" data-n="${n}"`;
  const alts = bad.length ? L.swapOptions(db, i.exId, d[b].map(x => x.exId)).slice(0, 3) : [];
  return `<div class="item"><header><button data-act="openItem" data-key="${esc(key)}" aria-expanded="${open}">${esc(e.name)}<small>${dose(i, e)}${e.loadType !== 'none' ? `, ${L.fmtLoad(e.loadType, i.load)}` : ''}</small></button>
    <button class="link" style="flex:none" data-act="openItem" data-key="${esc(key)}" tabindex="-1" aria-hidden="true">${open ? 'Close' : 'Change'}</button></header>
    ${bad.length ? `<div class="note warn"><p>Conflicts with: ${esc(bad.join(', '))}. ${alts.length ? 'Swap it for:' : 'Nothing in the library is a safe swap.'}</p><div class="chips">${alts.map(x => `<button class="chip" style="color:var(--ink)" data-act="swapTo" ${at} data-ex="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div></div>` : ''}
    ${open ? stepper('Sets', i.sets, 'editNum', `${at} data-f="sets"`) + stepper(e.unit === 'sec' ? 'Seconds' : 'Reps', i.reps, 'editNum', `${at} data-f="reps"`)
      + (e.loadType === 'none' ? '' : stepper('Load', L.fmtLoad(e.loadType, i.load), 'editNum', `${at} data-f="load"`)) + stepper('Rest', `${i.rest} sec`, 'editNum', `${at} data-f="rest"`)
      + `<div class="moves"><button class="btn quiet" data-act="move" data-dir="-1" ${at} ${n === 0 ? 'disabled' : ''}>Up</button><button class="btn quiet" data-act="move" data-dir="1" ${at} ${n === d[b].length - 1 ? 'disabled' : ''}>Down</button><button class="btn quiet" data-act="pick" ${at}>Swap</button><button class="btn danger" data-act="removeItem" ${at} ${d[b].length === 1 ? 'disabled' : ''}>Remove</button></div>` : ''}</div>`;
}

/* ---------- actions ---------- */
const draft = id => (db.drafts[id] ||= structuredClone(L.current(db.templates[id])));
const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
let audio, lock;
function wake() {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  if (!lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { lock = l; l.addEventListener('release', () => lock = null); }).catch(() => {});
}
function chime() {
  navigator.vibrate?.([150, 80, 150]);
  if (!audio) return;
  [0, .22].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 740 + t * 1000; g.gain.setValueAtTime(.18, audio.currentTime + t); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + t + .2); o.connect(g).connect(audio.destination); o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .2); });
}
async function share(name, type, text) {
  const file = new File([text], name, { type });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const pauseWalk = a => { a.walk = { ms: walkMs(a), since: null }; };

const quiet = new Set(['go', 'closeSheet', 'confirmYes', 'exportJson', 'exportCsv', 'rawExport', 'importPick', 'addTag', 'addWeight', 'pick', 'exTag']);
const actions = {
  go: d => { if (d.to === 'session') wake(); go(d.to); },
  closeSheet,
  confirmYes() { closeSheet(); onConfirm(); save(); render(); },
  time(d) { db.today = { date: L.ymd(new Date()), min: +d.min || null }; },
  timeStep(d) { const n = +d.from, up = +d.dir > 0; db.today = { date: L.ymd(new Date()), min: clamp((up ? Math.floor(n / 5) + 1 : Math.ceil(n / 5) - 1) * 5, 10, 60) }; },
  start(d) { wake(); if (!db.active) db.active = L.startSession(db, d.id, new Date(), todayMin()); go('session'); },

  nowReps(d) { const s = db.active.steps[db.active.i]; s.now.reps = clamp(s.now.reps + d.dir * (s.unit === 'sec' ? 5 : 1), s.unit === 'sec' ? 5 : 0, 600); },
  nowLoad(d) { const s = db.active.steps[db.active.i]; s.now.load = L.stepLoad(s.loadType, s.now.load, +d.dir, db.profile.weights); },
  setDone() {
    wake();
    const a = db.active, s = a.steps[a.i], slot = L.nextSlot(s);
    s.log.push({ ...slot, reps: s.now.reps, load: s.now.load, at: Date.now() });
    const restNow = s.rest && slot.side !== 'Left' && !L.isDone(s);
    a.timer = restNow ? { kind: 'rest', endsAt: Date.now() + s.rest * 1000 } : null;
  },
  undoSet() { const a = db.active; a.steps[a.i].log.pop(); a.timer = null; },
  hold() { wake(); const a = db.active; a.timer = { kind: 'hold', endsAt: Date.now() + a.steps[a.i].now.reps * 1000 }; },
  skipTimer() { db.active.timer = null; },
  stepBy(d) { const a = db.active; if (a.i === a.steps.length) pauseWalk(a); a.i = clamp(a.i + +d.dir, 0, a.steps.length + 1); a.timer = null; scrollTo(0, 0); },
  walkToggle() { wake(); const a = db.active; if (a.walk.since) pauseWalk(a); else a.walk.since = Date.now(); },
  walkAdj(d) { const a = db.active, on = a.walk.since; a.walk = { ms: Math.max(0, Math.round(walkMs(a) / 60000) + +d.dir) * 60000, since: on ? Date.now() : null }; },
  effort: d => { db.active.effort = +d.n; },
  pain: d => { db.active.pain = +d.n; },
  hurt(d) { const s = db.active.steps[d.i]; s.hurt = !s.hurt; },
  pastStart() { const today = L.ymd(new Date()); if (db.past?.made !== today) db.past = L.startPast(db, L.nextWorkout(db).id === 'A' ? 'B' : 'A'); pastOpen = null; go('add'); },
  pastTpl(d) { if (db.past.templateId !== d.id) { const { walkMin, tookMin, effort, pain } = db.past; db.past = { ...L.startPast(db, d.id), tookMin, effort, pain }; pastOpen = null; } },
  pastOpen(d) { pastOpen = pastOpen === +d.i ? null : +d.i; },
  pastDid(d) { const s = db.past.steps[d.i]; s.did = !s.did; if (!s.did) s.hurt = false; },
  pastPart(d) { const ss = db.past.steps.filter(s => s.block === d.b), on = !ss.some(s => s.did); ss.forEach(s => { s.did = on; if (!on) s.hurt = false; }); },
  pastNum(d) {
    const s = db.past.steps[d.i], g = s.got, dir = +d.dir;
    if (d.f === 'sets') g.sets = clamp(g.sets + dir, 1, 10);
    if (d.f === 'reps') g.reps = s.unit === 'sec' ? clamp(g.reps + dir * 5, 5, 600) : clamp(g.reps + dir, 1, 100);
    if (d.f === 'load') g.load = L.stepLoad(s.loadType, g.load, dir, db.profile.weights);
  },
  pastWalk: d => { db.past.walkMin = clamp(db.past.walkMin + +d.dir, 0, 240); },
  pastEffort: d => { db.past.effort = +d.n; },
  pastPain: d => { db.past.pain = +d.n; },
  pastHurt(d) { const s = db.past.steps[d.i]; s.hurt = !s.hurt; },
  pastCancel() { db.past = null; go('history'); },
  pastSave() {
    const p = db.past;
    if (!p.date || p.date > L.ymd(new Date())) return toast('Pick a date that isn’t in the future');
    if (!p.steps.some(s => s.did)) return toast('Mark at least one thing you did');
    L.savePast(db, p); db.past = null; toast('Workout added'); go('history');
  },
  endEarly() {
    openSheet(`<h2>End this workout?</h2><p>You can save what you’ve done so far, or throw it away.</p><div class="stack"><button class="btn" data-act="toFinish">Rate and save</button><button class="btn danger" data-act="dropSession">Throw it away</button><button class="btn quiet" data-act="closeSheet">Keep going</button></div>`);
  },
  toFinish() { closeSheet(); const a = db.active; pauseWalk(a); a.timer = null; a.i = a.steps.length + 1; },
  dropSession() { closeSheet(); db.active = null; lock?.release(); go('today'); },
  finish() {
    const a = db.active;
    const s = { id: a.id, templateId: a.templateId, version: a.version, date: a.date, startedAt: a.startedAt, endedAt: new Date().toISOString(), minutes: a.minutes ?? null,
      steps: a.steps.map(({ now, ...rest }) => rest), walkMin: Math.round(walkMs(a) / 60000), effort: a.effort, pain: a.pain };
    db.sessions.push(s);
    L.updateSuggestions(db, s);
    db.active = null; lock?.release(); toast('Workout saved'); go(db.suggestions.length ? 'today' : 'history');
  },
  accept(d) { const v = L.acceptSuggestion(db, d.id, d.kind); toast(v ? `${v.note}. Saved as version ${v.v}.` : 'That exercise is no longer in the workout.'); },
  dismiss(d) { db.suggestions = db.suggestions.filter(s => s.id !== d.id); },

  openItem(d) { openItem = openItem === d.key ? null : d.key; },
  editNum(d) {
    const i = draft(d.id)[d.b][d.n], e = L.exById(db, i.exId), dir = +d.dir;
    if (d.f === 'load') i.load = L.stepLoad(e.loadType, i.load, dir, db.profile.weights);
    if (d.f === 'sets') i.sets = clamp(i.sets + dir, 1, 10);
    if (d.f === 'reps') i.reps = e.unit === 'sec' ? clamp(i.reps + dir * 5, 5, 600) : clamp(i.reps + dir, 1, 100);
    if (d.f === 'rest') i.rest = clamp(i.rest + dir * 5, 0, 300);
  },
  editWalk(d) { const x = draft(d.id); x.walkMin = clamp(x.walkMin + +d.dir, 0, 120); },
  move(d) { const l = draft(d.id)[d.b], n = +d.n, m = n + +d.dir; [l[n], l[m]] = [l[m], l[n]]; },
  removeItem(d) { draft(d.id)[d.b].splice(d.n, 1); },
  pick(d) {
    const cur = db.drafts[d.id] || L.current(db.templates[d.id]), used = cur[d.b].map(i => i.exId), swap = d.n != null;
    const from = swap ? L.exById(db, used[d.n]) : null, mob = d.b !== 'main';
    const list = db.exercises.filter(e => !e.archived && !used.includes(e.id) && L.hasEquipment(e, db.profile));
    const safe = list.filter(e => !L.conflicts(e, db.profile).length), out = list.filter(e => L.conflicts(e, db.profile).length);
    const first = e => swap ? e.area === from.area : mob ? e.area === 'Mobility' : false;
    const li = e => `<li><button data-act="${swap ? 'swapTo' : 'addEx'}" data-id="${d.id}" data-b="${d.b}" ${swap ? `data-n="${d.n}"` : ''} data-ex="${esc(e.id)}"><span><b>${esc(e.name)}</b><small>${e.area}${L.conflicts(e, db.profile).length ? `. Conflicts: ${esc(L.conflicts(e, db.profile).join(', '))}` : ''}</small></span><span class="end">${L.fmtLoad(e.loadType, e.load)}</span></button></li>`;
    const sec = (t, l) => l.length ? `<h2 style="font-size:18px;margin-top:20px">${t}</h2><ul class="list">${l.map(li).join('')}</ul>` : '';
    openSheet(`<h2>${swap ? `Swap ${esc(from.name)}` : 'Add an exercise'}</h2>${sec(swap ? 'Same target area' : 'Suggested', safe.filter(first))}${sec(safe.some(first) ? 'Everything else' : 'Exercises', safe.filter(e => !first(e)))}${sec('Conflicts with your limitations', out)}<p style="margin-top:16px"><button class="btn quiet" data-act="closeSheet">Cancel</button></p>`);
  },
  swapTo(d) {
    const l = draft(d.id)[d.b], old = l[d.n], from = L.exById(db, old.exId), to = L.exById(db, d.ex), fresh = L.newItem(to);
    l[d.n] = { ...fresh, sets: old.sets, rest: old.rest, reps: from.unit === to.unit ? old.reps : fresh.reps };
    closeSheet();
  },
  addEx(d) { draft(d.id)[d.b].push(L.newItem(L.exById(db, d.ex))); closeSheet(); },
  generate(d) { const cur = draft(d.id); db.drafts[d.id] = L.generateRoutine(db, cur); toast('New main block ready. Check it, then save.'); },
  discard(d) { delete db.drafts[d.id]; toast('Changes discarded'); },
  saveDraft(d) { const v = L.saveVersion(db.templates[d.id], db.drafts[d.id], 'Edited'); delete db.drafts[d.id]; db.suggestions = db.suggestions.filter(s => s.templateId !== d.id || v.main.some(i => i.exId === s.exId && i.reps === s.fromReps && i.load === s.fromLoad)); openItem = null; toast(`Saved as version ${v.v}`); go('workouts'); },
  restore(d) { const t = db.templates[d.id]; const v = L.saveVersion(t, t.versions.find(x => x.v === +d.v), `Restored version ${d.v}`); delete db.drafts[d.id]; db.suggestions = db.suggestions.filter(s => s.templateId !== d.id); toast(`Now using version ${v.v}, a copy of version ${d.v}`); go('workouts'); },
  deleteLog(d) { ask('Delete this workout?', 'Its sets, pain score and walk will be gone for good.', 'Delete', () => { db.sessions = db.sessions.filter(s => s.id !== d.id); go('history'); }); },

  limit: d => toggle(db.profile.limits, d.t),
  goal: d => toggle(db.profile.goals, d.t),
  equip: d => toggle(db.profile.equipment, d.t),
  target: d => { db.profile.targetMin = clamp(db.profile.targetMin + d.dir * 5, 15, 120); },
  dropWeight: d => { db.profile.weights = db.profile.weights.filter(w => w !== +d.w); },
  addWeight() { openSheet(`<h2>Add a dumbbell</h2><form id="weightForm"><label class="field"><span>Weight in pounds</span><input name="w" type="number" inputmode="decimal" min="0.5" max="500" step="any" required></label><div class="stack"><button class="btn">Add</button><button type="button" class="btn quiet" data-act="closeSheet">Cancel</button></div></form>`); },
  addTag() { openSheet(`<h2>Add a limitation</h2><form id="tagForm"><label class="field"><span>Name</span><input name="tag" required maxlength="40" autocomplete="off"></label><p class="soft">Then open the exercise library and mark which exercises involve it.</p><div class="stack"><button class="btn">Add</button><button type="button" class="btn quiet" data-act="closeSheet">Cancel</button></div></form>`); },
  exTag: (d, el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true'),
  archive(d) {
    const used = ['A', 'B'].some(t => [L.current(db.templates[t]), db.drafts[t]].some(v => v && L.BLOCKS.some(b => v[b].some(i => i.exId === d.id))));
    if (used) return toast('It’s in one of your workouts. Swap it out first.');
    ask('Remove this exercise?', 'It won’t be offered any more. Past workouts keep it.', 'Remove', () => { L.exById(db, d.id).archived = true; go('library'); });
  },

  exportJson: () => share(`workout-backup-${L.ymd(new Date())}.json`, 'application/json', JSON.stringify(db)),
  exportCsv: () => db.sessions.length ? share(`workouts-${L.ymd(new Date())}.csv`, 'text/csv', L.toCsv(db)) : toast('No finished workouts to export yet'),
  rawExport: () => share('workout-unreadable.json', 'application/json', localStorage.getItem(KEY) || ''),
  importPick: () => $('#importFile').click(),
};

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act;
  actions[act]({ ...el.dataset }, el);
  if (!quiet.has(act)) { save(); render(); }
});
document.addEventListener('change', ev => {
  const c = ev.target.dataset.change;
  // No redraw here: it would close the phone's date picker.
  if (c === 'pastDate') { db.past.date = ev.target.value; $('#sameDay').textContent = sameDay(db.past); }
  if (c === 'pastTook') { const n = Math.round(Number(ev.target.value)); db.past.tookMin = n > 0 ? Math.min(n, 240) : null; }
  if (c === 'day') db.profile.days[ev.target.dataset.id] = +ev.target.value;
  if (c) save();
  if (ev.target.name === 'loadType') syncForm();
});
document.addEventListener('submit', ev => {
  ev.preventDefault();
  const f = new FormData(ev.target);
  if (ev.target.id === 'tagForm') {
    const t = f.get('tag').trim(); if (!t) return;
    if (!db.profile.tagList.includes(t)) db.profile.tagList.push(t);
    if (!db.profile.limits.includes(t)) db.profile.limits.push(t);
    closeSheet(); save(); render();
  }
  if (ev.target.id === 'weightForm') {
    const w = Number(f.get('w')); if (!(w > 0)) return;
    db.profile.weights = [...new Set([...db.profile.weights, w])].sort((a, b) => a - b);
    closeSheet(); save(); render();
  }
  if (ev.target.id === 'exForm') {
    const type = f.get('loadType'), id = ev.target.dataset.id, name = f.get('name').trim();
    if (!name) return toast('Give the exercise a name');
    const e = { id: id === 'new' ? L.uid() : id, name, area: f.get('area'), loadType: type, equipment: { none: 'none', lb: 'dumbbells', band: 'bands' }[type],
      load: type === 'lb' ? Number(f.get('lb')) || 0 : type === 'band' ? +f.get('band') : 0, unit: f.get('unit'), perSide: !!f.get('perSide'),
      tags: [...ev.target.querySelectorAll('.chip[aria-pressed=true]')].map(b => b.dataset.t) };
    const at = db.exercises.findIndex(x => x.id === id);
    if (at < 0) db.exercises.push(e);
    else {
      // A load in pounds means nothing as a band, so reset it where the type changed.
      if (db.exercises[at].loadType !== type) for (const v of [...Object.values(db.templates).flatMap(t => t.versions), ...Object.values(db.drafts)]) for (const b of L.BLOCKS) for (const i of v[b]) if (i.exId === id) i.load = e.load;
      db.exercises[at] = e;
    }
    save(); toast('Exercise saved'); go('library');
  }
});
function syncForm() { const f = $('#exForm'); if (f) f.querySelectorAll('[data-for]').forEach(l => l.hidden = l.dataset.for !== f.elements.loadType.value); }
$('#importFile').addEventListener('change', async ev => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try {
    const data = L.checkBackup(JSON.parse(await file.text()));
    ask('Replace everything with this backup?', `Finished workouts in it: ${data.sessions.length}. What’s in the app now will be replaced.`, 'Replace', () => { db = data; L.correctRest(db); loadFailed = false; toast('Backup imported'); go('today'); });
  } catch { toast('That file is not a backup from this app.'); }
});

function tick() {
  const a = db.active; if (!a) return;
  const t = $('[data-clock=timer]'), w = $('[data-clock=walk]');
  if (w) { w.textContent = clock(walkMs(a)); $('.step output').textContent = Math.round(walkMs(a) / 60000); }
  if (a.timer) {
    const left = a.timer.endsAt - Date.now();
    if (left <= 0) { a.timer = null; save(); if (left > -3000) chime(); if (t) render(); }
    else if (t) t.textContent = clock(left + 999);
  }
}
setInterval(tick, 250);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (route()[0] === 'session' && db.active) wake(); render(); } });
addEventListener('hashchange', () => { if ($('#sheet').open) closeSheet(); render(true); syncForm(); });

navigator.storage?.persist?.();
// Updates: look for a new version on opening and on coming back to the app, then
// reload into it. Never during a workout or while something is being filled in.
let updateReady = false;
function applyUpdate() {
  if (updateReady && !['session', 'exercise', 'add'].includes(route()[0]) && !$('#sheet').open) { updateReady = false; location.reload(); }
}
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, hadOne = !!sw.controller;
  sw.addEventListener('controllerchange', () => { if (hadOne) { updateReady = true; applyUpdate(); } });
  sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { applyUpdate(); reg.update().catch(() => {}); } });
  }).catch(() => {});
  addEventListener('hashchange', applyUpdate);
}
save(); render(true); syncForm();
