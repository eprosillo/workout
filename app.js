import { freshDb, ACTIVITIES, AREAS, BANDS, CARDIO, WALL_BANDS } from './seed.js';
import { FIGURES, figure, hasFigure } from './figures.js';
import { CHAT_URL, ERRORS, chat, checkCode, saveChat, sendChat } from './chat.js';
import * as L from './logic.js';
import * as H from './hike.js';
import * as R from './recovery.js';
import { dur, hikeScreens } from './hikescreens.js';

const VERSION = 14; // keep in step with CACHE in sw.js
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
  L.upgrade(db);
} catch { loadFailed = true; db = freshDb(); }

function save() {
  if (loadFailed) return; // never overwrite data we could not read
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { toast('Could not save. Export a backup from Profile.'); }
}

/* ---------- helpers ---------- */
const amount = (n, unit) => unit === 'sec' ? `${n} sec` : `${n} reps`;
const dose = (i, e) => `${i.sets} × ${amount(i.reps, e.unit)}${e.perSide ? ' each side' : ''}`;
const parseDay = L.parseYmd, now = () => L.ymd(new Date());
const longDate = s => parseDay(s).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const niceDate = s => parseDay(s).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const clock = ms => { const s = Math.max(0, Math.floor(ms / 1000)); if (s >= 3600) return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const walkMs = a => L.elapsed(a.walk);
const stepper = (label, value, act, attrs = '') => `<div class="step"><span>${label}</span><span class="ctl">
  <button data-act="${act}" data-dir="-1" ${attrs} aria-label="Less: ${label}">−</button><output>${esc(value)}</output>
  <button data-act="${act}" data-dir="1" ${attrs} aria-label="More: ${label}">+</button></span></div>`;
const chip = (text, on, act, attrs = '') => `<button class="chip" aria-pressed="${on}" data-act="${act}" ${attrs}>${esc(text)}</button>`;
const options = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(t)}</option>`).join('');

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
const TABS = [['today', 'Today'], ['week', 'Week'], ['workouts', 'Workouts'], ['history', 'Journal'], ['profile', 'Profile']];
const TAB_OF = { prep: 'today', day: 'week', act: 'week', setup: 'week', chat: 'week', hike: 'week', hikeset: 'week', checkin: 'today', food: 'profile', about: 'profile', progress: 'history', going: 'today', edit: 'workouts', versions: 'workouts', log: 'history', add: 'history', library: 'profile', exercise: 'profile' };

function render(top = false) {
  const [name, arg] = route();
  const f = document.activeElement, key = f?.dataset?.act && f.closest('#view') ? { ...f.dataset } : null;
  const inSession = name === 'session' && db.active;
  const view = $('#view');
  view.className = inSession ? 'session' : '';
  view.innerHTML = (loadFailed ? `<div class="note warn"><p>Your saved data could not be read, so nothing new is being saved. The old data is untouched.</p><button class="link" data-act="rawExport">Download the unreadable data</button><br><button class="link" data-act="importPick">Import a backup</button></div>` : '')
    + (screens[name] || screens.today)(arg);
  const tab = TAB_OF[name] || (screens[name] ? name : 'today');
  $('#tabs').hidden = inSession || name === 'chat';
  $('#tabs').innerHTML = TABS.map(([id, t]) => `<button data-act="go" data-to="${id}" ${tab === id ? 'aria-current="page"' : ''}>${t}</button>`).join('');
  if (top) scrollTo(0, 0);
  else if (key) [...view.querySelectorAll('[data-act]')].find(b => Object.keys(key).every(k => k === 'from' || b.dataset[k] === key[k]))?.focus({ preventScroll: true });
  tick();
}

/* ---------- screens ---------- */
const hurtLast = exId => L.painList(db).some(r => r.exId === exId && r.latest);
// Sketches of the main exercises. Her own added exercises have none.
const sketchPair = id => `<div class="poses">${[0, 1].map(n => `<figure>${figure(id, n)}<figcaption>${n ? 'Finish' : 'Start'}</figcaption></figure>`).join('')}</div>`;
const howHtml = id => `${sketchPair(id)}<ol class="cues">${FIGURES[id].cue.map(c => `<li>${c}</li>`).join('')}</ol>`;

function planHtml(ver, today = false) {
  return L.BLOCKS.map(b => `<section class="block" style="--c:var(--${b})"><h3>${BLOCK[b]}</h3><ul>${ver[b].map(i => {
    const e = L.exById(db, i.exId), bad = L.conflicts(e, db.profile);
    const pic = b === 'main' && hasFigure(i.exId);
    return `<li>${pic ? `<button class="thumb" data-act="how" data-id="${esc(i.exId)}" aria-label="How to do ${esc(e.name)}">${figure(i.exId, 1, true)}</button>` : ''}<span${pic ? ' class="named"' : ''}>${esc(e.name)}${bad.length ? `<br><span class="bad">Conflicts: ${esc(bad.join(', '))}</span>` : ''}${today && hurtLast(i.exId) ? '<br><span class="bad">Hurt last time</span>' : ''}</span><span>${dose(i, e)}${e.loadType !== 'none' ? `<br>${L.fmtLoad(e.loadType, i.load)}` : ''}</span></li>`;
  }).join('')}</ul></section>`).join('') + (ver.walkMin ? `<section class="block" style="--c:var(--walk)"><h3>Walk</h3><ul><li><span>Timed walk</span><span>${ver.walkMin} min</span></li></ul></section>` : '');
}
const conflictCount = ver => L.BLOCKS.flatMap(b => ver[b]).filter(i => L.conflicts(L.exById(db, i.exId), db.profile).length).length;

const backupHtml = () => !L.backupDue(db, now()) ? '' : `<div class="card"><p><b>Save a backup</b><br><span class="soft">${db.lastBackup ? `Your last one was ${longDate(db.lastBackup)}.` : 'Your journal is only on this phone.'} Keep a copy in Files or email it to yourself, so you don’t lose it.</span></p><div class="row"><button class="btn" data-act="exportJson">Save backup</button><button class="btn quiet" data-act="backupLater">Later</button></div></div>`;
function suggestionsHtml() {
  if (!db.suggestions.length || R.noProgress(db, now())) return '';
  return `<h2>Ready for a little more?</h2><p class="soft">${db.suggestions.length > 1 ? 'Pick one. ' : ''}One change a week is enough.</p>` + db.suggestions.map(s => `<div class="card"><p><b>${esc(s.name)}</b><br><span class="soft">${esc(db.templates[s.templateId].name)}. You finished every set comfortably at ${amount(s.fromReps, s.unit)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, s.fromLoad)}` : ''}.</span></p>
    <div class="row">${s.toReps != null ? `<button class="btn quiet" data-act="accept" data-id="${esc(s.id)}" data-kind="reps">${amount(s.toReps, s.unit)}</button>` : ''}
    ${s.toLoad != null ? `<button class="btn quiet" data-act="accept" data-id="${esc(s.id)}" data-kind="load">${L.fmtLoad(s.loadType, s.toLoad)}${s.lowReps ? `, back to ${s.lowReps} reps` : ''}</button>` : ''}</div>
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
const niceTime = t => { const [h, m] = t.split(':').map(Number); return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }); };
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
let pastOpen = null, journalDays = 14;
function pastItem(s, i) {
  const open = pastOpen === i && s.did, g = s.got, at = `data-i="${i}"`;
  return `<div class="item"><header><button data-act="pastOpen" ${at} aria-expanded="${open}" ${s.did ? '' : 'disabled'}>${esc(s.name)}<small>${s.did ? `${dose(g, s)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, g.load)}` : ''}` : 'Not done'}</small></button>
    <button class="link" style="flex:none" data-act="pastDid" ${at}>${s.did ? 'Didn’t do it' : 'I did it'}</button></header>
    ${open ? stepper('Sets', g.sets, 'pastNum', `${at} data-f="sets"`) + stepper(s.unit === 'sec' ? 'Seconds' : 'Reps', g.reps, 'pastNum', `${at} data-f="reps"`) + (s.loadType === 'none' ? '' : stepper('Load', L.fmtLoad(s.loadType, g.load), 'pastNum', `${at} data-f="load"`)) : ''}</div>`;
}

// The time picker and Start button for one strength workout
function prepHtml(id) {
  const plan = L.planFor(db, id, null), min = todayMin(), light = R.lightOn(db, now()), ver = L.planFor(db, id, min), bad = conflictCount(ver), other = id === 'A' ? 'B' : 'A';
  return `<p class="soft">About ${L.estimateMinutes(db, ver)} min${plusWalk(ver)}${db.about.time ? `. Your best time: ${niceTime(db.about.time)}` : ''}</p>
    ${bad ? `<div class="note warn"><p>${bad} ${bad === 1 ? 'exercise conflicts' : 'exercises conflict'} with your limitation tags.</p><button class="link" data-act="go" data-to="edit/${id}">Choose swaps</button></div>` : ''}
    ${light ? '<p class="note">Lighter week: 1 set of each exercise, with less weight.</p>' : H.easyStrength(db, now()) ? '<p class="note">Easier week: 2 sets of each exercise.</p>' : '<p class="soft small">Finish most sets feeling you could do 2 or 3 more.</p>'}${timeHtml(plan, ver, min)}<button class="btn big" data-act="start" data-id="${id}">Start</button><button class="link" data-act="go" data-to="prep/${other}">Do ${esc(db.templates[other].name)} instead</button>`;
}
const itemName = i => i.kind === 'strength' ? db.templates[i.id].name : (i.log || i.plan).type;
const itemMin = i => i.session ? L.sessionMinutes(i.session) : i.log ? i.log.min : i.plan ? i.plan.min : null;
function statusText(i) {
  if (i.status === 'moved') return `Done ${parseDay((i.session || i.log).date).toLocaleDateString(undefined, { weekday: 'short' })}`;
  if (i.status === 'skipped') return 'Skipped';
  if (i.status === 'missed') return 'Not done';
  if (i.status === 'planned') return i.kind === 'strength' ? 'Planned' : i.plan.goal ? 'Hike day' : `${dur(i.plan.min)}${i.plan.optional ? ', optional' : ''}`;
  return `Done, ${itemMin(i)} min`;
}
const scores = x => [x.effort != null ? `effort ${x.effort}` : '', x.pain != null ? `pain ${x.pain}` : ''].filter(Boolean).join(', ');
function itemCard(i, date) {
  const x = i.session || i.log, done = !!x, id = i.plan?.id || i.id, open = ['planned', 'missed'].includes(i.status), at = `data-id="${esc(id)}" data-date="${date}"`, change = i.plan?.hike ? 'hikeMove' : 'planEdit', fixed = !!i.plan?.goal;
  const often = i.plan && !done && !i.plan.hike ? (i.plan.date ? 'just this day' : `every ${DAYS[i.plan.day]}`) : '';
  const info = [statusText(i), often, i.log?.distance ? `${i.log.distance} mi` : '', x && i.status !== 'moved' ? scores(x) : ''].filter(Boolean).join(', ');
  let act = '';
  if (i.session) act = `<button class="btn quiet" data-act="go" data-to="log/${esc(i.session.id)}">See details</button>`;
  else if (i.log) act = `<button class="btn quiet" data-act="actEdit" data-id="${esc(i.log.id)}">Edit</button>`;
  else if (i.status === 'skipped') act = `<button class="btn quiet" data-act="skip" ${at}>Put it back</button>`;
  else if (i.kind === 'strength') act = `${date === now() ? `<button class="btn" data-act="go" data-to="prep/${id}">Start</button>` : date < now() ? `<button class="btn" data-act="pastStart" ${at}>I did it</button>` : ''}<button class="btn quiet" data-act="skip" ${at}>Skip this one</button>`;
  else act = `${date === now() && !db.going ? `<button class="btn" data-act="goingStart" ${at}>Start</button>` : ''}${date <= now() ? `<button class="btn ${date === now() && !db.going ? 'quiet' : ''}" data-act="actLog" ${at}>I did it</button>` : fixed ? '' : `<button class="btn quiet" data-act="${change}" ${at}>${i.plan.hike ? 'Move' : 'Change'}</button>`}${date === now() || fixed ? '' : `<button class="btn quiet" data-act="skip" ${at}>Skip this one</button>`}`;
  return `<div class="card item-card" style="--c:var(--${i.kind === 'strength' ? 'main' : 'walk'})"><p><b>${esc(itemName(i))}</b><br><span class="soft">${esc(info)}</span></p>${open && i.plan?.why ? `<p class="soft small">${esc(i.plan.why)}</p>` : ''}${open ? hikeUi.tips(i.plan) : ''}<div class="row">${act}</div>
    ${open && !fixed && i.kind === 'activity' && date === now() ? `<button class="link" data-act="skip" ${at}>Skip this one</button> &nbsp; <button class="link" data-act="${change}" ${at}>${i.plan.hike ? 'Move to another day' : 'Change plan'}</button>` : ''}</div>`;
}

/* ---------- Plan my week ---------- */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const listDays = ds => { const n = [...ds].sort(L.mondayFirst).map(d => DAYS[d]); return n.length < 2 ? n.join('') : `${n.slice(0, -1).join(', ')} and ${n.at(-1)}`; };
const strengthDays = id => listDays(L.daysOn(db, now())[id]) || 'Not scheduled';
const nextMonday = () => L.addDays(L.weekOf(now())[0], 7);
const wizSteps = z => ['strength', 'cardio', ...(z.cardio.length ? ['kinds'] : []), 'extra', 'review'];
const wizKinds = z => [...new Set([...z.kinds, ...(z.isOther && z.other.trim() ? [z.other.trim()] : [])])];
// Give each cardio day an activity, keeping what she already chose for it.
function wizFill(z) {
  const kinds = wizKinds(z), old = z.per; z.per = {};
  [...z.cardio].sort(L.mondayFirst).forEach((d, i) => { z.per[d] = old[d] && kinds.includes(old[d].type) ? old[d] : { type: kinds[i % kinds.length], min: z.min }; });
}
const wizRest = z => WEEK.filter(d => !z.strength.includes(d) && !z.cardio.includes(d));
const wizActs = z => [...z.cardio.map(d => ({ day: d, ...z.per[d] })), ...(z.stretch ? wizRest(z).map(d => ({ day: d, type: 'Stretching', min: 10 })) : [])];
function dayPicker(z, k, q) {
  return `<h2 id="dq">${q}</h2><div class="chips" role="group" aria-labelledby="dq">${WEEK.map(d => chip(DAYS[d].slice(0, 3), z[k].includes(d), 'wizDay', `data-k="${k}" data-d="${d}" aria-label="${DAYS[d]}"`)).join('')}</div>`;
}
const countPicker = (z, k, max) => `<div class="chips" role="group" aria-label="Number of days">${Array.from({ length: max + 1 }, (_, n) => chip(n ? String(n) : 'None', z[k].length === n, 'wizCount', `data-k="${k}" data-n="${n}"`)).join('')}</div>`;
const wizScreens = {
  strength: z => { const b = L.weekAdvice(z.strength, []).backToBack; return `<h1>How many days of strength training?</h1><p class="soft">The app alternates Workout A and Workout B.</p>${countPicker(z, 'strength', 5)}
    ${z.strength.length ? dayPicker(z, 'strength', 'Which days?') : ''}${b.length ? `<p class="note">${listDays(b)} ${b.length > 1 ? 'are' : 'is'} followed by another strength day. A day in between gives your muscles time to recover.</p>` : ''}`; },
  cardio: z => { const both = z.cardio.filter(d => z.strength.includes(d)); return `<h1>How many days of cardio?</h1><p class="soft">Walks count too. This is on top of the walk after strength workouts.</p>${countPicker(z, 'cardio', 7)}
    ${z.cardio.length ? dayPicker(z, 'cardio', 'Which days?') : ''}${both.length ? `<p class="note">${listDays(both)} will have strength and cardio. That’s fine if you have the time and energy.</p>` : ''}`; },
  kinds: z => `<h1>What kind of cardio?</h1><p class="soft">Pick one or more. You can change each day at the end.</p><div class="chips" role="group" aria-label="Kinds of cardio">${[...new Set([...CARDIO, ...z.kinds])].map(t => chip(t, z.kinds.includes(t), 'wizKind', `data-t="${esc(t)}"`)).join('')}${chip('Something else', z.isOther, 'wizOther')}</div>
    ${z.isOther ? `<label class="field"><span>What is it?</span><input data-input="wizOther" value="${esc(z.other)}" maxlength="40" autocomplete="off"></label>` : ''}
    <h2>How long each time?</h2>${stepper('Minutes', z.min, 'wizMin')}`,
  extra: z => { const rest = wizRest(z); return `<h1>Two last things</h1>${rest.length ? `<h2 id="sq">Add 10 minutes of stretching on your free days?</h2><p class="soft">${listDays(rest)}</p><div class="chips" role="group" aria-labelledby="sq">${chip('Yes', z.stretch, 'wizStretch', 'data-v="1"')}${chip('No', !z.stretch, 'wizStretch', 'data-v=""')}</div>` : '<p class="note">You have no free day. Think about leaving one to rest.</p>'}
    <h2 id="wq">When should it start?</h2><div class="chips" role="group" aria-labelledby="wq">${chip('Today', z.start === 'today', 'wizWhen', 'data-v="today"')}${chip('Next Monday', z.start === 'monday', 'wizWhen', 'data-v="monday"')}</div>`; },
  review: z => {
    const lift = L.assignStrength(z.strength), adv = L.weekAdvice(z.strength, z.cardio), acts = wizActs(z), sum = l => l.reduce((n, x) => n + x, 0);
    const lifts = ['A', 'B'].flatMap(id => lift[id].map(() => { const v = L.current(db.templates[id]); return L.estimateMinutes(db, v) + v.walkMin; }));
    const kinds = [...new Set([...wizKinds(z), ...CARDIO])];
    return `<h1>Your week</h1><p class="soft">${z.strength.length} strength, ${z.cardio.length} cardio, about ${sum(lifts) + sum(acts.map(a => a.min))} active minutes in all.</p>
    ${WEEK.map(d => { const id = ['A', 'B'].find(k => lift[k].includes(d)), c = z.cardio.includes(d) && z.per[d], stretch = z.stretch && wizRest(z).includes(d);
      return `<div class="item"><b>${DAYS[d]}</b>${id ? `<div class="line" style="--c:var(--main);margin-top:8px"><span>${esc(db.templates[id].name)}</span><span class="soft">Strength</span></div>` : ''}${stretch ? '<div class="line" style="--c:var(--cooldown);margin-top:8px"><span>Stretching</span><span class="soft">10 min</span></div>' : ''}
      ${c ? `<label class="field" style="margin:10px 0 4px"><span class="vh">Cardio on ${DAYS[d]}</span><select data-change="wizType" data-d="${d}">${options([...new Set([c.type, ...kinds])].map(k => [k, k]), c.type)}</select></label>${stepper('Minutes', c.min, 'wizDayMin', `data-d="${d}"`)}` : ''}${!id && !c && !stretch ? '<br><span class="soft">Rest</span>' : ''}</div>`; }).join('')}
    ${adv.backToBack.length ? `<p class="note">You have strength on back-to-back days, starting ${listDays(adv.backToBack)}.</p>` : ''}${adv.restDays ? '' : '<p class="note">There’s no rest day in this week.</p>'}
    <p class="soft small" style="margin-top:14px">${z.start === 'today' ? 'Starts today' : `Starts ${longDate(nextMonday())}`} and repeats every week. It replaces your current repeating week. One-time plans and everything you’ve logged stay.</p>`; },
};

/* ---------- AI chat ---------- */
let chatRun = 0, chatBusy = false, chatError = '', chatUndo = null;
const PLAN_KEYS = ['hike', 'plan', 'schedule', 'skips', 'moves', 'templates', 'planned'];
const planOf = d => JSON.stringify(PLAN_KEYS.map(k => d[k]));
const dayText = (d, date) => { const { planned, extra } = L.dayItems(d, date); return [...planned, ...extra].map(i => `${esc(itemName(i))}${i.status === 'skipped' ? ' (skipped)' : i.kind === 'activity' && i.status === 'planned' ? `, ${dur(i.plan.min)}` : ''}`).join('<br>'); };
function changesHtml(m, i) {
  if (!m.changes.length) return '';
  if (m.status !== 'open') return `<div class="offer done"><b>${m.status === 'applied' ? 'Applied' : 'Not applied'}</b><ul>${(m.lines || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul>${chatUndo?.i === i ? '<button class="link" data-act="chatUndo">Undo</button>' : ''}</div>`;
  const t = L.tryChanges(db, m.changes);
  if (!t.lines.length) return '<div class="offer done">These changes don’t fit your plan any more. Ask again for new ones.</div>';
  const week = t.week && L.weekOf(t.week).map(d => { const was = dayText(db, d), is = dayText(t.next, d); return `<li class="${was !== is ? 'new' : ''}"><b>${parseDay(d).toLocaleDateString(undefined, { weekday: 'short' })}</b><span>${is || '<span class="soft">Rest</span>'}</span>${was !== is ? '<em>Changed</em>' : ''}</li>`; }).join('');
  return `<div class="offer"><b>Suggested changes</b><ul>${t.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>${week ? `<p class="soft small">Week of ${niceDate(L.weekOf(t.week)[0])}</p><ol class="mini">${week}</ol>` : ''}
    ${t.dropped ? `<p class="soft small">${t.dropped === 1 ? 'One suggestion was' : `${t.dropped} suggestions were`} left out because the app can’t do ${t.dropped === 1 ? 'it' : 'them'}.</p>` : ''}
    <div class="row"><button class="btn" data-act="chatApply" data-i="${i}">Apply</button><button class="btn quiet" data-act="chatNo" data-i="${i}">No thanks</button></div></div>`;
}
const chatIntro = () => `<button class="link" data-act="go" data-to="week">Back to week</button><h1>Plan with AI</h1>
  <p class="soft">Chat about your week and get changes you can apply with one tap.</p>
  <div class="card"><p><b>What gets shared</b></p><p>Your plan, workouts, activities, check-ins, pain scores and limitations from the last four weeks go to Anthropic, the company that makes the AI, Claude. It usually keeps messages for up to 30 days.</p><p>Your name isn’t shared. Your daily notes and About me aren’t either, unless you turn that on.</p><p style="margin:0">The AI can make mistakes. Nothing changes until you tap Apply.</p></div>
  <form id="codeForm"><label class="field"><span>Passcode</span><input name="code" type="password" required autocomplete="current-password" autocapitalize="off"></label><button class="btn big" style="margin-top:14px">${chatBusy ? 'Checking' : 'Agree and start'}</button></form>`;
async function startChat(code) {
  if (chatBusy || !code) return;
  chatBusy = true; chatError = ''; showChat();
  try { await checkCode(code); chat.code = code; } catch (e) { chatError = ERRORS[e] || ERRORS.other; }
  chatBusy = false; saveChat(); showChat();
}
async function sendMessage(text) {
  if (chatBusy || !text.trim()) return;
  const run = ++chatRun;
  chat.messages.forEach(m => { if (m.status === 'open') { m.lines = L.tryChanges(db, m.changes).lines; m.status = 'passed'; } });
  chat.messages.push({ role: 'user', text: text.trim() }); chat.draft = ''; chatBusy = true; chatError = ''; saveChat(); showChat();
  try {
    const a = await sendChat(db);
    if (run !== chatRun) return; // she started over while waiting
    chat.messages.push({ role: 'assistant', text: a.reply, changes: a.changes, status: 'open' });
  } catch (e) {
    if (run !== chatRun) return;
    if (typeof e !== 'string') console.error(e);
    chat.messages.pop(); chat.draft ||= text; chatError = ERRORS[e] || ERRORS.other;
    if (e === 'passcode') chat.code = '';
  }
  chatBusy = false; chatUndo = null; saveChat(); showChat();
}
function showChat() {
  if (route()[0] !== 'chat') return;
  render(); const all = document.querySelectorAll('.msg'), el = chatBusy || chatError ? $('.composer') : all[all.length - 1];
  el?.scrollIntoView({ block: chatBusy || chatError ? 'end' : 'start' });
}

const hikeUi = hikeScreens({ esc, chip, stepper, options, longDate, niceDate, scaleHtml, now, DAYS }, () => db);
const screens = {
  hike: () => hikeUi.hike() ?? screens.week(),
  hikeset: () => hikeUi.setup() ?? screens.week(),
  checkin: arg => hikeUi.checkin(arg),
  progress: () => hikeUi.progress(),
  food: () => hikeUi.food(),
  about: () => hikeUi.about(),

  chat() {
    if (!CHAT_URL) return screens.week();
    if (!chat.code) return `${chatIntro()}${chatError ? `<p class="note warn" role="alert">${chatError}</p>` : ''}`;
    return `<div class="top"><button class="link" data-act="go" data-to="week">Back to week</button><button class="link" data-act="chatOptions">Options</button></div><h1>Plan with AI</h1>
    <div class="chat" role="log" aria-live="polite">${chat.messages.length ? chat.messages.map((m, i) => `<div class="msg ${m.role}"><p>${esc(m.text)}</p>${m.role === 'assistant' ? changesHtml(m, i) : ''}</div>`).join('')
      : `<p class="soft">Tell me about your week, or start with one of these.</p><div class="stack">${['Help me plan this week', 'I have less time this week', 'I’m sore and need an easier week'].map(t => `<button class="btn quiet" data-act="chatAsk" data-t="${t}">${t}</button>`).join('')}</div>`}
    ${chatBusy ? '<p class="soft typing">Thinking about your week</p>' : ''}</div>${chatError ? `<p class="note warn" role="alert">${chatError}</p>` : ''}
    <form id="chatForm" class="composer"><textarea data-input="chat" rows="2" maxlength="1500" aria-label="Your message" placeholder="Write a message">${esc(chat.draft)}</textarea><button class="btn" ${chatBusy ? 'disabled' : ''}>Send</button></form>`;
  },

  setup() {
    const z = db.wiz; if (!z) return screens.week();
    const steps = wizSteps(z), n = Math.min(z.step, steps.length - 1), last = n === steps.length - 1;
    return `<div class="top"><button class="link" data-act="wizCancel">Cancel</button><span class="where">Step ${n + 1} of ${steps.length}</span><span style="width:52px"></span></div>
    <div class="band" aria-hidden="true">${steps.map((_, i) => `<i style="--n:1;--c:var(--walk);--p:${i <= n ? 100 : 0}%"></i>`).join('')}</div>
    ${wizScreens[steps[n]](z)}
    <div class="row" style="margin-top:26px"><button class="btn quiet" data-act="wizStep" data-dir="-1" ${n ? '' : 'disabled'}>Back</button><button class="btn" data-act="${last ? 'wizSave' : 'wizStep'}" data-dir="1">${last ? 'Save my week' : 'Next'}</button></div>`;
  },


  add() {
    const p = db.past;
    if (!p) return screens.history();
    const part = b => p.steps.some(s => s.block === b && s.did), missing = p.effort == null || p.pain == null;
    return `<button class="link" data-act="pastCancel">Cancel</button><h1>Add a past workout</h1><p class="soft">This starts as your full plan. Change anything that was different.</p>
    <h2 id="pw">Which workout?</h2><div class="chips" role="group" aria-labelledby="pw">${['A', 'B'].map(id => chip(db.templates[id].name, p.templateId === id, 'pastTpl', `data-id="${id}"`)).join('')}</div>
    <label class="field"><span>Date</span><input type="date" data-change="pastDate" value="${p.date}" max="${L.ymd(new Date())}" required></label><p class="bad" id="sameDay">${esc(sameDay(p))}</p>
    <h2>What you did</h2><p class="soft small">Tap an exercise to change its sets, reps or load.</p>
    ${p.steps.map((s, i) => s.block === 'main' ? pastItem(s, i) : '').join('')}
    <div class="chips" style="margin-top:14px">${chip('Warm-up', part('warmup'), 'pastPart', 'data-b="warmup"')}${chip('Cool-down', part('cooldown'), 'pastPart', 'data-b="cooldown"')}</div>
    <h2>Time</h2><label class="field"><span>Workout minutes, without the walk</span><input type="number" inputmode="numeric" min="1" max="240" data-change="pastTook" value="${p.tookMin ?? ''}" placeholder="Leave blank if you’re not sure"></label>
    ${stepper('Walk minutes', p.walkMin, 'pastWalk')}
    <h2 id="ef">Effort</h2><div class="scale five" role="group" aria-labelledby="ef">${scaleHtml(1, 10, p.effort, 'pastEffort')}</div><div class="ends"><span>Very easy</span><span>All I had</span></div>
    <h2 id="pa">Pain</h2><div class="scale" role="group" aria-labelledby="pa">${scaleHtml(0, 10, p.pain, 'pastPain')}</div><div class="ends"><span>None</span><span>Worst</span></div>
    ${whatHurtHtml(p, 'pastHurt')}
    <p style="margin-top:22px"><button class="btn big" data-act="pastSave" ${missing ? 'disabled' : ''}>Save workout</button></p>${missing ? '<p class="soft small" style="text-align:center">Pick an effort and a pain score to save.</p>' : ''}`;
  },

  today() {
    const date = now(), { planned, extra } = L.dayItems(db, date), a = db.active, n = L.nextWorkout(db);
    const lift = planned.find(i => i.kind === 'strength' && i.status === 'planned'), rest = planned.filter(i => i !== lift);
    const cards = [...rest, ...extra].map(i => itemCard(i, date)).join('');
    return `<p class="soft">${longDate(date)}</p><h1>Today</h1>${hikeUi.weekLine(date)}
    ${a ? `<div class="note"><p>You have ${esc(db.templates[a.templateId].name)} in progress from ${niceDate(a.date)}.</p></div><button class="btn big" data-act="go" data-to="session">Resume</button>` : ''}
    ${db.going ? `<div class="card item-card" style="--c:var(--walk);margin-top:14px"><p><b>${esc(db.going.type)}</b>${db.going.since ? '' : ' <span class="soft">(paused)</span>'}<br><span class="soft" data-clock="going"></span></p><button class="btn" data-act="go" data-to="going">Open timer</button></div>` : ''}
    ${hikeUi.today()}
    ${lift && !a ? `<h2>${esc(db.templates[lift.id].name)}</h2>${prepHtml(lift.id)}<details class="how"><summary>See the exercises</summary>${planHtml(L.planFor(db, lift.id, todayMin()), true)}</details>` : ''}
    ${cards ? `${lift && !a ? '<h2>Also today</h2>' : '<div style="height:14px"></div>'}${cards}` : ''}
    ${!lift && !cards && !a && !db.going ? '<p class="note">Nothing planned today. Rest days count too.</p>' : ''}
    <div class="row" style="margin-top:14px"><button class="btn quiet" data-act="actNew" data-mode="log" data-date="${date}">Log an activity</button><button class="btn quiet" data-act="go" data-to="day/${date}">${db.notes[date] ? 'Today’s note' : 'Add a note'}</button></div>
    ${hikeUi.habits()}${backupHtml()}${db.plan.length || db.planned || hikeUi.on() ? '' : '<div class="note"><p><b>Plan your whole week.</b> Answer a few questions and it’s set up for you.</p><button class="btn" data-act="wizStart">Plan my week</button></div>'}
    ${hikeUi.hinge() || suggestionsHtml()}
    ${!lift && !cards && !a && !n ? '<h2>Strength</h2><div class="card"><p class="soft">No strength workouts coming up.</p><button class="btn quiet" data-act="go" data-to="prep/A">Do one anyway</button></div>' : ''}
    ${!lift && !cards && !a && n ? `<h2>Next strength workout</h2><div class="card"><p><b>${esc(db.templates[n.id].name)}</b><br><span class="soft">${n.inDays === 1 ? 'Tomorrow' : longDate(L.ymd(n.date))}</span></p><button class="btn quiet" data-act="go" data-to="prep/${n.id}">See it or start early</button></div>` : ''}`;
  },

  prep(id) {
    const t = db.templates[id]; if (!t || db.active) return screens.today();
    return `<button class="link" data-act="go" data-to="today">Back</button><h1>${esc(t.name)}</h1>${prepHtml(id)}<h2>What’s in it</h2>${planHtml(L.planFor(db, id, todayMin()), true)}`;
  },

  week(arg) {
    const date = /^\d{4}-\d\d-\d\d$/.test(arg || '') ? arg : now(), days = L.weekOf(date), sum = L.weekSummary(db, date), thisWeek = days.includes(now());
    const short = d => parseDay(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `<h1>${thisWeek ? 'This week' : 'Week'}</h1><p class="soft">${short(days[0])} to ${short(days[6])}</p>${hikeUi.weekLine(date)}
    <div class="row"><button class="btn quiet" data-act="go" data-to="week/${L.addDays(days[0], -7)}">Earlier</button>${thisWeek ? '' : '<button class="btn quiet" data-act="go" data-to="week">This week</button>'}<button class="btn quiet" data-act="go" data-to="week/${L.addDays(days[0], 7)}">Later</button></div>
    <div class="card" style="margin-top:14px"><p style="margin:0"><b>${sum.done} of ${sum.planned} done</b>${sum.minutes ? `, ${sum.minutes} active minutes` : ''}</p>${sum.by.length ? `<p class="soft small" style="margin:4px 0 0">${sum.by.map(([k, n]) => `${esc(k)} ${n} min`).join(', ')}</p>` : ''}</div>
    ${hikeUi.on() && !hikeUi.over() ? `<div class="row" style="margin-top:12px"><button class="btn quiet" data-act="go" data-to="hike">Hiking plan</button><button class="btn quiet" data-act="hikeEdit">Change my week</button></div>` : `<button class="btn ${db.plan.length || db.planned ? 'quiet' : ''}" style="margin-top:12px" data-act="wizStart">${db.plan.length || db.planned ? 'Change my week' : 'Plan my week'}</button><button class="btn quiet" style="margin-top:10px" data-act="hikeNew">Train for a hike</button>`}${CHAT_URL ? '<button class="btn quiet" style="margin-top:10px" data-act="go" data-to="chat">Plan with AI</button>' : ''}
    <div class="days">${days.map(d => {
      const { planned, extra } = L.dayItems(db, d), all = [...planned, ...extra], dt = parseDay(d);
      return `<button class="dayrow ${d === now() ? 'is-today' : ''}" data-act="go" data-to="day/${d}"><span class="dow"><b>${dt.toLocaleDateString(undefined, { weekday: 'short' })}</b>${dt.getDate()}</span>
      <span class="what">${all.length ? all.map(i => `<span class="line" style="--c:var(--${i.kind === 'strength' ? 'main' : 'walk'})"><span>${esc(itemName(i))}</span><span class="${i.status === 'done' || i.status === 'moved' || !i.status ? 'ok' : 'soft'}">${statusText(i)}</span></span>`).join('') : `<span class="soft">${d < now() ? 'Nothing logged' : 'Nothing planned'}</span>`}${db.notes[d] ? `<span class="soft small clip">${esc(db.notes[d])}</span>` : ''}</span></button>`;
    }).join('')}</div>
    <p class="soft small" style="margin-top:14px">Tap a day to add or change something.</p>`;
  },

  day(date) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date || '')) return screens.week();
    const { planned, extra } = L.dayItems(db, date), past = date < now(), future = date > now();
    return `<button class="link" data-act="go" data-to="week/${date}">Back to week</button><h1>${longDate(date)}</h1><div style="height:10px"></div>
    ${[...planned, ...extra].map(i => itemCard(i, date)).join('') || `<p class="soft">${past ? 'Nothing logged.' : 'Nothing planned yet.'}</p>`}
    <div class="row" style="margin-top:14px">${past ? '' : `<button class="btn ${future ? '' : 'quiet'}" data-act="actNew" data-mode="plan" data-date="${date}">Plan an activity</button>`}${future ? '' : `<button class="btn ${past ? '' : 'quiet'}" data-act="actNew" data-mode="log" data-date="${date}">Log an activity</button>`}</div>
    <label class="field" style="margin-top:26px"><span>Note</span><textarea data-input="note" data-date="${date}" rows="5" placeholder="${future ? 'Anything to remember for this day' : 'How did the day go?'}">${esc(db.notes[date] || '')}</textarea></label><p class="soft small">Saved as you type.</p>`;
  },

  going() {
    const g = db.going; if (!g) return screens.today();
    const ms = L.elapsed(g);
    return `<button class="link" data-act="go" data-to="today">Close</button><h1>${esc(g.type)}</h1><p class="soft">${g.goal ? `Goal: ${g.goal} min` : 'No set length'}</p>
    ${g.parts ? `<div class="timer part"><div data-part="name"></div><div class="clock" data-part="left"></div><div class="soft" data-part="next"></div></div><p class="soft" style="text-align:center">Total <span data-clock="going"></span></p>` : '<div class="clock huge" data-clock="going"></div>'}
    ${g.goal ? `<div class="band" aria-hidden="true"><i style="--n:1;--c:var(--walk);--p:0%" data-bar></i></div>` : ''}
    <div class="stack"><button class="btn big ${g.since ? 'quiet' : ''}" data-act="goingToggle">${g.since ? 'Pause' : 'Continue'}</button><button class="btn big ${g.since ? '' : 'quiet'}" data-act="goingFinish">Finish</button></div>
    ${ms > 3 * 36e5 ? '<p class="note">Forgot to stop it? You can correct the minutes after you tap Finish.</p>' : `<p class="soft small" style="margin-top:16px">It keeps counting if you lock your phone or leave the app.${g.parts || g.breaks?.length ? ' Keep this screen open to hear the sounds.' : ''}</p>`}${hikeUi.tips(g)}
    <button class="link" data-act="goingDrop">Throw this away</button>`;
  },

  act() {
    const a = db.act; if (!a) return screens.week();
    const plan = a.mode === 'plan', dow = DAYS[L.dayOf(a.date)], far = !['Elliptical', 'Yoga', 'Stretching', 'Pilates'].includes(a.type);
    return `<button class="link" data-act="actCancel">Cancel</button><h1>${plan ? (a.id ? 'Change plan' : 'Plan an activity') : (a.id ? 'Edit activity' : 'Log an activity')}</h1>${plan ? `<p class="soft">${longDate(a.date)}</p>` : ''}
    <h2 id="ty">Activity</h2><div class="chips" role="group" aria-labelledby="ty">${ACTIVITIES.map(t => chip(t, !a.isOther && a.type === t, 'actType', `data-t="${t}"`)).join('')}${chip('Something else', a.isOther, 'actType', 'data-t=""')}</div>
    ${a.isOther ? `<label class="field"><span>What is it?</span><input data-input="other" value="${esc(a.other)}" maxlength="40" autocomplete="off"></label>` : ''}
    ${!plan && !a.id && !a.timed && !db.going && a.date === now() ? '<button class="btn quiet" data-act="goingFromForm" style="margin-top:16px">Start a timer for it</button><p class="soft small" style="margin-top:10px">Or fill in what you did:</p>' : ''}
    ${plan ? '' : `<label class="field"><span>Date</span><input type="date" data-input="date" value="${a.date}" max="${now()}"></label>`}
    <label class="field"><span>Minutes</span><input type="number" inputmode="numeric" min="1" max="1440" data-input="min" value="${esc(a.min)}"></label>
    ${plan ? `<h2 id="rp">How often?</h2><div class="chips" role="group" aria-labelledby="rp">${chip(`Every ${dow}`, a.repeat, 'actRepeat', 'data-v="1"')}${chip('Just this day', !a.repeat, 'actRepeat', 'data-v=""')}</div>` : `
    ${far && !a.isOther ? `<label class="field"><span>Distance in miles (optional)</span><input type="number" inputmode="decimal" min="0" max="500" step="any" data-input="distance" value="${esc(a.distance ?? '')}"></label>` : ''}
    <h2 id="ef">Effort (optional)</h2><div class="scale five" role="group" aria-labelledby="ef">${scaleHtml(1, 10, a.effort, 'actEffort')}</div><div class="ends"><span>Very easy</span><span>All I had</span></div>
    <h2 id="pa">Pain (optional)</h2><div class="scale" role="group" aria-labelledby="pa">${scaleHtml(0, 10, a.pain, 'actPain')}</div><div class="ends"><span>None</span><span>Worst</span></div>`}
    <div class="stack" style="margin-top:24px"><button class="btn big" data-act="actSave">${plan ? 'Save plan' : 'Save activity'}</button>${a.id ? `<button class="btn danger" data-act="${plan ? 'planRemove' : 'actDelete'}">${plan ? 'Remove from plan' : 'Delete activity'}</button>` : ''}</div>`;
  },

  session() {
    const a = db.active;
    if (!a) return screens.today();
    const groups = [...L.BLOCKS.map(b => a.steps.filter(s => s.block === b)).map((ss, i) => ({
      c: L.BLOCKS[i], n: ss.length, p: ss.length ? ss.reduce((t, s) => t + Math.min(1, s.log.length / L.slots(s)), 0) / ss.length : 0 })),
      { c: 'walk', n: a.walkTarget ? 2 : 0, p: Math.min(1, walkMs(a) / (Math.max(1, a.walkTarget) * 60000)) }];
    const band = `<div class="band" aria-hidden="true">${groups.filter(g => g.n).map(g => `<i style="--n:${g.n};--c:var(--${g.c});--p:${g.p * 100}%"></i>`).join('')}</div>`;
    const top = label => `<div class="top"><button class="link" data-act="go" data-to="today">Close</button><span class="where">${label}</span><button class="link" data-act="endEarly">End</button></div>${band}`;
    const back = `<button class="btn quiet" data-act="stepBy" data-dir="-1" ${a.i === 0 ? 'disabled' : ''}>Back</button>`;

    if (a.i < a.steps.length) {
      const s = a.steps[a.i], done = L.isDone(s), slot = L.nextSlot(s), c = `--c:var(--${s.block})`;
      const next = a.steps[a.i + 1]?.name ?? (a.walkTarget ? 'Walk' : 'Finish');
      return `${top(`${BLOCK[s.block]}, ${a.i + 1} of ${a.steps.length}`)}
      <h1>${esc(s.name)}</h1><p class="soft">Goal: ${dose(s, s)}${s.loadType !== 'none' ? `, ${L.fmtLoad(s.loadType, s.load)}` : ''}</p>
      <p class="count">${done ? 'All sets done' : `Set ${slot.set} of ${s.sets}${slot.side ? `, ${slot.side.toLowerCase()} side` : ''}`}</p>
      ${hurtLast(s.exId) && !s.hurt ? '<p class="note warn">This hurt last time. Skip it if it hurts again.</p>' : ''}
      <div class="dots" style="${c}" aria-hidden="true">${Array.from({ length: L.slots(s) }, (_, i) => `<i class="${i < s.log.length ? 'on' : ''}"></i>`).join('')}</div>
      ${s.block === 'main' && hasFigure(s.exId) && !done && !a.timer ? `<button class="sketch" data-act="how" data-id="${esc(s.exId)}" aria-label="How to do ${esc(s.name)}">${sketchPair(s.exId)}</button>` : ''}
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
      <div class="grow"></div><div class="stack" style="margin-top:22px"><button class="btn big" data-act="finish" ${a.effort == null || a.pain == null ? 'disabled' : ''}>Save workout</button>
      ${a.effort == null || a.pain == null ? '<p class="soft small" style="text-align:center">Pick an effort and a pain score to save.</p>' : ''}${back}</div>`;
  },

  workouts() {
    return `<h1>Workouts</h1><p class="soft">Every change is saved as a new version. The original is always kept.</p><div class="stack">${['A', 'B'].map(id => {
      const t = db.templates[id], v = L.current(t), bad = conflictCount(v);
      return `<div class="card"><h2 style="margin:0">${esc(t.name)}</h2><p class="soft">${strengthDays(id)}, about ${L.estimateMinutes(db, v)} min${plusWalk(v)}, version ${v.v}</p>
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
    const prog = L.progressList(db), pains = L.painList(db);
    const pt = p => `${amount(p.reps, p.unit)}${p.loadType !== 'none' ? `, ${L.fmtLoad(p.loadType, p.load)}` : ''}`;
    const rows = [
      ...db.sessions.map(s => [s.date, 1, `<button data-act="go" data-to="log/${esc(s.id)}"><span><b>${esc(db.templates[s.templateId].name)}</b><small>${L.sessionMinutes(s)} min${s.walkMin ? `, with a ${s.walkMin} min walk` : ''}</small></span><span class="end">Pain ${s.pain}<br>Effort ${s.effort}</span></button>`]),
      ...db.activities.map(a => [a.date, 1, `<button data-act="actEdit" data-id="${esc(a.id)}"><span><b>${esc(a.type)}</b><small>${a.min} min${a.distance ? `, ${a.distance} mi` : ''}</small></span><span class="end">${[a.pain != null ? `Pain ${a.pain}` : '', a.effort != null ? `Effort ${a.effort}` : ''].filter(Boolean).join('<br>')}</span></button>`]),
      ...Object.entries(db.notes).map(([d, t]) => [d, 0, `<button data-act="go" data-to="day/${d}"><span class="notetext">${esc(t)}</span></button>`]),
    ].sort((a, b) => b[0].localeCompare(a[0]) || a[1] - b[1]);
    const dates = [...new Set(rows.map(r => r[0]))], shown = dates.slice(0, journalDays);
    const add = `<div class="row" style="margin-top:14px"><button class="btn quiet" data-act="actNew" data-mode="log" data-date="${now()}">Log an activity</button><button class="btn quiet" data-act="pastStart">Add a past workout</button></div>`;
    if (!rows.length) return `<h1>Journal</h1><p class="soft">Everything you do shows up here, with your notes, pain scores and progress.</p>${add}`;
    return `<h1>Journal</h1>${add}<p style="margin:10px 0 0"><button class="btn quiet" data-act="go" data-to="progress">Progress charts</button></p>
    ${shown.map(d => `<h2>${niceDate(d)}</h2><ul class="list">${rows.filter(r => r[0] === d).map(r => `<li>${r[2]}</li>`).join('')}</ul>`).join('')}
    ${dates.length > shown.length ? '<p style="margin-top:14px"><button class="btn quiet" data-act="older">Show older</button></p>' : ''}
    ${pains.length ? `<h2>What has hurt</h2><ul class="list">${pains.map(r => `<li><div><span><b>${esc(r.name)}</b><small>Last hurt ${niceDate(r.last)}</small></span><span class="end">Hurt ${r.hurt} of ${r.done} ${r.done === 1 ? 'time' : 'times'}${r.latest ? '' : '<br>Fine last time'}</span></div></li>`).join('')}</ul>` : ''}
    ${prog.length ? `<h2>Strength progress</h2><p class="soft small">Your best set, first time and latest.</p><ul class="list">${prog.map(p => `<li><div><span><b>${esc(p.name)}</b><small>${p.count} ${p.count === 1 ? 'workout' : 'workouts'}</small></span><span class="end">${p.count > 1 ? `${pt(p.first)}<br><b style="color:var(--ink)">${pt(p.last)}</b>` : pt(p.last)}</span></div></li>`).join('')}</ul>` : ''}`;
  },

  log(id) {
    const s = db.sessions.find(x => x.id === id); if (!s) return screens.history();
    const t = L.timing(s), took = t && Math.round((t.main.real + t.fixed.real) / 60);
    return `<button class="link" data-act="go" data-to="history">Back</button><h1>${niceDate(s.date)}</h1><p class="soft">${esc(db.templates[s.templateId].name)}, version ${s.version}${s.minutes ? `, fitted to ${s.minutes} min` : ''}${s.byHand ? ', added by hand' : ''}${s.mini ? ', mini workout' : ''}</p>
    <ul class="list"><li><div><span>Pain</span><b>${s.pain} of 10</b></div></li><li><div><span>Effort</span><b>${s.effort} of 10</b></div></li>${took ? `<li><div><span>Workout time</span><b>${took} min</b></div></li>` : ''}<li><div><span>Walk</span><b>${s.walkMin} min</b></div></li></ul>
    ${L.BLOCKS.map(b => `<section class="block" style="--c:var(--${b})"><h3>${BLOCK[b]}</h3><ul>${s.steps.filter(x => x.block === b).map(x => `<li><span>${esc(x.name)}${x.hurt ? '<br><span class="bad">Hurt</span>' : ''}</span><span>${x.log.length ? x.log.map(l => `${l.side ? `${l.set} ${l.side.toLowerCase()}: ` : ''}${amount(l.reps, x.unit)}${x.loadType !== 'none' ? `, ${L.fmtLoad(x.loadType, l.load)}` : ''}`).join('<br>') : 'Skipped'}</span></li>`).join('')}</ul></section>`).join('')}
    <p style="margin-top:26px"><button class="btn danger" data-act="deleteLog" data-id="${esc(s.id)}">Delete this workout</button></p>`;
  },

  profile() {
    const p = db.profile;
    return `<h1>Profile</h1>
    <button class="btn quiet" style="margin-top:14px" data-act="go" data-to="about">About me</button><button class="btn quiet" style="margin-top:10px" data-act="go" data-to="food">Meals and snacks</button>
    <h2>Limitations</h2><p class="soft">Turn on the ones your PT set. Exercises that conflict are left out of generated workouts and flagged in yours.</p>
    <div class="chips">${p.tagList.map(t => chip(t, p.limits.includes(t), 'limit', `data-t="${esc(t)}"`)).join('')}<button class="chip" data-act="addTag">Add another</button></div>
    <h2>Goals</h2><div class="chips">${GOALS.map(g => chip(g, p.goals.includes(g), 'goal', `data-t="${g}"`)).join('')}</div>
    <h2>Equipment</h2><div class="chips">${chip('Bands', p.equipment.includes('bands'), 'equip', 'data-t="bands"')}${chip('Wall bands', p.equipment.includes('wall'), 'equip', 'data-t="wall"')}${chip('Dumbbells', p.equipment.includes('dumbbells'), 'equip', 'data-t="dumbbells"')}${chip('Gym', p.equipment.includes('gym'), 'equip', 'data-t="gym"')}</div>
    <h2>Strength days</h2><div class="card"><p>Workout A: ${strengthDays('A')}<br>Workout B: ${strengthDays('B')}</p><button class="btn quiet" data-act="${hikeUi.on() && !hikeUi.over() ? 'hikeEdit' : 'wizStart'}">Change my week</button>
    ${stepper('Usual length', `${p.targetMin} min`, 'target')}<p class="soft small" style="margin:0">Without the walk. Used when the app generates a workout.</p></div>
    ${paceHtml()}
    <h2>Dumbbells</h2><p class="soft">Load changes move between these weights.</p><div class="chips">${p.weights.map(w => `<button class="chip" data-act="dropWeight" data-w="${esc(w)}" aria-label="Remove ${esc(w)} lb">${esc(w)} lb ×</button>`).join('')}<button class="chip" data-act="addWeight">Add a weight</button></div>
    <h2>Exercises</h2><button class="btn quiet" data-act="go" data-to="library">Open exercise library</button>
    <h2>Your data</h2><p class="soft">Everything is saved on this phone${CHAT_URL && chat.code ? '. When you use the AI chat, it also sends what it needs to Anthropic' : ' and stays here'}. ${db.lastBackup ? `Last backup: ${longDate(db.lastBackup)}.` : 'No backup yet.'} Deleting the app deletes its data, so the Today tab reminds you every two weeks.</p>
    <div class="stack"><button class="btn quiet" data-act="exportJson">Export backup</button><button class="btn quiet" data-act="exportCsv">Export journal as a spreadsheet</button><button class="btn quiet" data-act="importPick">Import a backup or details file</button></div><p class="soft small" style="margin-top:24px">App version ${VERSION}. Updates install by themselves when you’re online.</p>`;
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
    return `<button class="link" data-act="go" data-to="library">Back</button><h1>${id === 'new' ? 'New exercise' : esc(e.name)}</h1>${hasFigure(id) ? `<div class="card" style="margin-top:14px">${howHtml(id)}</div>` : ''}
    <form id="exForm" data-id="${esc(e.id)}"><label class="field"><span>Name</span><input name="name" value="${esc(e.name)}" required maxlength="60" autocomplete="off"></label>
    <label class="field"><span>Target area</span><select name="area">${options(AREAS.map(a => [a, a]), e.area)}</select></label>
    <label class="field"><span>Equipment</span><select name="loadType">${options([['none', 'Bodyweight'], ['lb', 'Dumbbells'], ['bar', 'Barbell or trap bar'], ['band', 'Band'], ['wall', 'Wall band']], e.loadType)}</select></label>
    <label class="field" data-for="lb"><span>Default load in pounds</span><input name="lb" type="number" inputmode="decimal" min="0" max="500" step="any" value="${['lb', 'bar'].includes(e.loadType) ? e.load : 5}"></label>
    <label class="field" data-for="band"><span>Default band</span><select name="band">${options(BANDS.map((b, i) => [i, b]), e.loadType === 'band' ? e.load : 1)}</select></label>
    <label class="field" data-for="wall"><span>Default wall band</span><select name="wall">${options(WALL_BANDS.map((b, i) => [i, b]), e.loadType === 'wall' ? e.load : 1)}</select></label>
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
const planned = d => db.plan.find(x => x.id === d.id) ?? H.hikeItem(db, d.id, d.date);
const asType = t => ACTIVITIES.includes(t) ? { type: t, isOther: false, other: '' } : { type: 'Walk', isOther: true, other: t };
const draft = id => (db.drafts[id] ||= structuredClone(L.current(db.templates[id])));
const toggle = (arr, v) => { const i = arr.indexOf(v); i < 0 ? arr.push(v) : arr.splice(i, 1); };
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
let audio, lock;
function unlockAudio() { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} }
function begin(type, goal, more = {}) {
  if (!db.going) { wake(); db.going = { type, goal, date: now(), ms: 0, since: Date.now(), reached: false, ...more }; }
  go('going');
}
function wake() {
  unlockAudio();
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
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}
const pauseWalk = a => { a.walk = { ms: walkMs(a), since: null }; };

const quiet = new Set(['go', 'closeSheet', 'confirmYes', 'exportJson', 'exportCsv', 'rawExport', 'importPick', 'addTag', 'addWeight', 'pick', 'exTag']);
const actions = {
  go: d => { if (d.to === 'session') wake(); go(d.to); },
  closeSheet,
  confirmYes() { closeSheet(); onConfirm(); save(); render(); },
  time(d) { db.today = { date: now(), min: +d.min || null }; },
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
  stepBy(d) { const a = db.active; if (a.i === a.steps.length) pauseWalk(a); a.i = clamp(a.i + +d.dir, 0, a.steps.length + 1); if (a.i === a.steps.length && !a.walkTarget) a.i = clamp(a.i + +d.dir, 0, a.steps.length + 1); a.timer = null; scrollTo(0, 0); },
  walkToggle() { wake(); const a = db.active; if (a.walk.since) pauseWalk(a); else a.walk.since = Date.now(); },
  walkAdj(d) { const a = db.active, on = a.walk.since; a.walk = { ms: Math.max(0, Math.round(walkMs(a) / 60000) + +d.dir) * 60000, since: on ? Date.now() : null }; },
  effort: d => { db.active.effort = +d.n; },
  pain: d => { db.active.pain = +d.n; },
  hurt(d) { const s = db.active.steps[d.i]; s.hurt = !s.hurt; },
  pastStart(d) { if (d.date) db.past = { ...L.startPast(db, d.id), date: d.date }; else if (db.past?.made !== now()) db.past = L.startPast(db, L.nextWorkout(db)?.id === 'A' ? 'B' : 'A'); pastOpen = null; go('add'); },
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
  chatAsk(d) { sendMessage(d.t); },
  chatApply(d) {
    const m = chat.messages[d.i], t = L.tryChanges(db, m.changes); if (m.status !== 'open' || !t.lines.length) return;
    const before = structuredClone(PLAN_KEYS.map(k => db[k]));
    PLAN_KEYS.forEach(k => { if (t.next[k] !== undefined) db[k] = t.next[k]; }); db.planned = true;
    m.status = 'applied'; m.lines = t.lines; chatUndo = { i: +d.i, before, after: planOf(db) }; saveChat(); toast('Your plan is updated');
  },
  chatNo(d) { const m = chat.messages[d.i]; m.lines = L.tryChanges(db, m.changes).lines; m.status = 'passed'; saveChat(); },
  chatUndo() {
    const u = chatUndo; chatUndo = null;
    if (!u || planOf(db) !== u.after) return toast('Your plan has changed since, so this can’t be undone here');
    PLAN_KEYS.forEach((k, n) => { if (u.before[n] === undefined) delete db[k]; else db[k] = u.before[n]; });
    chat.messages[u.i].status = 'open'; saveChat(); toast('Changes undone');
  },
  chatOptions() { openSheet(`<h2>Chat options</h2><div class="chips">${chip('Share my daily notes', chat.notes, 'chatNotes')}${chip('Share About me', !!chat.about, 'chatAbout')}</div><p class="soft small">Daily notes covers the last two weeks. About me includes your health and food notes, so the AI can take them into account. Both are off unless you turn them on.</p><div class="stack"><button class="btn quiet" data-act="chatNew">Start a new chat</button><button class="btn danger" data-act="chatForget">Turn off the chat on this phone</button><button class="btn quiet" data-act="closeSheet">Close</button></div>`); },
  chatNotes() { chat.notes = !chat.notes; saveChat(); actions.chatOptions(); },
  chatAbout() { chat.about = !chat.about; saveChat(); actions.chatOptions(); },
  chatNew() { chatRun++; chatBusy = false; chat.messages = []; chatUndo = null; chatError = ''; saveChat(); closeSheet(); },
  chatForget() { chatRun++; chatBusy = false; Object.assign(chat, { code: '', messages: [], draft: '', notes: false, about: false }); chatUndo = null; chatError = ''; saveChat(); closeSheet(); go('week'); },
  older() { journalDays += 28; },
  actNew(d) { db.act = { mode: d.mode, type: 'Walk', isOther: false, other: '', min: 30, distance: null, effort: null, pain: null, date: d.date, repeat: true, back: route().join('/') }; go('act'); },
  actLog(d) { const p = planned(d); actions.actNew({ mode: 'log', date: d.date }); Object.assign(db.act, asType(p.type), { min: p.min, hike: p.hike }); },
  planEdit(d) { const p = db.plan.find(x => x.id === d.id); actions.actNew({ mode: 'plan', date: d.date }); Object.assign(db.act, asType(p.type), { id: p.id, min: p.min, repeat: !p.date }); },
  actEdit(d) { const x = db.activities.find(a => a.id === d.id); actions.actNew({ mode: 'log', date: x.date }); Object.assign(db.act, x, asType(x.type)); },
  actType(d) { const a = db.act; a.isOther = !d.t; if (d.t) a.type = d.t; },

  hikeNew() { db.hikeForm = { goal: { date: L.addDays(L.weekOf(now())[0], 35 * 7 + 5), trail: '', km: '', gain: '', altitude: '' }, days: { ...H.DEFAULT_DAYS }, routine: true, keep: false }; go('hikeset'); },
  hikeEdit() { const h = db.hike; db.hikeForm = { edit: true, goal: { trail: '', km: '', gain: '', altitude: '', ...h.goal }, days: { ...H.hikeDays(db, now()) } }; go('hikeset'); },
  hikeCancel() { const e = db.hikeForm?.edit; db.hikeForm = null; go(e ? 'hike' : 'week'); },
  hikeSet(d) { db.hikeForm[d.k] = !!d.v; },
  hikeSave() {
    const z = db.hikeForm;
    if (!z.goal.date || z.goal.date <= now()) return toast('Pick a date in the future');
    if (z.edit) H.changeHike(db, z); else { H.startHike(db, z); db.planned = true; }
    db.hikeForm = null; toast(z.edit ? 'Hiking plan updated' : 'Your hiking plan is set'); go('hike');
  },
  hikeStop() { ask('Stop the hiking plan?', 'Its sessions leave your week from today on. Everything you’ve logged stays, and so do your workouts.', 'Stop the plan', () => { H.stopHike(db); go('week'); }); },
  hikeMove(d) {
    const p = planned(d), can = L.weekOf(d.date).filter(x => H.moveHike(structuredClone(db), d.id, d.date, x));
    openSheet(`<h2>Move ${esc(p.type.toLowerCase())}</h2><p>Just for this week.</p><div class="stack">${can.map(x => { const on = L.dayItems(db, x).planned.filter(i => i.status === 'planned').map(itemName).join(', '); return `<button class="btn quiet" data-act="hikeMoveTo" data-id="${esc(d.id)}" data-date="${d.date}" data-to="${x}"><span>${DAYS[L.dayOf(x)]}${on ? `<br><small class="soft">${esc(on)}</small>` : ''}</span></button>`; }).join('') || '<p class="soft">There’s no other day left this week.</p>'}<button class="btn quiet" data-act="closeSheet">Cancel</button></div>`);
  },
  hikeMoveTo(d) { closeSheet(); if (H.moveHike(db, d.id, d.date, d.to)) toast(`Moved to ${DAYS[L.dayOf(d.to)]}`); },
  hingeYes() { const v = H.takeHinge(db, now()); if (v) toast(`Saved as version ${v.v}`); },
  hingeNo(d) { db.hike.hingeNo = +d.i; },
  habit(d) { const c = (db.checkins[d.date] ||= {}); c[d.k] = !c[d.k]; },
  checkSet(d) { const c = (db.checkins[d.date] ||= {}), v = isNaN(d.n) ? d.n : +d.n; c[d.k] = c[d.k] === v ? null : v; },
  lowDay(d) {
    const lift = L.dayItems(db, d.date).planned.find(i => i.kind === 'strength' && i.status === 'planned'), hurts = (db.checkins[d.date]?.pain ?? 0) >= 4 || db.checkins[d.date]?.aches === 'all';
    openSheet(`<h2>Make today easier</h2><p>What’s planned today is skipped, with no penalty.</p><div class="stack">${hurts ? '' : `<button class="btn quiet" data-act="easyDay" data-date="${d.date}" data-how="walk">15 minute walk</button>${lift && !db.active ? `<button class="btn quiet" data-act="easyDay" data-date="${d.date}" data-how="mini" data-id="${lift.id}"><span>Mini workout<br><small class="soft">1 set each: legs, press, row, hip thrust</small></span></button>` : ''}`}<button class="btn quiet" data-act="easyDay" data-date="${d.date}" data-how="rest">Rest</button><button class="btn quiet" data-act="closeSheet">Keep the plan</button></div>`);
  },
  lightStart() { R.startLight(db); toast('Lighter week started'); },
  lightEnd() { R.endLight(db); toast('Back to your normal plan'); },
  easyDay(d) {
    closeSheet();
    for (const i of L.dayItems(db, d.date).planned) if (i.status === 'planned' && !i.plan?.goal && !i.plan?.swap && !(d.how === 'mini' && i.kind === 'strength')) L.toggleSkip(db, i.plan?.id || i.id, d.date);
    if (d.how === 'mini') { wake(); db.active = L.startSession(db, d.id, new Date(), null, true); return go('session'); }
    if (d.how === 'walk') db.plan.push({ id: L.uid(), type: 'Walk', min: 15, date: d.date, swap: true });
    toast(d.how === 'rest' ? 'Today is a rest day' : 'Swapped for a 15 minute walk');
  },
  chartPick(d) { hikeUi.pick(d); },
  actRepeat: d => { db.act.repeat = !!d.v; },
  actEffort: d => { db.act.effort = db.act.effort === +d.n ? null : +d.n; },
  actPain: d => { db.act.pain = db.act.pain === +d.n ? null : +d.n; },
  goingStart(d) { const p = planned(d); begin(p.type, p.min, p.hike ? { hike: p.hike, parts: p.parts, breaks: p.breaks, tips: p.tips } : {}); },
  goingFromForm() {
    const a = db.act, type = (a.isOther ? a.other : a.type).trim();
    if (!type) return toast('Say what the activity is');
    db.act = null; begin(type, null);
  },
  goingToggle() { unlockAudio(); const g = db.going; if (g.since) { g.ms = L.elapsed(g); g.since = null; } else g.since = Date.now(); },
  goingFinish() {
    const g = db.going; g.ms = L.elapsed(g); g.since = null;
    actions.actNew({ mode: 'log', date: g.date });
    Object.assign(db.act, asType(g.type), { min: Math.max(1, Math.round(g.ms / 60000)), hike: g.hike, timed: true, back: 'going' });
  },
  goingDrop() { ask('Throw this away?', 'The time won’t be saved.', 'Throw away', () => { db.going = null; go('today'); }); },
  actCancel() { const b = db.act.back; db.act = null; go(b); },
  actSave() {
    const a = db.act, type = (a.isOther ? a.other : a.type).trim(), min = Math.round(Number(a.min)), distance = Number(a.distance) || null;
    if (!type) return toast('Say what the activity is');
    if (!(min >= 1 && min <= 1440)) return toast('Enter the minutes');
    if (a.mode === 'log' && (!a.date || a.date > now())) return toast('Pick a date that isn’t in the future');
    if (a.mode === 'plan') L.savePlan(db, { ...a, type, min }); else L.saveActivity(db, { ...a, type, min, distance: a.isOther || ['Elliptical', 'Yoga', 'Stretching', 'Pilates'].includes(type) ? null : distance });
    if (a.timed) db.going = null;
    db.act = null; toast(a.mode === 'plan' ? 'Added to your plan' : 'Activity saved'); go(a.timed ? 'today' : a.back);
  },
  actDelete() { const { id, back } = db.act; ask('Delete this activity?', 'It will be gone for good.', 'Delete', () => { db.activities = db.activities.filter(x => x.id !== id); db.act = null; go(back); }); },
  planRemove() {
    const { id, date, back } = db.act, p = db.plan.find(x => x.id === id);
    ask('Remove this from your plan?', p.date ? 'It’s only planned for this day.' : `It will stop repeating every ${DAYS[p.day]} from this day on. What you’ve already logged stays.`, 'Remove', () => { L.removePlan(db, id, date < now() ? now() : date); db.act = null; go(back); });
  },
  skip(d) { L.toggleSkip(db, d.id, d.date); },
  wizStart() {
    const weekly = db.plan.filter(p => !p.date && !p.to), cardio = weekly.filter(p => p.type !== 'Stretching'), days = L.daysOn(db, now()), per = {};
    for (const p of cardio) per[p.day] ??= { type: p.type, min: p.min };
    const cd = Object.keys(per).map(Number), strength = [...days.A, ...days.B];
    db.wiz = { step: 0, strength, cardio: cd.length || db.planned ? cd : L.spreadCardio(2, strength), kinds: cd.length ? [...new Set(Object.values(per).map(x => x.type))] : ['Walk'], isOther: false, other: '', min: cardio[0]?.min ?? 30, per,
      stretch: weekly.some(p => p.type === 'Stretching'), start: 'today' };
    go('setup');
  },
  wizCount(d) { const z = db.wiz, n = +d.n; if (z[d.k].length !== n) z[d.k] = d.k === 'strength' ? L.spreadStrength(n) : L.spreadCardio(n, z.strength); },
  wizDay(d) { toggle(db.wiz[d.k], +d.d); },
  wizKind(d) { toggle(db.wiz.kinds, d.t); },
  wizOther() { db.wiz.isOther = !db.wiz.isOther; },
  wizMin(d) { const z = db.wiz; z.min = clamp(z.min + d.dir * 5, 5, 240); Object.values(z.per).forEach(x => { x.min = z.min; }); },
  wizStretch: d => { db.wiz.stretch = !!d.v; },
  wizWhen: d => { db.wiz.start = d.v; },
  wizDayMin(d) { const x = db.wiz.per[d.d]; x.min = clamp(x.min + d.dir * 5, 5, 240); },
  wizStep(d) {
    const z = db.wiz, dir = +d.dir;
    if (dir > 0 && wizSteps(z)[z.step] === 'kinds' && !wizKinds(z).length) return toast('Pick at least one kind of cardio');
    z.step = clamp(z.step + dir, 0, wizSteps(z).length - 1);
    if (wizSteps(z)[z.step] === 'review' && z.cardio.length) wizFill(z);
    scrollTo(0, 0);
  },
  wizCancel() { db.wiz = null; go('week'); },
  wizSave() {
    const z = db.wiz, start = z.start === 'today' ? now() : nextMonday();
    L.applyWeek(db, { start, strength: z.strength, activities: wizActs(z) });
    db.wiz = null; db.planned = true; toast('Your week is planned'); go(start === now() ? 'week' : `week/${start}`);
  },
  how(d) { openSheet(`<h2>${esc(L.exById(db, d.id).name)}</h2>${howHtml(d.id)}<button class="btn" data-act="closeSheet">Got it</button>`); },
  endEarly() {
    openSheet(`<h2>End this workout?</h2><p>You can save what you’ve done so far, or throw it away.</p><div class="stack"><button class="btn" data-act="toFinish">Rate and save</button><button class="btn danger" data-act="dropSession">Throw it away</button><button class="btn quiet" data-act="closeSheet">Keep going</button></div>`);
  },
  toFinish() { closeSheet(); const a = db.active; pauseWalk(a); a.timer = null; a.i = a.steps.length + 1; },
  dropSession() { closeSheet(); db.active = null; lock?.release(); go('today'); },
  finish() {
    const a = db.active;
    const s = { id: a.id, templateId: a.templateId, version: a.version, date: a.date, startedAt: a.startedAt, endedAt: new Date().toISOString(), minutes: a.minutes ?? null, ...(a.mini ? { mini: true } : {}),
      steps: a.steps.map(({ now, ...rest }) => rest), walkMin: Math.round(walkMs(a) / 60000), effort: a.effort, pain: a.pain };
    db.sessions.push(s);
    L.updateSuggestions(db, s);
    db.active = null; lock?.release(); toast('Workout saved'); go('today');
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

  async exportJson() {
    if (!await share(`workout-backup-${now()}.json`, 'application/json', JSON.stringify(db))) return;
    db.lastBackup = now(); db.backupLater = null; save(); render(); toast('Backup saved');
  },
  backupLater() { db.backupLater = L.addDays(now(), 3); },
  exportCsv: () => db.sessions.length || db.activities.length || Object.keys(db.notes).length ? share(`workouts-${L.ymd(new Date())}.csv`, 'text/csv', L.toCsv(db)) : toast('Nothing to export yet'),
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
// Typed text is saved as it goes, without a redraw that would interrupt typing.
document.addEventListener('input', ev => {
  const k = ev.target.dataset.input, v = ev.target.value;
  if (k === 'chat') { chat.draft = v; saveChat(); return; }
  const ab = ev.target.dataset.about;
  if (ab) { db.about[ab] = v; save(); return; }
  const hf = ev.target.dataset.hike;
  if (hf) { db.hikeForm.goal[hf] = v; save(); return; }
  if (k === 'note') { if (v.trim()) db.notes[ev.target.dataset.date] = v; else delete db.notes[ev.target.dataset.date]; }
  else if (k === 'wizOther') db.wiz.other = v;
  else if (k && db.act) db.act[k] = v;
  if (k) save();
});
document.addEventListener('change', ev => {
  const c = ev.target.dataset.change;
  // No redraw here: it would close the phone's date picker.
  if (c === 'pastDate') { db.past.date = ev.target.value; $('#sameDay').textContent = sameDay(db.past); }
  if (c === 'pastTook') { const n = Math.round(Number(ev.target.value)); db.past.tookMin = n > 0 ? Math.min(n, 240) : null; }
  if (c === 'hikeDate') { db.hikeForm.goal.date = ev.target.value; $('#hikeStartNote').textContent = hikeUi.startNote(ev.target.value); }
  if (c === 'hikeDay') { db.hikeForm.days[ev.target.dataset.k] = +ev.target.value; save(); render(); return; }
  if (c === 'hikeCheck') toggle(db.hike.checks, ev.target.dataset.k);
  if (c === 'wizType') { db.wiz.per[ev.target.dataset.d].type = ev.target.value; save(); render(); return; }
  if (c) save();
  if (ev.target.name === 'loadType') syncForm();
});
document.addEventListener('submit', ev => {
  ev.preventDefault();
  const f = new FormData(ev.target);
  if (ev.target.id === 'chatForm') return void sendMessage(chat.draft);
  if (ev.target.id === 'codeForm') return void startChat(f.get('code').trim());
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
    const e = { id: id === 'new' ? L.uid() : id, name, area: f.get('area'), loadType: type, equipment: { none: 'none', lb: 'dumbbells', bar: 'gym', band: 'bands', wall: 'wall' }[type],
      load: type === 'lb' || type === 'bar' ? Number(f.get('lb')) || 0 : type === 'band' || type === 'wall' ? +f.get(type) : 0, unit: f.get('unit'), perSide: !!f.get('perSide'),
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
function syncForm() { const f = $('#exForm'); if (f) f.querySelectorAll('[data-for]').forEach(l => l.hidden = l.dataset.for !== f.elements.loadType.value.replace('bar', 'lb')); }
$('#importFile').addEventListener('change', async ev => {
  const file = ev.target.files[0]; ev.target.value = ''; if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (raw?.kind === 'about-me') return ask('Load these details?', 'Your goals, health and food notes in About me will be replaced. Workouts and everything you’ve logged stay as they are.', 'Load', () => {
      for (const [k, v] of Object.entries(raw.about ?? {})) if (typeof v === 'string') db.about[k] = v.slice(0, 3000);
      if (Array.isArray(raw.weights)) db.profile.weights = [...new Set([...db.profile.weights, ...raw.weights.filter(w => w > 0 && w <= 500)])].sort((a, b) => a - b);
      toast('Details loaded'); go('about');
    }, false);
    const data = L.checkBackup(raw);
    ask('Replace everything with this backup?', `It has ${data.sessions.length} strength workouts and ${data.activities?.length || 0} other activities. What’s in the app now will be replaced.`, 'Replace', () => { db = data; L.upgrade(db); db.lastBackup = now(); loadFailed = false; toast('Backup imported'); go('today'); });
  } catch { toast('That file is not a backup from this app.'); }
});

function tickGoing() {
  const g = db.going; if (!g) return;
  const ms = L.elapsed(g), goal = g.goal * 60000, bar = $('[data-bar]');
  document.querySelectorAll('[data-clock=going]').forEach(e => e.textContent = clock(ms));
  if (bar) bar.style.setProperty('--p', `${Math.min(100, ms / goal * 100)}%`);
  if (g.parts) {
    let left = ms / 1000, i = 0; while (i < g.parts.length - 1 && left >= g.parts[i].sec) left -= g.parts[i++].sec;
    const p = g.parts[i], set = (k, t) => { const e = $(`[data-part=${k}]`); if (e && e.textContent !== t) e.textContent = t; }, end = left >= p.sec;
    set('name', end ? 'All done' : p.of ? `${p.name}, ${p.of}` : p.name); set('left', clock(Math.max(0, p.sec - left) * 1000 + 999)); set('next', g.parts[i + 1] ? `Next: ${g.parts[i + 1].name.toLowerCase()}` : '');
    if ((g.part ?? 0) !== i) { g.part = i; save(); if (left < 3) chime(); }
  }
  const stop = g.breaks?.findLast(b => ms >= b.at * 60000);
  if (stop && (g.told ?? 0) < stop.at) { g.told = stop.at; save(); if (ms - stop.at * 60000 < 60000) { chime(); toast(stop.text); } }
  if (g.goal && !g.reached && ms >= goal) { g.reached = true; save(); if (ms - goal < 3000) chime(); toast(`${g.goal} minutes done`); }
}
function tick() {
  tickGoing();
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
  if (updateReady && !['session', 'exercise', 'add', 'act', 'day', 'setup', 'chat', 'hikeset', 'checkin', 'about'].includes(route()[0]) && !$('#sheet').open) { updateReady = false; location.reload(); }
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
