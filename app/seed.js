// Everything about her routine lives in this file.
// The first group of exercises is hers. The second group is only there as swap options.
// The tags are a best guess: check them with her PT.

export const BANDS = ['Extra light band', 'Light band', 'Medium band', 'Heavy band'];
// Tubes with handles that clip to a hook on the wall. Same steps as BANDS, so loads carry over.
export const WALL_BANDS = ['Extra light wall band', 'Light wall band', 'Medium wall band', 'Heavy wall band'];
export const WEIGHTS = [5, 7, 10]; // dumbbells she uses, in lb
// Her Monday took 20 min without the walk, which leaves about 20 sec after each set.
export const REST = 20;
export const AREAS = ['Glutes', 'Legs', 'Back', 'Chest', 'Shoulders', 'Arms', 'Core', 'Mobility'];
export const ACTIVITIES = ['Walk', 'Jog', 'Run', 'Elliptical', 'Bike', 'Swim', 'Yoga', 'Stretching', 'Long walk', 'Hike', 'Uphill walk', 'Walk and jog', 'Pilates'];
export const CARDIO = ACTIVITIES.slice(0, 6);
export const TAGS = ['Deep knee bend', 'Kneeling', 'Overhead', 'Lower back load', 'Twisting', 'Wrist load', 'Single-leg balance', 'Lying face up'];

// tags: what the move involves. It conflicts when the same tag is on in her profile.
const ex = (id, name, area, equipment, loadType, load, tags = [], more = {}) =>
  ({ id, name, area, equipment, loadType, load, tags, unit: 'reps', perSide: false, ...more });
const side = { perSide: true };
const hold = { unit: 'sec' };

export const EXERCISES = [
  // Hers
  ex('hip-thrust', 'Hip thrust', 'Glutes', 'dumbbells', 'lb', 5, ['Lying face up'], side),
  ex('single-leg-sts', 'Single-leg sit to stand', 'Legs', 'dumbbells', 'lb', 5, ['Deep knee bend', 'Single-leg balance'], side),
  ex('dead-bug', 'Dead bug with wall band', 'Core', 'wall', 'wall', 1, ['Lying face up']),
  ex('chest-press', 'Chest press', 'Chest', 'dumbbells', 'lb', 10, ['Lying face up']),
  ex('squat', 'Squat', 'Legs', 'dumbbells', 'lb', 10, ['Deep knee bend']),
  ex('windmill', 'Half-kneeling windmill', 'Core', 'dumbbells', 'lb', 5, ['Kneeling', 'Overhead', 'Twisting'], side),
  ex('bicep-curl', 'Bicep curl', 'Arms', 'dumbbells', 'lb', 7),
  ex('cat-cow', 'Cat-cow', 'Mobility', 'none', 'none', 0, ['Kneeling', 'Wrist load'], hold),
  ex('glute-bridge', 'Glute bridge', 'Mobility', 'none', 'none', 0, ['Lying face up'], hold),
  ex('bird-dog', 'Bird dog', 'Mobility', 'none', 'none', 0, ['Kneeling', 'Wrist load'], hold),
  ex('spine-rotation', 'Spine rotation', 'Mobility', 'none', 'none', 0, ['Twisting'], { ...side, ...hold }),
  ex('childs-pose', 'Child’s pose', 'Mobility', 'none', 'none', 0, ['Kneeling', 'Deep knee bend'], hold),
  ex('happy-baby', 'Happy baby', 'Mobility', 'none', 'none', 0, ['Lying face up'], hold),
  ex('butterfly', 'Butterfly stretch', 'Mobility', 'none', 'none', 0, [], hold),
  ex('hands-to-feet', 'Hands to feet', 'Mobility', 'none', 'none', 0, ['Lower back load'], hold),
  // Swap options
  ex('sit-to-stand', 'Sit to stand', 'Legs', 'none', 'none', 0),
  ex('clamshell', 'Banded clamshell', 'Glutes', 'bands', 'band', 1, [], side),
  ex('kickback', 'Standing band kickback', 'Glutes', 'bands', 'band', 1, ['Single-leg balance'], side),
  ex('lateral-walk', 'Banded side step', 'Glutes', 'bands', 'band', 1, [], side),
  ex('split-squat', 'Split squat', 'Legs', 'dumbbells', 'lb', 5, ['Deep knee bend', 'Single-leg balance'], side),
  ex('rdl', 'Romanian deadlift', 'Legs', 'dumbbells', 'lb', 10, ['Lower back load']),
  ex('good-morning', 'Good morning', 'Legs', 'none', 'none', 0, ['Lower back load']),
  ex('floor-deadlift', 'Deadlift from the floor', 'Legs', 'dumbbells', 'lb', 20, ['Lower back load']),
  ex('trap-deadlift', 'Trap bar deadlift', 'Legs', 'gym', 'bar', 45, ['Lower back load']),
  ex('single-leg-rdl', 'Single-leg deadlift', 'Legs', 'dumbbells', 'lb', 5, ['Lower back load', 'Single-leg balance'], side),
  ex('band-curl', 'Seated wall band hamstring curl', 'Legs', 'wall', 'wall', 1, [], side),
  ex('db-row', 'One-arm dumbbell row', 'Back', 'dumbbells', 'lb', 10, ['Lower back load'], side),
  ex('band-row', 'Seated band row', 'Back', 'bands', 'band', 1),
  ex('pull-apart', 'Band pull-apart', 'Back', 'bands', 'band', 0),
  ex('band-press', 'Wall band chest press', 'Chest', 'wall', 'wall', 1),
  ex('incline-pushup', 'Incline push-up', 'Chest', 'none', 'none', 0, ['Wrist load']),
  ex('shoulder-press', 'Dumbbell shoulder press', 'Shoulders', 'dumbbells', 'lb', 5, ['Overhead']),
  ex('lateral-raise', 'Lateral raise', 'Shoulders', 'dumbbells', 'lb', 5),
  ex('external-rotation', 'Wall band external rotation', 'Shoulders', 'wall', 'wall', 0, [], side),
  ex('pallof', 'Wall band Pallof press', 'Core', 'wall', 'wall', 1, [], side),
  ex('forearm-plank', 'Forearm plank', 'Core', 'none', 'none', 0, ['Lower back load'], hold),
  ex('wall-row', 'Wall band row', 'Back', 'wall', 'wall', 1),
  ex('wall-pulldown', 'Wall band straight-arm pulldown', 'Back', 'wall', 'wall', 1),
  ex('wall-face-pull', 'Wall band face pull', 'Shoulders', 'wall', 'wall', 0),
  ex('wall-internal-rotation', 'Wall band internal rotation', 'Shoulders', 'wall', 'wall', 0, [], side),
  ex('wall-triceps', 'Wall band triceps pressdown', 'Arms', 'wall', 'wall', 1),
  ex('wall-curl', 'Wall band bicep curl', 'Arms', 'wall', 'wall', 1),
  ex('wall-squat-row', 'Wall band squat and row', 'Legs', 'wall', 'wall', 1, ['Deep knee bend']),
  ex('wall-pull-through', 'Wall band pull-through', 'Glutes', 'wall', 'wall', 1, ['Lower back load']),
  ex('wall-kickback', 'Wall band kickback', 'Glutes', 'wall', 'wall', 1, ['Single-leg balance'], side),
  ex('wall-abduction', 'Wall band side leg raise', 'Glutes', 'wall', 'wall', 1, ['Single-leg balance'], side),
  ex('wall-woodchop', 'Wall band woodchop', 'Core', 'wall', 'wall', 1, ['Twisting'], side),
  ex('march', 'March in place', 'Mobility', 'none', 'none', 0, [], hold),
  ex('arm-circles', 'Arm circles', 'Mobility', 'none', 'none', 0),
  ex('hip-hinge', 'Bodyweight hip hinge', 'Mobility', 'none', 'none', 0),
  ex('hamstring-stretch', 'Seated hamstring stretch', 'Mobility', 'none', 'none', 0, [], { ...side, ...hold }),
  ex('figure-four', 'Seated figure-four stretch', 'Mobility', 'none', 'none', 0, [], { ...side, ...hold }),
  ex('chest-stretch', 'Doorway chest stretch', 'Mobility', 'none', 'none', 0, [], hold),
  ex('breathing', 'Slow breathing', 'Mobility', 'none', 'none', 0, [], hold),
];

const it = (exId, sets, reps, rest = 0) =>
  ({ exId, sets, reps, rest, load: EXERCISES.find(e => e.id === exId).load });
// 3 minutes each.
const warmup = () => ['cat-cow', 'glute-bridge', 'bird-dog'].map(id => it(id, 1, 60));
const cooldown = () => ['spine-rotation', 'childs-pose', 'happy-baby', 'butterfly', 'hands-to-feet'].map(id => it(id, 1, 30));

const local = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export function freshDb(now = new Date().toISOString()) {
  const tpl = (id, name, main) => ({
    id, name,
    versions: [{ v: 1, createdAt: now, note: 'Original', warmup: warmup(), main, cooldown: cooldown(), walkMin: 15 }],
  });
  return {
    schema: 1,
    restChecked: true,
    wallBands: true,
    hingePath: true,
    profile: {
      goals: ['General fitness', 'Strength', 'Weight loss'],
      equipment: ['bands', 'wall', 'dumbbells'],
      targetMin: 20,
      weights: [...WEIGHTS],
      limits: [], // she sets these with her PT
      tagList: [...TAGS],
    },
    exercises: structuredClone(EXERCISES),
    templates: {
      A: tpl('A', 'Workout A', [it('hip-thrust', 3, 10, REST), it('single-leg-sts', 3, 10, REST), it('dead-bug', 3, 12, REST), it('chest-press', 3, 10, REST)]),
      B: tpl('B', 'Workout B', [it('hip-thrust', 3, 10, REST), it('squat', 3, 8, REST), it('windmill', 3, 8, REST), it('bicep-curl', 3, 8, REST)]),
    },
    drafts: {},
    since: local(now), // days before this never count as missed
    schedule: [{ from: '2000-01-01', days: { A: [1], B: [5] } }], // strength days, newest last
    plan: [], // other activities: weekly { day, from, to } or one-off { date }
    activities: [], // what she did
    notes: {}, // one per day
    moves: [], // strength workouts moved within one week: { id, from, to }
    hike: null, // the hiking plan, once she starts it (see hike.js)
    checkins: {}, // daily check-in, one per day
    light: null, // a lighter week after a setback: { from, to, closed }
    lastChange: null, // the last time a workout got harder
    range10: true,
    lastBackup: null, // day of the last backup
    backupLater: null, // no reminder before this day
    about: {}, // health and food notes she keeps herself; only on her phone
    skips: {}, // { date: [plan or template id] }
    sessions: [],
    suggestions: [],
    active: null,
  };
}
