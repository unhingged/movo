import { expect, test } from 'bun:test';

/*
 * What a finger on an open page wants is clear in its first moment, and it stays so until the finger is lifted. The rule for that is a part of its own in our change to expo-router (PullRule, in Swift).
 * On a Mac this runs that very part with the numbers of kit/Opens.tsx. Elsewhere there is no Swift, so there it is left out.
 */
const swift = process.platform === 'darwin' ? Bun.which('swiftc') : null, kit = import.meta.dir;
type Step = [y: number, ms: number, x?: number];
/** name, closes?, where it begins (the bar ends at 94), and its way: from there so many points down, reached after so many thousandths of a second */
const FINGERS: [string, boolean, number, Step[]][] = [
  ['quick from rest', true, 250, [[10, 40], [45, 80], [300, 240]]],
  ['very quick', true, 250, [[300, 100]]],
  ['800 points a second', true, 250, [[8, 50], [32, 90], [260, 370]]],
  ['rested, then slow', true, 250, [[1, 100], [0, 200], [2, 300], [12, 360], [200, 950]]],
  ['rested, then quick', true, 250, [[1, 200], [40, 260], [300, 400]]],
  ['from the bar, slow', true, 84, [[6, 60], [200, 900]]],
  ['from the bar, very slow', true, 84, [[60, 2000]]],
  ['slow', false, 250, [[4, 50], [15, 100], [170, 550]]],
  ['very slow', false, 250, [[180, 3000]]],
  ['so slow that it hardly moves at first', false, 250, [[90, 3000]]],
  ['very slow with a soft start', false, 250, [[1.5, 150], [5, 290], [10, 410], [48, 1000], [180, 3000]]],
  ['slow, then quick', false, 250, [[8, 50], [70, 220], [270, 340]]],
  ['stretched, one second still, then quick', false, 250, [[4, 50], [15, 100], [120, 450], [118, 800], [121, 1450], [270, 1570]]],
  ['stretched, eight seconds still, then thrown', false, 250, [[4, 50], [15, 100], [120, 450], [122, 4000], [119, 8450], [320, 8530]]],
  ['stretched, up and down quickly', false, 250, [[4, 50], [15, 100], [120, 450], [30, 540], [120, 630], [30, 720], [120, 810]]],
  ['up', false, 250, [[-150, 200]]],
  ['up, then quickly down', false, 250, [[-40, 100], [200, 250]]],
  ['sideways', false, 250, [[10, 200, 150]]],
  ['rested, then sideways', false, 250, [[0, 300], [10, 500, 150]]],
];

/** What ends a program from outside. One that stops at a mistake of its own gets another signal, and that counts as wrong at once. */
const OUTSIDE = ['SIGKILL', 'SIGTERM', 'SIGHUP', 'SIGINT'];
/** So long one run may take, in thousandths of a second. Usually it's about one second for both together. */
const LONGEST = 40_000;
/** Runs a program to its end and gives what it said. On a very busy Mac one may be ended before that, which says nothing about the rule: then once more, and only then it fails. */
function run(what: string, command: string[]) {
  for (let second = false; ; second = true) {
    const began = performance.now(), { exitCode, signalCode, stdout, stderr } = Bun.spawnSync(command, { timeout: LONGEST }), words = stderr.toString().trim();
    if (performance.now() - began >= LONGEST) throw new Error(`${what} wasn't through after ${LONGEST / 1000} seconds. That says nothing about the rule. Try again when the Mac is less busy.`);
    // swiftc itself goes on when the compiler under it was ended, and tells the number of the signal
    const outside = OUTSIDE.find((one) => one === signalCode) ?? words.match(/due to signal (?:9|15)\b/)?.[0];
    if (outside && !second) continue;
    if (outside) throw new Error(`${what} was ended from outside, twice (${outside}). That says nothing about the rule. Try again when the Mac is less busy.`);
    if (signalCode || exitCode !== 0) throw new Error(`${what} stopped by itself (${signalCode ?? `exit code ${exitCode}`}): ${words}`);
    return stdout.toString().trim();
  }
}

test.skipIf(!swift)('a finger decides at its beginning whether it closes the page, and nothing later changes it', async () => {
  const patch = await Bun.file(`${kit}/../../patches/expo-router@58.1.2.patch`).text(), pull = (await Bun.file(`${kit}/Opens.tsx`).text()).match(/const PULL = \{ quick: ([\d.]+), rests: ([\d.]+), still: ([\d.]+), within: ([\d.]+) \};/);
  const added = patch.split('\n').filter((l) => l.startsWith('+')).map((l) => l.slice(1)).join('\n'), rule = added.match(/struct PullRule \{[\s\S]*?\n\}\n\/\/ The end of that part/)?.[0];
  expect(pull).not.toBeNull();
  expect(rule).toBeDefined();
  const [quick, rests, still, within] = pull!.slice(1).map(Number), dir = `${process.env.TMPDIR ?? '/tmp'}/movo-pull-${process.pid}`;
  const paths = FINGERS.map(([, , y, way]) => `[${[[0, 0, 0], ...way.map(([d, ms, x = 0]) => [x, d, ms])].map(([x, d, ms]) => `(${(200 + x!).toFixed(1)}, ${(y + d!).toFixed(1)}, ${(ms! / 1000).toFixed(3)})`).join(', ')}]`);
  // Seen as often as an iPhone tells it, 60 and 120 times a second
  await Bun.write(`${dir}/main.swift`, `${rule}
let ways: [[(Double, Double, Double)]] = [${paths.join(',\n')}]
for hertz in [60.0, 120.0] {
  print(ways.map { way in
    var rule = PullRule(quick: ${quick}, rests: ${rests}, still: ${still}, within: ${within}), said: Bool?, at = 0.0
    rule.begins(way[0].0, way[0].1, 0, onBar: way[0].1 < 94)
    while said == nil, at < way.last!.2 {
      at = min(at + 1 / hertz, way.last!.2)
      let next = way.firstIndex { $0.2 >= at }!, a = way[max(next - 1, 0)], b = way[next], part = b.2 > a.2 ? (at - a.2) / (b.2 - a.2) : 1
      said = rule.moves(a.0 + (b.0 - a.0) * part, a.1 + (b.1 - a.1) * part, at)
    }
    return said == true ? "closes" : "stays"
  }.joined(separator: " "))
}
`);
  let said: string[];
  try {
    run('The Swift compiler', [swift!, '-o', `${dir}/rule`, `${dir}/main.swift`]);
    said = run('The program with the rule', [`${dir}/rule`]).split('\n');
  } finally { Bun.spawnSync(['rm', '-rf', dir]); }
  expect(said).toHaveLength(2);
  for (const line of said) expect(line.split(' ').map((s, i) => `${FINGERS[i]![0]}: ${s}`)).toEqual(FINGERS.map(([name, closes]) => `${name}: ${closes ? 'closes' : 'stays'}`));
}, 4 * LONGEST + 10_000);
