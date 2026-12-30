// Start and finish sketches for the main exercises, drawn from joint positions.
// Side views face right. The floor is at y = 112. Limb lengths are fixed and the
// elbow or knee is worked out from where the hand or foot goes.
//   s shoulder, h hip, hd head (offset from s), front: seen from the front
//   arms/legs: [x, y, bend] or [x, y, jointX, jointY]; near side first, then far
//   toe: foot angles in degrees, db: dumbbells [x, y, 'e' end-on | 'h' | 'v']
//   band: points, or a name such as 'H0' (hand), 'K1' (knee), 'A0' (ankle)
//   arrow: from x, y to x, y
const bench = (x, y, w) => ({ t: 'box', x, y, w });
const chair = (x, y = 86, back = -1) => ({ t: 'chair', x, y, back });
const wall = (x, y) => ({ t: 'wall', x, y }); // y is the height of the hook
const stand = (more = {}) => ({ s: [50, 29], h: [50, 63], legs: [[48, 108, -.3], [53, 108, -.3]], arms: [[52, 60, 1], [55, 60, 1]], ...more });
const front = (more = {}) => ({ front: 1, s: [60, 32], h: [60, 64], legs: [[53, 108, .15], [67, 108, -.15]], arms: [[46, 62, 1], [74, 62, -1]], ...more });
const lying = (more = {}) => ({ s: [32, 104], h: [66, 104], legs: [[86, 108, -1], [90, 108, -1]], ...more });

export const FIGURES = {
  'hip-thrust': { cue: ['Rest your upper back on a bench or sofa, dumbbell on your hips. Lift one foot.', 'Push through the other foot until your hips are level. Lower slowly.'], prop: [bench(4, 86, 32)], pose: [
    { s: [36, 80], h: [58, 103], hd: [-11, -9], legs: [[88, 108, -1], [86, 82, -1]], arms: [[55, 90, 1]], db: [[57, 91, 'e']] },
    { s: [36, 80], h: [69, 83], hd: [-13, -6], legs: [[88, 108, -1], [94, 60, -1]], arms: [[62, 74, 1]], db: [[66, 72, 'e']], arrow: [50, 106, 50, 92] }] },
  'single-leg-sts': { cue: ['Sit near the edge, dumbbell at your chest, one foot off the floor.', 'Stand up on the other leg. Sit back down slowly.'], prop: [chair(30)], pose: [
    { s: [52, 47], h: [48, 80], legs: [[68, 108, -1], [90, 98, -1]], arms: [[66, 58, 1]], db: [[68, 57, 'v']] },
    { s: [68, 30], h: [66, 64], legs: [[67, 108, -.3], [92, 92, -1]], arms: [[82, 41, 1]], db: [[84, 40, 'v']], arrow: [106, 74, 106, 50] }] },
  'dead-bug': { cue: ['Lie with your head toward the wall. Hold the band over your chest with straight arms, knees over hips.', 'Stretch one leg out low, arms and back still. Bring it back, then switch legs.'], prop: [wall(3, 72)], pose: [
    lying({ s: [42, 104], h: [74, 104], legs: [[97, 81, -1], [99, 84, -1]], toe: [-80, -80], arms: [[42, 74, 0], [45, 74, 0]], band: ['H0', [3, 72]] }),
    lying({ s: [42, 104], h: [74, 104], legs: [[118, 98, -.3], [97, 81, -1]], toe: [-80, -80], arms: [[42, 74, 0], [45, 74, 0]], band: ['H0', [3, 72]], arrow: [98, 110, 114, 110] })] },
  'chest-press': { cue: ['Lie on your back, knees bent, elbows resting out to the sides.', 'Press the dumbbells up over your chest. Lower slowly.'], pose: [
    lying({ arms: [[42, 88, 1], [38, 87, 1]], db: [[42, 86, 'e'], [36, 85, 'e']] }),
    lying({ arms: [[36, 74, 1], [31, 74, 1]], db: [[37, 72, 'e'], [29, 72, 'e']], arrow: [54, 88, 54, 72] })] },
  squat: { cue: ['Stand with feet about shoulder width apart, dumbbell at your chest.', 'Sit back and down, heels on the floor. Push up to stand.'], pose: [
    stand({ arms: [[63, 41, 1]], db: [[65, 40, 'v']] }),
    { s: [52, 54], h: [36, 84], legs: [[50, 108, -1], [55, 108, -1]], arms: [[66, 65, 1]], db: [[68, 64, 'v']], arrow: [16, 62, 16, 82] }] },
  windmill: { cue: ['Kneel on one knee and hold the dumbbell straight up.', 'Hinge at the hips and reach your free hand toward the floor. Look at the dumbbell.'], pose: [
    { s: [50, 52], h: [50, 86], legs: [[74, 108, -1], [28, 108, -1]], toe: [0, 180], arms: [[52, 21, 1], [58, 81, 1]], db: [[52, 18, 'h']] },
    { s: [75, 66], h: [47, 85], hd: [12, -7], legs: [[74, 108, -1], [25, 108, -1]], toe: [0, 180], arms: [[74, 35, 1], [88, 94, 1]], db: [[74, 32, 'h']], arrow: [102, 74, 102, 92] }] },
  'bicep-curl': { cue: ['Stand tall, arms by your sides, palms forward.', 'Curl the dumbbells up, keeping your elbows by your sides. Lower slowly.'], pose: [
    stand({ db: [[53, 63, 'e'], [57, 62, 'e']] }),
    stand({ arms: [[65, 38, 51, 45], [68, 40, 54, 45]], db: [[67, 36, 'e'], [70, 38, 'e']], arrow: [82, 58, 82, 40] })] },
  'sit-to-stand': { cue: ['Sit near the edge with both feet flat, arms forward.', 'Lean forward and stand up. Sit back down slowly.'], prop: [chair(30)], pose: [
    { s: [54, 47], h: [48, 80], legs: [[66, 108, -1], [71, 108, -1]], arms: [[83, 54, 1], [84, 51, 1]] },
    { s: [68, 30], h: [66, 64], legs: [[66, 108, -.3], [71, 108, -.3]], arms: [[97, 38, 1], [98, 35, 1]], arrow: [106, 74, 106, 50] }] },
  clamshell: { cue: ['Lie on your side, knees bent and together, band just above them.', 'Lift the top knee, keeping your feet together. Lower slowly.'], pose: [
    { s: [36, 99], h: [69, 97], hd: [-14, -3], legs: [[74, 109, 92, 101], [78, 109, 95, 106]], arms: [[54, 109, 44, 111], [20, 108, 30, 110]], band: ['K0', 'K1'] },
    { s: [36, 99], h: [69, 97], hd: [-14, -3], legs: [[76, 107, 86, 80], [78, 109, 95, 106]], arms: [[54, 109, 44, 111], [20, 108, 30, 110]], band: ['K0', 'K1'], arrow: [106, 98, 104, 80] }] },
  kickback: { cue: ['Stand tall holding a chair, band around your ankles.', 'Move one leg straight back without leaning forward. Return slowly.'], prop: [chair(76, 84)], pose: [
    stand({ arms: [[76, 45, 1], [78, 43, 1]], band: ['A0', 'A1'] }),
    stand({ legs: [[24, 98, .1], [53, 108, -.3]], arms: [[76, 45, 1], [78, 43, 1]], band: ['A0', 'A1'], arrow: [36, 84, 18, 80] })] },
  'lateral-walk': { cue: ['Band above your knees, feet hip width apart, knees soft.', 'Take a wide step sideways, then follow slowly with the other foot.'], pose: [
    front({ s: [66, 36], h: [66, 68], legs: [[58, 108, 1], [74, 108, -1]], arms: [[59, 62, 44, 50], [73, 62, 88, 50]], band: ['K0', 'K1'] }),
    front({ s: [60, 38], h: [60, 70], legs: [[36, 108, 1], [78, 108, -1]], arms: [[53, 64, 38, 52], [67, 64, 82, 52]], band: ['K0', 'K1'], arrow: [28, 92, 12, 92] })] },
  'split-squat': { cue: ['Take a long step forward. Dumbbells by your sides.', 'Lower straight down until your back knee is near the floor. Push up.'], pose: [
    { s: [54, 34], h: [54, 68], legs: [[74, 108, -1], [34, 103, -1]], toe: [0, 50], arms: [[55, 64, 1], [59, 64, 1]], db: [[55, 67, 'h'], [60, 66, 'h']] },
    { s: [53, 49], h: [52, 83], legs: [[76, 108, -1], [25, 102, -1]], toe: [0, 50], arms: [[54, 79, 1], [58, 79, 1]], db: [[54, 82, 'h'], [59, 81, 'h']], arrow: [100, 56, 100, 76] }] },
  rdl: { cue: ['Stand tall, dumbbells in front of your thighs.', 'Push your hips back and slide the dumbbells down your legs, back flat.'], pose: [
    stand({ arms: [[58, 59, 1], [60, 59, 1]], db: [[60, 61, 'e']] }),
    { s: [68, 48], h: [38, 65], hd: [13, -5], legs: [[50, 108, -1], [55, 108, -1]], arms: [[64, 78, 1], [67, 78, 1]], db: [[65, 81, 'e']], arrow: [34, 48, 16, 56] }] },
  'good-morning': { cue: ['Stand tall, hands on your hips, knees soft.', 'Push your hips straight back and lean forward, back flat. Stand up again.'], pose: [
    stand({ arms: [[55, 60, 42, 48], [57, 60, 45, 48]] }),
    { s: [68, 48], h: [38, 65], hd: [13, -5], legs: [[50, 108, -1], [55, 108, -1]], arms: [[44, 66, 56, 74], [46, 66, 58, 74]], arrow: [34, 48, 16, 56] }] },
  'floor-deadlift': { cue: ['Dumbbells on the floor by your feet. Hips back, back flat, take hold.', 'Push the floor away and stand tall. Lower them the same way.'], pose: [
    { s: [66, 63], h: [37, 79], hd: [13, -7], legs: [[50, 108, -1], [55, 108, -1]], arms: [[63, 94, 1], [66, 94, 1]], db: [[65, 98, 'e']] },
    stand({ arms: [[58, 59, 1], [60, 59, 1]], db: [[60, 61, 'e']], arrow: [84, 92, 84, 66] })] },
  'trap-deadlift': { cue: ['Stand inside the bar. Hips back, back flat, hold the handles at your sides.', 'Push the floor away and stand tall. Lower it slowly.'], pose: [
    { s: [64, 62], h: [37, 80], hd: [12, -9], legs: [[52, 108, -1], [57, 108, -1]], arms: [[56, 92, 1], [59, 92, 1]], db: [[55, 96, 'h'], [60, 95, 'h']] },
    stand({ arms: [[52, 60, 1], [55, 60, 1]], db: [[52, 63, 'h'], [57, 62, 'h']], arrow: [84, 92, 84, 66] })] },
  'single-leg-rdl': { cue: ['Stand on one leg with that knee soft, dumbbell in front.', 'Tip forward as your other leg goes back. Keep your hips level.'], pose: [
    stand({ legs: [[50, 108, -.3], [40, 100, -1]], toe: [0, 40], arms: [[58, 59, 1], [60, 59, 1]], db: [[60, 61, 'e']] }),
    { s: [78, 54], h: [46, 63], hd: [14, -2], legs: [[52, 108, -.6], [3, 58, -.1]], toe: [0, 100], arms: [[76, 84, 1], [79, 84, 1]], db: [[77, 87, 'e']], arrow: [98, 60, 98, 78] }] },
  'band-curl': { cue: ['Sit facing the wall, band from a low hook to one ankle, leg out.', 'Pull your heel back under the chair. Return slowly.'], prop: [chair(28), wall(117, 97)], pose: [
    { s: [47, 47], h: [46, 80], legs: [[87, 97, -1], [66, 108, -1]], toe: [-50, 0], arms: [[60, 73, 1]], band: ['A0', [117, 97]] },
    { s: [47, 47], h: [46, 80], legs: [[58, 105, -1], [66, 108, -1]], arms: [[60, 73, 1]], band: ['A0', [117, 97]], arrow: [94, 84, 78, 84] }] },
  'db-row': { cue: ['Lean one hand on a bench, back flat, dumbbell hanging.', 'Pull the dumbbell toward your hip. Lower slowly.'], prop: [bench(74, 86, 40)], pose: [
    { s: [70, 54], h: [38, 64], hd: [13, -4], legs: [[36, 108, -1], [48, 108, -1]], arms: [[68, 84, 1], [82, 82, 1]], db: [[68, 87, 'h']] },
    { s: [70, 54], h: [38, 64], hd: [13, -4], legs: [[36, 108, -1], [48, 108, -1]], arms: [[56, 63, 1], [82, 82, 1]], db: [[56, 66, 'h']], arrow: [62, 100, 62, 80] }] },
  'band-row': { cue: ['Sit tall, legs out, band around your feet, arms forward.', 'Pull your elbows back and squeeze your shoulder blades.'], pose: [
    { s: [38, 68], h: [38, 102], legs: [[83, 106, -1], [85, 106, -1]], toe: [-80, -80], arms: [[66, 78, 1], [68, 77, 1]], band: ['H0', [86, 100]] },
    { s: [36, 68], h: [38, 102], legs: [[83, 106, -1], [85, 106, -1]], toe: [-80, -80], arms: [[45, 87, 1], [49, 86, 1]], band: ['H0', [86, 100]], arrow: [76, 74, 60, 74] }] },
  'pull-apart': { cue: ['Hold the band in front of you at chest height.', 'Pull your hands apart until the band meets your chest. Return slowly.'], pose: [
    front({ arms: [[50, 45, 43, 44], [70, 45, 77, 44]], band: ['H0', 'H1'] }),
    front({ arms: [[20, 37, 1], [100, 37, -1]], band: ['H0', [60, 41], 'H1'], arrow: [36, 52, 20, 52], arrow2: [84, 52, 100, 52] })] },
  'band-press': { cue: ['Stand with your back to the wall, hook at chest height, hands by your chest.', 'Press straight forward. Return slowly.'], prop: [wall(3, 42)], pose: [
    stand({ legs: [[42, 108, -.3], [60, 108, -.5]], arms: [[58, 40, 1], [61, 38, 1]], band: ['H0', [3, 42]] }),
    stand({ legs: [[42, 108, -.3], [60, 108, -.5]], arms: [[80, 36, 1], [81, 34, 1]], band: ['H0', [3, 42]], arrow: [74, 52, 92, 52] })] },
  'incline-pushup': { cue: ['Hands on a sturdy bench or counter, body in a straight line.', 'Lower your chest toward the edge, then push away.'], prop: [bench(86, 72, 30)], pose: [
    { s: [70, 50], h: [46, 75], legs: [[15, 107, 0], [18, 107, 0]], toe: [50, 50], arms: [[91, 70, 1], [94, 70, 1]] },
    { s: [80, 60], h: [53, 81], legs: [[15, 107, 0], [18, 107, 0]], toe: [50, 50], arms: [[91, 70, 1], [94, 70, 1]], arrow: [56, 40, 64, 52] }] },
  'shoulder-press': { cue: ['Stand tall, dumbbells at shoulder height.', 'Press straight up without arching your back. Lower slowly.'], pose: [
    front({ arms: [[39, 27, 41, 43], [81, 27, 79, 43]], db: [[39, 24, 'h'], [81, 24, 'h']] }),
    front({ arms: [[46, 2, 1], [74, 2, -1]], db: [[46, -1, 'h'], [74, -1, 'h']], arrow: [28, 30, 28, 12], arrow2: [92, 30, 92, 12] })] },
  'lateral-raise': { cue: ['Stand tall, dumbbells by your sides.', 'Raise your arms out to shoulder height. Lower slowly.'], pose: [
    front({ db: [[45, 65, 'e'], [75, 65, 'e']] }),
    front({ arms: [[20, 34, 1], [100, 34, -1]], db: [[17, 34, 'e'], [103, 34, 'e']], arrow: [28, 64, 18, 48], arrow2: [92, 64, 102, 48] })] },
  'external-rotation': { cue: ['Stand side-on to the wall and hold the band in your far hand. Elbow bent and tucked, hand across your body.', 'Turn your forearm outward, elbow still tucked. Return slowly.'], prop: [wall(3, 50)], pose: [
    front({ arms: [[53, 62, 38, 50], [60, 50, 74, 49]], band: ['H1', [3, 50]] }),
    front({ arms: [[53, 62, 38, 50], [89, 48, 74, 49]], band: ['H1', [3, 50]], arrow: [82, 62, 98, 60] })] },
  pallof: { cue: ['Stand side-on to the wall, both hands on the band at your chest.', 'Press straight out in front and don’t let the band turn you.'], prop: [wall(3, 44)], pose: [
    front({ arms: [[58, 44, 42, 47], [62, 44, 78, 47]], band: ['H0', [3, 44]] }),
    front({ arms: [[58, 52, 47, 46], [62, 52, 73, 46]], band: ['H0', [3, 44]] })] },
  'wall-row': { cue: ['Face the wall, hook at chest height, arms straight in front.', 'Pull your elbows back and squeeze your shoulder blades. Return slowly.'], prop: [wall(117, 40)], pose: [
    stand({ arms: [[80, 37, 1], [81, 35, 1]], band: ['H0', [117, 40]] }),
    stand({ arms: [[60, 48, 1], [63, 47, 1]], band: ['H0', [117, 40]], arrow: [94, 58, 76, 58] })] },
  'wall-pulldown': { cue: ['Face the wall, hook up high, arms straight out in front of you.', 'Keep your arms straight and pull down to your thighs. Return slowly.'], prop: [wall(117, 8)], pose: [
    stand({ arms: [[79, 19, .3], [80, 17, .3]], band: ['H0', [117, 8]] }),
    stand({ arms: [[62, 58, .3], [64, 57, .3]], band: ['H0', [117, 8]], arrow: [96, 40, 88, 58] })] },
  'wall-face-pull': { cue: ['Face the wall, hook at face height, arms straight in front.', 'Pull toward your face with your elbows high and wide. Return slowly.'], prop: [wall(117, 20)], pose: [
    stand({ arms: [[80, 26, .3], [81, 24, .3]], band: ['H0', [117, 20]] }),
    stand({ arms: [[64, 20, 49, 26], [66, 19, 54, 25]], band: ['H0', [117, 20]], arrow: [96, 38, 78, 38] })] },
  'wall-internal-rotation': { cue: ['Stand side-on to the wall and hold the band in your near hand, elbow bent and tucked.', 'Turn your forearm in across your body, elbow still tucked. Return slowly.'], prop: [wall(117, 48)], pose: [
    front({ arms: [[53, 62, 38, 50], [89, 48, 74, 49]], band: ['H1', [117, 48]] }),
    front({ arms: [[53, 62, 38, 50], [60, 50, 74, 49]], band: ['H1', [117, 48]], arrow: [98, 62, 82, 62] })] },
  'wall-triceps': { cue: ['Face the wall, hook up high, elbows bent and tucked at your sides.', 'Straighten your arms down without moving your elbows. Return slowly.'], prop: [wall(117, 8)], pose: [
    stand({ arms: [[65, 38, 51, 45], [67, 37, 54, 45]], band: ['H0', [117, 8]] }),
    stand({ arms: [[59, 59, 51, 45], [62, 58, 54, 45]], band: ['H0', [117, 8]], arrow: [84, 44, 84, 62] })] },
  'wall-curl': { cue: ['Face the wall, hook near the floor, arms down, palms forward.', 'Curl your hands up, keeping your elbows by your sides. Lower slowly.'], prop: [wall(117, 102)], pose: [
    stand({ arms: [[58, 59, 1], [60, 58, 1]], band: ['H0', [117, 102]] }),
    stand({ arms: [[65, 38, 51, 45], [67, 37, 54, 45]], band: ['H0', [117, 102]], arrow: [82, 42, 82, 24] })] },
  'wall-squat-row': { cue: ['Face the wall holding the band, arms straight, and sit back into a squat.', 'Stand up, then pull your elbows back. Return slowly.'], prop: [wall(117, 48)], pose: [
    { s: [52, 54], h: [36, 84], legs: [[50, 108, -1], [55, 108, -1]], arms: [[82, 54, .3], [83, 52, .3]], band: ['H0', [117, 48]] },
    stand({ arms: [[60, 48, 1], [63, 47, 1]], band: ['H0', [117, 48]], arrow: [26, 78, 26, 58], arrow2: [94, 62, 76, 62] })] },
  'wall-pull-through': { cue: ['Stand with your back to the wall, hook near the floor. Hold the band between your legs and hinge forward.', 'Push your hips forward to stand tall, arms relaxed.'], prop: [wall(3, 98)], pose: [
    { s: [68, 48], h: [38, 65], hd: [13, -5], legs: [[50, 108, -1], [55, 108, -1]], arms: [[49, 72, -.6], [51, 73, -.6]], band: ['H0', [3, 98]] },
    stand({ arms: [[57, 59, 1], [59, 59, 1]], band: ['H0', [3, 98]], arrow: [18, 64, 36, 64] })] },
  'wall-kickback': { cue: ['Face the wall, band from a low hook to one ankle. Stand tall.', 'Move that leg straight back without leaning forward. Return slowly.'], prop: [wall(117, 102)], pose: [
    stand({ legs: [[56, 107, -.2], [50, 108, -.3]], arms: [[55, 60, 42, 48], [57, 60, 45, 48]], band: ['A0', [117, 102]] }),
    stand({ legs: [[24, 98, .1], [50, 108, -.3]], arms: [[55, 60, 42, 48], [57, 60, 45, 48]], band: ['A0', [117, 102]], arrow: [36, 84, 18, 80] })] },
  'wall-abduction': { cue: ['Stand side-on to the wall, band from a low hook to your far ankle.', 'Lift that leg out to the side without leaning. Lower slowly.'], prop: [wall(3, 102)], pose: [
    front({ arms: [[53, 62, 38, 50], [67, 62, 82, 50]], band: ['A1', [3, 102]] }),
    front({ legs: [[55, 108, .15], [92, 99, -.1]], arms: [[53, 62, 38, 50], [67, 62, 82, 50]], band: ['A1', [3, 102]], arrow: [96, 84, 110, 78] })] },
  'wall-woodchop': { cue: ['Stand side-on to the wall, hook up high. Reach up to the band with both hands.', 'Pull down and across to your far hip, turning your chest with it. Return slowly.'], prop: [wall(3, 8)], pose: [
    front({ arms: [[30, 16, 1], [44, 20, 1]], band: ['H0', [3, 8]] }),
    front({ arms: [[76, 58, 58, 50], [80, 60, 80, 46]], band: ['H0', [3, 8]], arrow: [92, 38, 102, 54] })] },
  'forearm-plank': { cue: ['Elbows under your shoulders, knees on the floor.', 'Lift your knees and hold a straight line from head to heels.'], pose: [
    { s: [86, 91], h: [54, 98], legs: [[12, 107, 34, 108], [14, 107, 36, 108]], toe: [180, 180], arms: [[101, 109, 86, 108], [103, 109, 89, 108]] },
    { s: [86, 91], h: [53, 95], legs: [[8, 104, 0], [10, 104, 0]], toe: [70, 70], arms: [[101, 109, 86, 108], [103, 109, 89, 108]], arrow: [44, 88, 44, 74] }] },
};

const r1 = n => Math.round(n * 10) / 10;
// Two-bone limb: where the middle joint sits and where the end really lands.
function limb([ax, ay], t, l1, l2) {
  if (t.length === 4) return [[ax, ay], [t[2], t[3]], [t[0], t[1]]];
  let dx = t[0] - ax, dy = t[1] - ay, d = Math.hypot(dx, dy) || 1;
  const reach = Math.min(d, l1 + l2 - .3); dx *= reach / d; dy *= reach / d; d = reach;
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * t[2];
  return [[ax, ay], [ax + dx / d * a - dy / d * h, ay + dy / d * a + dx / d * h], [ax + dx, ay + dy]];
}
const path = (pts, cls) => `<path class="${cls}" d="M${pts.map(p => p.map(r1).join(' ')).join('L')}"/>`;
function prop(p) {
  if (p.t === 'box') return `<rect class="f-prop" x="${p.x}" y="${p.y}" width="${p.w}" height="${112 - p.y}" rx="4"/>`;
  if (p.t === 'wall') return path([[p.x, Math.min(p.y - 14, 60)], [p.x, 112]], 'f-wall') + `<circle class="f-hook" cx="${p.x}" cy="${p.y}" r="3"/>`;
  return path([[p.x, p.y - 32], [p.x, 112]], 'f-post') + path([[p.x, p.y + 3], [p.x + 26, p.y + 3], [p.x + 26, 112]], 'f-post');
}
function bell([x, y, k]) {
  if (k === 'e') return `<circle class="f-db" cx="${x}" cy="${y}" r="5.5"/><circle class="f-hole" cx="${x}" cy="${y}" r="1.8"/>`;
  return `<g transform="translate(${x} ${y})${k === 'v' ? ' rotate(90)' : ''}"><rect class="f-db" x="-9" y="-5" width="5.5" height="10" rx="1.8"/><rect class="f-db" x="3.5" y="-5" width="5.5" height="10" rx="1.8"/><rect class="f-db" x="-5" y="-1.5" width="10" height="3"/></g>`;
}
function arrow(a) {
  if (!a) return '';
  const [x1, y1, x2, y2] = a, t = Math.atan2(y2 - y1, x2 - x1), w = q => [x2 - 6 * Math.cos(t + q), y2 - 6 * Math.sin(t + q)];
  return path([[x1, y1], [x2, y2]], 'f-arrow') + path([w(.6), [x2, y2], w(-.6)], 'f-arrow');
}
function draw(p, props) {
  const { s, h, front: f } = p, off = f ? 1 : 0, len = Math.hypot(s[0] - h[0], s[1] - h[1]);
  const hd = p.hd || [(s[0] - h[0]) / len * 15, (s[1] - h[1]) / len * 15], head = [s[0] + hd[0], s[1] + hd[1]];
  const arms = (p.arms || []).map((t, i) => limb([s[0] + off * (i ? 10 : -10), s[1] + off], t, 16, 15.5));
  const legs = p.legs.map((t, i) => limb([h[0] + off * (i ? 6 : -6), h[1]], t, 23, 23));
  const at = { H: arms, K: legs, A: legs };
  const pt = b => typeof b === 'string' ? at[b[0]][b[1]][b[0] === 'K' ? 1 : 2] : b;
  const foot = (l, i) => {
    const [x, y] = l[2]; if (f) return path([[x, y], [x + (i ? 4 : -4), y + 1]], 'f-shoe');
    const g = ((p.toe || [])[i] || 0) * Math.PI / 180; return path([[x, y], [x + 7 * Math.cos(g), y + 7 * Math.sin(g) + (g ? 0 : 1)]], 'f-shoe');
  };
  const leg = i => legs[i] ? foot(legs[i], i) + path(legs[i], `f-leg${i && !f ? ' far' : ''}`) : '';
  const arm = i => arms[i] ? path(arms[i], `f-arm${i && !f ? ' far' : ''}`) : '';
  const db = (p.db || []).map(bell), bun = f ? [head[0], head[1] - 8.5] : [head[0] + (hd[1] * .55 - hd[0] * .2), head[1] + (-hd[0] * .55 + hd[1] * .2)];
  const torso = f ? path([[s[0] - 7, s[1] + 2], [s[0] + 7, s[1] + 2], [h[0] + 4, h[1]], [h[0] - 4, h[1]], [s[0] - 7, s[1] + 2]], 'f-torso front') : path([s, h], 'f-torso');
  return props + (f ? '' : (db[1] || '') + arm(1)) + leg(1) + (f ? leg(0) : '') + path([s, head], 'f-neck') + `<circle class="f-hair" cx="${r1(bun[0])}" cy="${r1(bun[1])}" r="3.6"/>` + torso
    + (f ? '' : leg(0)) + `<circle class="f-head" cx="${r1(head[0])}" cy="${r1(head[1])}" r="7.6"/>`
    + (f ? arm(0) + arm(1) : arm(0)) + (p.band ? path(p.band.map(pt), 'f-band') : '') + (db[0] || '') + (f ? db[1] || '' : '') + arrow(p.arrow) + arrow(p.arrow2);
}

export const hasFigure = id => Object.hasOwn(FIGURES, id);
// One pose as an SVG: n is 0 for start, 1 for finish.
export function figure(id, n, square = false) {
  const g = FIGURES[id];
  // Leave out the empty space above floor exercises (both poses get the same crop).
  const top = square ? -10 : Math.min(...g.pose.flatMap(p => [p.s[1] + (p.hd ? p.hd[1] : p.front || p.s[1] < p.h[1] - 20 ? -15 : 0) - 15, ...(p.arms || []).map(a => a[1] - 11), ...p.legs.map(l => l[1] - 11), ...[p.arrow, p.arrow2].filter(Boolean).flatMap(a => [a[1] - 6, a[3] - 6])]), ...(g.prop || []).map(q => q.t === 'wall' ? Math.min(q.y - 18, 56) : q.y - (q.t === 'chair' ? 38 : 6)));
  return `<svg class="fig" viewBox="-4 ${top} 128 ${118 - top}" aria-hidden="true">${path([[0, 114], [120, 114]], 'f-floor')}${draw(g.pose[n], (g.prop || []).map(prop).join(''))}</svg>`;
}
