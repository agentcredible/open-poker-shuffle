// Compare work, not fairness. The two paths intentionally do different jobs.
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {newDeck, uniformShuffle, prepareShuffle} from './poker-shuffle.mjs';

const perRound = Number(process.argv[2] ?? 250);
assert.ok(process.argv.length <= 3 && Number.isSafeInteger(perRound) && perRound >= 10 && perRound <= 5000,
  'Usage: node benchmark.mjs [10..5000 shuffles per round]');
const paths = {
  fisherYatesOnly: () => uniformShuffle(newDeck()),
  completeOPS: () => prepareShuffle().deck
};
const measurements = {fisherYatesOnly: [], completeOPS: []};
const order = Object.keys(paths);
for (const fn of Object.values(paths)) {
  for (let i = 0; i < 50; i++) assert.equal(new Set(fn()).size, 52);
}
for (let round = 0; round < 7; round++) {
  for (const name of order) {
    const fn = paths[name];
    const start = performance.now();
    for (let i = 0; i < perRound; i++) fn();
    measurements[name].push((performance.now() - start) / perRound);
  }
  order.reverse();
}
const report = {};
for (const [name, times] of Object.entries(measurements)) {
  const median = [...times].sort((a,b) => a-b)[3];
  report[name] = {medianMsPerShuffle: median, meanMsPerShuffleByRound: times};
}
console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch,
  perRound, rounds: 7, warmupPerPath: 50, report,
  scope: 'Fresh draws, single process. Includes deck creation; excludes betting, persistence, and network.'
}, null, 2));
