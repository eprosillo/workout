// Screens for the hiking plan. They only return HTML; app.js handles the taps.
import * as L from './logic.js';
import * as H from './hike.js';
import * as R from './recovery.js';

const LABEL = { A: 'Strength, Workout A', cardio: 'Cardio', flex: 'Pilates or yoga', easy: 'Easy walk', B: 'Strength, Workout B', light: 'Easy cardio', long: 'Long walk' };
export const dur = m => m < 100 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
const CHECKS = [['energy', 'Energy', 'Very low', 'Great'], ['sleep', 'Sleep', 'Poor', 'Great']];
// Saved on the same 0 to 10 scale as workouts; 4 and up counts as real pain.
const PAIN = [[0, 'None', 'no pain'], [2, 'A little', 'a little pain'], [5, 'It bothers me', 'pain that bothers you'], [8, 'A lot', 'a lot of pain']];
const ACHES = [['none', 'No aches'], ['some', 'Sore in a few spots'], ['all', 'Aches all over']];
const CRAVINGS = [['hungry', 'Hungry'], ['tired', 'Tired'], ['stress', 'Stressed'], ['enjoy', 'It just sounds good']];

// ui: { esc, chip, stepper, options, longDate, niceDate, scaleHtml, now, DAYS, chart }
export function hikeScreens(ui, getDb) {
  const { esc, chip, stepper, options, longDate, niceDate, scaleHtml, now, DAYS } = ui;
  const on = () => { const db = getDb(); return db.hike && !db.hike.ended ? db.hike : null; };
  const over = () => on() && on().goal.date < now();
  const num = v => Number(v).toLocaleString();
  const short = d => L.parseYmd(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const go = (to, text, cls = 'quiet') => `<button class="btn ${cls}" data-act="go" data-to="${to}">${text}</button>`;
  const weekStart = n => L.addDays(H.hikeStart(on().goal.date), (n - 1) * 7);
  const altitude = a => Number(a) >= 2000;

  function weekLine(date) {
    const db = getDb(), n = H.hikeWeekNo(db, date) ?? (on() ? L.weekOf(date).map(d => H.hikeWeekNo(db, d)).find(Boolean) : null);
    if (!n) return '';
    return `<button class="phase" data-act="go" data-to="hike"><b>Week ${n} of ${H.WEEKS}</b><span>${n === H.WEEKS ? 'Hike week' : H.isEasy(n) ? 'Easier week' : H.phaseOf(n).name}</span></button>`;
  }

  function setup() {
    const db = getDb(), z = db.hikeForm; if (!z) return null;
    const by = {}; for (const [k, d] of Object.entries(z.days)) (by[d] ||= []).push(k);
    const start = z.goal.date ? H.hikeStart(z.goal.date) : '', left = z.goal.date ? H.weekNo(z.goal.date, now()) : 0;
    const other = db.plan.filter(p => !p.date && !p.to), after = (z.days.long + 6) % 7, clash = z.days.A === z.days.B || [z.days.A, z.days.B].includes(after);
    const free = 7 - Object.keys(by).length;
    return `<button class="link" data-act="hikeCancel">Cancel</button><h1>${z.edit ? 'Change the hiking plan' : 'Train for a hike'}</h1>
    <p class="soft">${z.edit ? 'Changes start today. Earlier weeks stay as they were.' : 'A 35 week plan that builds up to a hike of 4 to 6 hours. It fills in your week for you.'}</p>
    <label class="field"><span>Date of the hike</span><input type="date" data-change="hikeDate" min="${L.addDays(now(), 1)}" value="${esc(z.goal.date)}" required></label>
    <p class="note" id="hikeStartNote">${startNote(z.goal.date)}</p>
    <h2>The trail</h2><p class="soft small">Leave blank what you don’t know yet.</p>
    <label class="field"><span>Name</span><input data-hike="trail" value="${esc(z.goal.trail)}" maxlength="60" autocomplete="off"></label>
    <div class="row three">${[['km', 'Distance, km'], ['gain', 'Climb, m'], ['altitude', 'Highest point, m']].map(([k, t]) => `<label class="field"><span>${t}</span><input data-hike="${k}" type="number" inputmode="decimal" min="0" step="any" value="${esc(z.goal[k])}"></label>`).join('')}</div>
    <h2>Your week</h2><p class="soft small">Pick the day for each session. You can still move one in any single week.</p>
    ${Object.keys(LABEL).map(k => `<label class="pickday"><span>${LABEL[k]}${k === 'flex' || k === 'easy' ? '<small>Optional</small>' : ''}</span><select data-change="hikeDay" data-k="${k}">${options([1, 2, 3, 4, 5, 6, 0].map(d => [d, DAYS[d]]), z.days[k])}</select></label>`).join('')}
    ${clash ? '<p class="note">Your legs will be fresher with no strength the day before the long walk, and the two strength workouts on different days.</p>' : ''}${free ? `<p class="soft small">${free} ${free === 1 ? 'day is' : 'days are'} free.</p>` : ''}
    <p class="soft small">From week 9, a short midweek strength session takes the Pilates day, and Pilates takes the easy walk’s day.</p>
    ${z.edit ? '' : `<h2 id="rq">Match your workouts to the plan?</h2><p class="soft small">Workout A gets a dumbbell row instead of the chest press. Workout B gets good mornings instead of bicep curls. Your current versions are kept.</p><div class="chips" role="group" aria-labelledby="rq">${chip('Yes', z.routine, 'hikeSet', 'data-k="routine" data-v="1"')}${chip('No', !z.routine, 'hikeSet', 'data-k="routine" data-v=""')}</div>
    ${other.length ? `<h2 id="oq">Keep your other weekly activities?</h2><p class="soft small">${other.map(p => `${esc(p.type)} on ${DAYS[p.day]}`).join(', ')}</p><div class="chips" role="group" aria-labelledby="oq">${chip('Stop them when the plan starts', !z.keep, 'hikeSet', 'data-k="keep" data-v=""')}${chip('Keep them too', z.keep, 'hikeSet', 'data-k="keep" data-v="1"')}</div>` : ''}`}
    <p style="margin-top:26px"><button class="btn big" data-act="hikeSave">${z.edit ? 'Save changes' : 'Start the plan'}</button></p>`;
  }
  function startNote(date) {
    if (!date) return 'Pick the date of the hike.';
    const n = H.weekNo(date, now());
    if (n < 1) return `The plan starts ${longDate(H.hikeStart(date))}, 35 weeks before the hike.`;
    return `That’s less than 35 weeks away, so you’d start in week ${n}. Long walks still begin short and grow little by little.${n > 15 ? ' There may not be enough time to build up to the full distance.' : ''}`;
  }

  function trailText(g) {
    return [g.trail && esc(g.trail), g.km && `${num(g.km)} km`, g.gain && `${num(g.gain)} m of climbing`, g.altitude && `up to ${num(g.altitude)} m high`].filter(Boolean).join(', ');
  }
  function hike() {
    const db = getDb(), h = on(); if (!h) return null;
    const g = h.goal, left = H.daysUntil(now(), g.date), n = H.hikeWeekNo(db, now()), next = H.hikeWeekNo(db, L.addDays(now(), 7)), long = H.longWalks(db, now()), trail = trailText(g);
    const at = n ?? 0, ph = n && H.phaseOf(n), step = hinge(), idx = H.HINGE.findLastIndex(s => { const i = L.current(db.templates.B).main.find(x => x.exId === s.exId); return i && (i.load > s.load || (i.load === s.load && i.reps >= s.reps)); });
    return `<button class="link" data-act="go" data-to="week">Back to week</button>
    <div class="goal"><span>${left > 0 ? num(left) : left === 0 ? 'Today' : 'Done'}</span><div><h1>${left > 0 ? `${left === 1 ? 'day' : 'days'} to your hike` : left === 0 ? 'is hike day' : 'You made it here'}</h1><p>${longDate(g.date)}</p></div></div>
    <p>${trail || '<span class="soft">No trail chosen yet.</span>'}</p>
    ${altitude(g.altitude) ? '<p class="note">This trail is high. Arrive 2 or 3 days early to get used to the altitude, and go slower than you do at home.</p>' : ''}
    ${left < 0 ? '<p class="note">The plan has ended. You can start a new one with a new date.</p>' : ''}
    ${left >= 0 && left <= 14 ? taper(h) : ''}
    ${left < 0 ? '' : `<h2>${ph ? `Week ${n}, ${ph.name}` : `Starts ${longDate(H.hikeStart(g.date))}`}</h2>${ph ? `<p class="soft">${ph.aim}.${H.isEasy(n) ? H.isTaper(n) ? ' Do less in these last two weeks so you arrive rested.' : ' This is an easier week: 2 sets, less cardio and a shorter long walk.' : ''}</p>` : ''}`}
    <ol class="phases">${H.PHASES.map(p => { const done = Math.min(1, Math.max(0, (at - p.from + (n ? 1 : 0)) / (p.to - p.from + 1))); return `<li style="--p:${left < 0 ? 100 : done * 100}%" ${ph === p ? 'aria-current="step"' : ''}><i></i><b>${p.name}</b><span>${short(weekStart(p.from))} to ${short(p.to === H.WEEKS ? g.date : L.addDays(weekStart(p.to), 6))}</span><span>${p.from === 31 ? 'Long walks up to' : 'Long walk up to'} ${dur(Math.max(...H.LONG.slice(p.from - 1, p.to)))}</span></li>`; }).join('')}</ol>
    ${n && n < H.WEEKS ? `<h2>Long walk this week</h2><div class="card"><p class="big">${dur(long[n].min)}</p>${long[n].min < long[n].plan ? `<p class="soft small">${esc(H.hikeSession(db, 'long', n, long).why)}</p>` : ''}<ul class="tips">${H.longRules(n).map(t => `<li>${t}</li>`).join('')}</ul>${next && next < H.WEEKS ? `<p class="soft small" style="margin:0">Next week: ${dur(long[next].min)}${H.isEasy(next) ? ', an easier week' : ''}</p>` : ''}</div>` : ''}
    <div class="row" style="margin-top:14px">${go('progress', 'See progress')}<button class="btn quiet" data-act="hikeEdit">Change plan</button></div>
    ${step}
    <h2>Deadlift steps</h2><p class="soft small">It gets harder in steps. Good form comes first, so move on only when the current one feels solid.</p><ul class="list">${H.HINGE.map((s, i) => { const e = L.exById(db, s.exId); return `<li><div><span><b>${esc(e.name)}</b><small>${s.when}</small></span><span class="end">${i === idx ? 'Now' : i < idx ? 'Done' : e.loadType === 'none' ? `${s.reps} reps` : L.fmtLoad(e.loadType, s.load)}</span></div></li>`; }).join('')}</ul>
    <details class="card" style="margin-top:20px"><summary><b>All 35 weeks</b></summary><table class="weeks"><thead><tr><th>Week of</th><th>Long walk</th><th></th></tr></thead><tbody>${H.LONG.map((m, i) => `<tr ${i + 1 === n ? 'class="is-now"' : ''}><td>${short(weekStart(i + 1))}</td><td>${i + 1 === H.WEEKS ? 'The hike' : dur(m)}</td><td class="soft">${i + 1 === H.WEEKS ? '' : H.isEasy(i + 1) ? 'Easier' : ''}</td></tr>`).join('')}</tbody></table></details>
    <button class="link" data-act="hikeStop">Stop the hiking plan</button>`;
  }
  function taper(h) {
    return `<div class="card"><h2 style="margin-top:0">Pack for the hike</h2>${H.CHECKLIST.map(([k, t]) => `<label class="check"><input type="checkbox" data-change="hikeCheck" data-k="${k}" ${h.checks.includes(k) ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  }
  function hinge() {
    const db = getDb(), s = on() && !R.noProgress(db, now()) && H.hingeStep(db, now()); if (!s) return '';
    const e = L.exById(db, s.exId), was = L.exById(db, s.now), same = s.exId === s.now;
    return `<div class="card" style="margin-top:14px"><p><b>Next deadlift step: ${esc(e.name)}</b><br><span class="soft">${s.reps} reps${e.loadType === 'none' ? '' : `, ${L.fmtLoad(e.loadType, s.load)}`}, ${same ? 'the same exercise, a bit harder' : `instead of ${esc(was.name.toLowerCase())} in ${esc(db.templates.B.name)}`}. Switch when ${esc(was.name.toLowerCase())} feels solid.</span></p><div class="row"><button class="btn" data-act="hingeYes">Switch</button><button class="btn quiet" data-act="hingeNo" data-i="${s.i}">Not yet</button></div></div>`;
  }

  // What to do in a session, under its card
  const tips = p => p?.tips ? `<details class="how"><summary>How to do it</summary><ul class="tips">${p.tips.map(t => `<li>${t}</li>`).join('')}</ul></details>` : '';

  /* today: the plan's line, tomorrow's heads-up and the check-in */
  function today() {
    const db = getDb(), h = on(); if (!h || over()) return `${careCard(now())}${lowNow(now()) ? checkCard(now()) : ''}`;
    const d = now(), n = H.hikeWeekNo(db, d), left = H.daysUntil(d, h.goal.date), soon = n && L.dayItems(db, L.addDays(d, 1)).planned.find(i => i.plan?.hike === 'long' && i.status === 'planned');
    return `${soon ? `<p class="note"><b>Tomorrow: ${soon.plan.goal ? 'the hike' : `long walk, ${dur(soon.plan.min)}`}.</b> ${n >= 18 ? 'Get your food, water and pack ready tonight.' : 'Drink plenty of water today.'}</p>` : ''}
    ${left >= 0 && left <= 14 ? `<div class="note"><p><b>${left ? `${left} ${left === 1 ? 'day' : 'days'} to go.` : 'It’s hike day.'}</b> ${left ? 'Keep everything short and easy now. Rest is part of the plan.' : 'Start slow and enjoy it.'}</p><button class="link" data-act="go" data-to="hike">Open the packing list</button></div>` : ''}${careCard(d)}${lowNow(d) ? checkCard(d) : ''}`;
  }
  // The check-in sits below her sessions, unless it has an easier day to offer.
  const canSwap = d => L.dayItems(getDb(), d).planned.some(i => i.status === 'planned' && !i.plan?.optional && !i.plan?.goal && !i.plan?.swap);
  const lowNow = d => H.lowDay(getDb().checkins[d]) && canSwap(d);
  const habits = () => !lowNow(now()) ? checkCard(now()) : '';
  /* lighter weeks and all-over aches */
  function careCard(d) {
    const db = getDb(), r = R.recovery(db, d);
    if (R.lightOn(db, d)) { const left = H.daysUntil(d, db.light.to); return `<div class="note"><p><b>Lighter week${left ? ` until ${longDate(db.light.to)}` : ', last day'}.</b> One set of each exercise with lighter weights, short walks, and no running, hot yoga or vest.</p>${r?.state === 'all' ? care : ''}<button class="link" data-act="lightEnd">Go back to normal early</button></div>`; }
    if (R.lightEnded(db, d)) return `<div class="card"><p><b>Your lighter week is done.</b><br><span class="soft">Repeat it if you’re not feeling like yourself yet. That’s normal.</span></p><div class="row"><button class="btn" data-act="lightEnd">I’m ready to go back</button><button class="btn quiet" data-act="lightStart">Repeat it</button></div></div>`;
    if (r?.state === 'all') return `<div class="note warn"><p><b>Aches all over mean it’s time to back off.</b></p>${care}<button class="btn" data-act="lightStart">Start a lighter week</button></div>`;
    return r && !lowNow(d) ? `<div class="note"><p>${r.why}. Keep things the same or do less until that passes.</p><button class="link" data-act="lightStart">Take a lighter week</button></div>` : '';
  }
  const care = '<p>If the aches or exhaustion came back or don’t ease, contact your clinician. Get urgent care for severe muscle pain, marked weakness or swelling, or very dark urine.</p>';
  const said = c => [...CHECKS.filter(([k]) => c[k]).map(([k, t]) => `${t.toLowerCase()} ${c[k]} of 5`), c.aches ? ACHES.find(a => a[0] === c.aches)[1].toLowerCase() : '', PAIN.find(p => p[0] === c.pain)?.[2], c.walk ? 'morning walk done' : '', c.stretch ? 'stretching done' : ''].filter(Boolean).join(', ');
  function checkCard(d) {
    const db = getDb(), c = db.checkins[d] || {}, text = said(c);
    return `<div class="card checkin">${text ? `<p style="margin:0">You said: ${text}.</p><button class="link" data-act="go" data-to="checkin/${d}">Change your check-in</button>` : `<button class="btn quiet" data-act="go" data-to="checkin/${d}">How do you feel today?</button>`}
    ${lowNow(d) ? `<div class="note"><p>${(c.pain ?? 0) >= 4 ? 'Pain is a reason to stop, not to push through. If it doesn’t go away, see your doctor.' : 'Sounds like a low day. An easy one counts too.'}</p><button class="btn quiet" data-act="lowDay" data-date="${d}">Make today easier</button>${R.recovery(db, d) && !R.lightOn(db, d) && c.aches !== 'all' ? '<button class="link" data-act="lightStart">Take a lighter week</button>' : ''}</div>` : ''}</div>`;
  }
  function checkin(arg) {
    const db = getDb(), d = /^\d{4}-\d\d-\d\d$/.test(arg || '') && arg <= now() ? arg : now(), c = db.checkins[d] || {};
    return `<button class="link" data-act="go" data-to="${d === now() ? 'today' : `day/${d}`}">Back</button><h1>Check in</h1><p class="soft">${longDate(d)}. Everything is optional.</p>
    ${CHECKS.map(([k, t, lo, hi]) => `<h2 id="c-${k}">${t}</h2><div class="scale five" role="group" aria-labelledby="c-${k}">${[1, 2, 3, 4, 5].map(v => `<button data-act="checkSet" data-k="${k}" data-n="${v}" data-date="${d}" aria-pressed="${c[k] === v}">${v}</button>`).join('')}</div><div class="ends"><span>${lo}</span><span>${hi}</span></div>`).join('')}
    <h2 id="c-aches">Aches</h2><div class="chips" role="group" aria-labelledby="c-aches">${ACHES.map(([v, t]) => chip(t, c.aches === v, 'checkSet', `data-k="aches" data-n="${v}" data-date="${d}"`)).join('')}</div>
    <h2 id="c-pain">Pain, including your back</h2><div class="chips" role="group" aria-labelledby="c-pain">${PAIN.map(([v, t]) => chip(t, c.pain === v, 'checkSet', `data-k="pain" data-n="${v}" data-date="${d}"`)).join('')}</div>
    <h2 id="c-done">Done today</h2><div class="chips" role="group" aria-labelledby="c-done">${chip('Morning walk', !!c.walk, 'habit', `data-k="walk" data-date="${d}"`)}${chip('Stretching', !!c.stretch, 'habit', `data-k="stretch" data-date="${d}"`)}</div>
    <p style="margin-top:22px">${go(d === now() ? 'today' : `day/${d}`, 'Done', 'big')}</p>`;
  }

  /* ---------- food and about me: everything here is typed in or loaded by her ---------- */
  const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
  // A snack is hidden when it names something on her avoid list.
  function snacks(about) {
    const avoid = lines(about.avoid).map(x => x.toLowerCase().replace(/\(.*\)/, '').trim()).filter(x => x.length > 2);
    return lines(about.snacks).filter(s => { const low = ` ${s.toLowerCase().replace(/[^\p{L}\p{N}-]+/gu, ' ')} `; return !avoid.some(a => low.includes(` ${a} `) && !low.includes(` no ${a} `)); });
  }
  const list = l => `<ul class="tips">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  function food() {
    const db = getDb(), a = db.about, d = now(), c = db.checkins[d] || {}, ok = snacks(a), none = !a.meals && !a.snacks && !a.tips;
    return `<button class="link" data-act="go" data-to="profile">Back</button><h1>Meals and snacks</h1><p class="soft">Portions, not numbers. No counting here.</p>
    ${none ? '<div class="note"><p>Add the meals and snacks that work for you, and they’ll show up here.</p></div>' : ''}
    ${a.meals ? `<h2>A good plate</h2><div class="card">${list(lines(a.meals))}</div>` : ''}
    ${ok.length ? `<h2>Snacks that work for you</h2><div class="card">${list(ok)}</div>` : ''}
    <h2 id="cr">Having a craving?</h2><p class="soft small">What’s behind it? There’s no wrong answer.</p><div class="chips" role="group" aria-labelledby="cr">${CRAVINGS.map(([k, t]) => chip(t, c.craving === k, 'checkSet', `data-k="craving" data-n="${k}" data-date="${d}"`)).join('')}</div>
    ${c.craving ? `<p class="note">${{ hungry: 'Then eat. Have your planned snack, in a bowl and sitting down. If this happens often, make dinner a bit bigger.', tired: 'Cravings are stronger after poor sleep. Have your snack if you want it, and try for an early night.', stress: 'A short walk, some stretching or a warm tea may help. If you still want the snack, sit down and enjoy it.', enjoy: 'That’s a good enough reason. Put it in a bowl, sit down and enjoy it.' }[c.craving]}</p>` : ''}
    ${a.tips ? `<h2>Good to remember</h2><div class="card">${list(lines(a.tips))}</div>` : ''}
    ${a.avoid || a.limit ? `<h2>Skip or limit</h2><div class="card">${a.avoid ? `<p><b>Skip:</b> ${esc(lines(a.avoid).join(', '))}</p>` : ''}${a.limit ? `<p style="margin:0"><b>Limit:</b> ${esc(lines(a.limit).join(', '))}</p>` : ''}</div>` : ''}
    <p style="margin-top:20px">${go('about', 'Edit these lists')}</p>`;
  }
  const FIELDS = [['goals', 'Goals'], ['health', 'Health notes', 'What a trainer should know'], ['meals', 'A good plate'], ['snacks', 'Snacks that work'], ['avoid', 'Foods to skip', 'Snacks that name one of these are hidden'], ['limit', 'Foods to limit'], ['tips', 'Food reminders']];
  function about() {
    const db = getDb();
    return `<button class="link" data-act="go" data-to="profile">Back</button><h1>About me</h1><p class="soft">Saved only on this phone and in your backups. One thing per line.</p>
    <label class="field"><span>Best time to work out</span><input type="time" data-about="time" value="${esc(db.about.time || '')}"></label>
    ${FIELDS.map(([k, t, hint]) => `<label class="field"><span>${t}</span>${hint ? `<small class="soft">${hint}</small>` : ''}<textarea data-about="${k}" rows="${Math.min(9, Math.max(3, lines(db.about[k]).length + 1))}" maxlength="3000">${esc(db.about[k] || '')}</textarea></label>`).join('')}<p class="soft small">Saved as you type.</p>`;
  }

  /* ---------- progress ---------- */
  const W = 340, HT = 170, PAD = 34;
  let bar = null, exPick = null;
  const pick = d => { if (d.ex) exPick = d.ex; else bar = `${d.c}-${d.i}`; };
  const grid = (max, step, fmt) => Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map(v => { const y = HT - v / max * (HT - 12); return `<line class="g" x1="${PAD}" x2="${W}" y1="${y}" y2="${y}"/><text x="${PAD - 6}" y="${y + 4}" text-anchor="end">${fmt(v)}</text>`; }).join('');
  const barPath = (x, y, w, h) => { const r = Math.min(4, w / 2, h); return `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`; };
  const table = (head, rows) => `<details class="how"><summary>See the numbers</summary><table class="weeks"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
  const svg = (label, body, h = HT + 22) => `<svg class="chart" viewBox="0 -4 ${W} ${h + 4}" role="img" aria-label="${esc(label)}">${body}</svg>`;

  function longChart() {
    const db = getDb(), long = H.longWalks(db, now()), weeks = Array.from({ length: H.WEEKS - 1 }, (_, i) => i + 1), bw = (W - PAD) / weeks.length, max = 300, y = m => HT - Math.min(m, max) / max * (HT - 12);
    const n = H.weekNo(on().goal.date, now()), sel = +(bar?.startsWith('long-') ? bar.slice(5) : 0) || Math.min(34, Math.max(1, n));
    const line = weeks.map(k => `${k === 1 ? 'M' : 'L'}${PAD + (k - 1) * bw} ${y(H.LONG[k - 1])}H${PAD + k * bw}`).join('');
    const months = weeks.map(k => { const d = weekStart(k), m = L.parseYmd(d); return k === 1 || m.getDate() <= 7 ? `<text x="${PAD + (k - 1) * bw}" y="${HT + 17}">${m.toLocaleDateString(undefined, { month: 'narrow' })}</text>` : ''; }).join('');
    return `<h2>Long walks</h2><div class="card"><p class="readout"><b>${short(weekStart(sel))}</b> ${long[sel].done ? `You walked ${dur(long[sel].done)}` : sel >= n ? 'Still to come' : 'No long walk logged'}. Plan: ${dur(H.LONG[sel - 1])}.</p>
    ${svg('Longest walk each week next to the plan', `${grid(max, 60, v => `${v / 60} h`)}${weeks.map(k => long[k].done ? `<path class="bar" d="${barPath(PAD + (k - 1) * bw + 1, y(long[k].done), bw - 2, HT - y(long[k].done))}"/>` : '').join('')}<path class="planline" d="${line}"/>${months}<rect class="selbar" x="${PAD + (sel - 1) * bw}" y="0" width="${bw}" height="${HT}"/>${weeks.map(k => `<rect class="hit" data-act="chartPick" data-c="long" data-i="${k}" x="${PAD + (k - 1) * bw}" y="0" width="${bw}" height="${HT}"/>`).join('')}`)}
    <p class="legend"><span><i class="k-bar"></i>Your longest walk</span><span><i class="k-line"></i>Plan</span></p>
    ${table(['Week of', 'You', 'Plan'], weeks.map(k => [short(weekStart(k)), long[k].done ? dur(long[k].done) : '', dur(H.LONG[k - 1])]))}</div>`;
  }
  function consistency() {
    const db = getDb(), mon = L.weekOf(now())[0], first = L.weekOf(db.since)[0];
    const rows = Array.from({ length: 12 }, (_, i) => L.addDays(mon, (i - 11) * 7)).filter(d => d >= first).map(d => { const s = L.weekSummary(db, d, now()); return { d, done: s.done, planned: s.planned }; });
    const top = Math.max(4, ...rows.map(r => r.planned)), bw = Math.min(44, (W - PAD) / Math.max(rows.length, 1)), y = v => HT - v / top * (HT - 12), sel = bar?.startsWith('done-') ? Math.min(rows.length - 1, +bar.slice(5)) : rows.length - 1, s = rows[sel];
    return `<h2>Sessions done</h2><div class="card"><p class="readout"><b>${short(s.d)}</b> ${s.done} of ${s.planned} planned sessions done.</p>
    ${svg('Planned sessions done each week', `${grid(top, 2, v => v)}${rows.map((r, i) => { const x = PAD + i * bw + 3, w = bw - 6; return `${r.planned ? `<path class="track" d="${barPath(x, y(r.planned), w, HT - y(r.planned))}"/>` : ''}${r.done ? `<path class="bar" d="${barPath(x, y(r.done), w, HT - y(r.done))}"/>` : ''}${i === 0 || i === rows.length - 1 ? `<text x="${x + (i ? w : 0)}" y="${HT + 17}" ${i ? 'text-anchor="end"' : ''}>${short(r.d)}</text>` : ''}<rect class="hit" data-act="chartPick" data-c="done" data-i="${i}" x="${PAD + i * bw}" y="0" width="${bw}" height="${HT}"/>`; }).join('')}<rect class="selbar" x="${PAD + sel * bw}" y="0" width="${bw}" height="${HT}"/>`)}
    <p class="legend"><span><i class="k-bar"></i>Done</span><span><i class="k-track"></i>Planned</span></p>
    ${table(['Week of', 'Done', 'Planned'], rows.map(r => [short(r.d), r.done, r.planned]))}</div>`;
  }
  function strength() {
    const db = getDb(), by = new Map();
    for (const s of [...db.sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) for (const st of s.steps) {
      if (st.block !== 'main' || !st.log.length || !['lb', 'bar'].includes(st.loadType)) continue;
      const best = [...st.log].sort((a, b) => b.load - a.load || b.reps - a.reps)[0];
      if (!by.has(st.exId)) by.set(st.exId, { name: st.name, pts: [] });
      by.get(st.exId).pts.push({ d: s.date, load: best.load, reps: best.reps });
    }
    if (!by.size) return '<h2>Weights</h2><p class="soft">Your weights show up here after your first strength workout.</p>';
    const id = by.has(exPick) ? exPick : by.keys().next().value, { name, pts } = by.get(id), all = pts.slice(-20);
    const top = Math.ceil((Math.max(...all.map(p => p.load)) + 4) / 5) * 5, y = v => HT - v / top * (HT - 12), t = d => Date.parse(d), a = t(all[0].d), z = t(all.at(-1).d), x = d => a === z ? (PAD + W) / 2 : PAD + 10 + (t(d) - a) / (z - a) * (W - PAD - 22);
    const sel = bar?.startsWith('load-') ? Math.min(all.length - 1, +bar.slice(5)) : all.length - 1, p = all[sel];
    return `<h2 id="wx">Weights</h2><div class="chips" role="group" aria-labelledby="wx">${[...by].map(([k, v]) => chip(v.name, k === id, 'chartPick', `data-ex="${esc(k)}"`)).join('')}</div><div class="card" style="margin-top:12px"><p class="readout"><b>${short(p.d)}</b> ${esc(name)}, ${p.load} lb for ${p.reps} reps.</p>
    ${svg(`Heaviest set of ${name} in each workout`, `${grid(top, top > 30 ? 20 : 5, v => v)}<path class="trend" d="${all.map((q, i) => `${i ? 'L' : 'M'}${x(q.d)} ${y(q.load)}`).join('')}"/>${all.map((q, i) => `<circle class="dot ${i === sel ? 'on' : ''}" cx="${x(q.d)}" cy="${y(q.load)}" r="${i === sel ? 6 : 4}"/><circle class="hit" data-act="chartPick" data-c="load" data-i="${i}" cx="${x(q.d)}" cy="${y(q.load)}" r="16"/>`).join('')}<text x="${PAD}" y="${HT + 17}">${short(all[0].d)}</text>${a === z ? '' : `<text x="${W}" y="${HT + 17}" text-anchor="end">${short(all.at(-1).d)}</text>`}`)}
    <p class="soft small" style="margin:6px 0 0">Heaviest set each workout, in pounds.</p>${table(['Date', 'Weight', 'Reps'], all.map(q => [short(q.d), `${q.load} lb`, q.reps]))}</div>`;
  }
  const progress = () => `<button class="link" data-act="go" data-to="${on() ? 'hike' : 'history'}">Back</button><h1>Progress</h1><p class="soft">Tap a chart to see one week or workout.</p>${on() ? longChart() : ''}${consistency()}${strength()}`;

  return { setup, startNote, hike, weekLine, today, habits, hinge, tips, checkin, food, about, progress, pick, on, over };
}
