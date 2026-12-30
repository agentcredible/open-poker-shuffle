// Offline, dependency-free conformance check. Node 24+: node verify.mjs
// A pass tests these public bytes. It cannot attest to a server or to a real hand.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Worker, isMainThread, workerData} from 'node:worker_threads';

const sourceSha256 = 'ac1b67bce1969a97d9720648cd3183d68dedb94592ce467793f92ddce89556c5';
const vectorSha256 = 'c84d58522506aad1d2079e1cbc1bc9b76d44fa6ccb533fbc6e0903b73b758ea6';
function pinned(file, digest) {
  const bytes = readFileSync(new URL(file, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), digest, file + ' SHA-256 mismatch');
  return bytes;
}

const source = pinned('./poker-shuffle.mjs', sourceSha256);
const fixtures = JSON.parse(pinned('./vectors.json', vectorSha256));
// Evaluate only the exact bytes just verified, without reopening the file.
const {newDeck, randomBelow, uniformShuffle, riffle, prepareShuffle, dealHoldem} =
  await import('data:text/javascript;base64,' + source.toString('base64'));

const canonical = Array.from('♠♥♦♣', suit =>
  '2 3 4 5 6 7 8 9 10 J Q K A'.split(' ').map(rank => rank + suit)).flat();
const down = count => Array.from({length: count}, (_, i) => 52 - i);
const riffleBounds = [...Array(52).fill(2), ...down(52)];
const bounds = [...down(51), ...Array(7).fill(riffleBounds).flat(), 51];

function tape(values) {
  let i = 0;
  function draw(bound) {
    assert.equal(bound, bounds[i], 'Incorrect bound at draw ' + (i + 1));
    const n = values[i++];
    assert.ok(Number.isInteger(n) && n >= 0 && n < bound, 'Invalid fixture draw');
    return n;
  }
  return {draw, count: () => i};
}

function permutation(cards) {
  assert.equal(cards.length, 52);
  assert.deepEqual(new Set(cards), new Set(canonical));
}
function checkDeal(deck, expected) {
  const before = [...deck];
  for (const n of [2, 6, 8]) {
    const actual = dealHoldem(deck, n);
    const at = offsets => offsets.map(offset => before[2 * n + offset]);
    const trace = {
      hands: before.slice(0, n).map((first, seat) => [first, before[seat + n]]),
      burns: at([0, 4, 6]),
      board: at([1, 2, 3, 5, 7]),
    };
    if (expected) assert.deepEqual(trace, expected[n]);
    assert.deepEqual(actual, {...trace, remaining: before.slice(2 * n + 8)});
    assert.deepEqual(deck, before);
  }
}

function checkVector(vector) {
  // Reproducible arithmetic for TEST INPUTS ONLY. Never use as a game RNG.
  let state = vector.seed;
  assert.deepEqual(vector.draws, bounds.map(bound => {
    state = (48271 * state) % 2147483647;
    return state % bound;
  }));
  const stages = tape(vector.draws);
  const input = [...canonical];
  let prior = uniformShuffle(input, stages.draw);
  assert.deepEqual(input, canonical);
  assert.deepEqual(prior, vector.uniform);
  assert.equal(stages.count(), 51);
  assert.equal(vector.passes.length, 7);
  for (const expected of vector.passes) {
    const start = stages.count(), before = [...prior];
    const pass = riffle(prior, stages.draw);
    assert.equal(stages.count(), start + 104);
    assert.deepEqual(prior, before);
    assert.deepEqual(pass, expected);
    permutation(pass.deck);
    const split = vector.draws.slice(start, start + 52).reduce((a, b) => a + b, 0);
    assert.equal(pass.split, split);
    const left = before.slice(0, split), right = before.slice(split);
    for (const [i, card] of pass.deck.entries()) {
      const packet = vector.draws[start + 52 + i] < left.length ? left : right;
      assert.equal(card, packet.shift(), 'Packet order or choice changed');
    }
    prior = pass.deck;
  }
  const cut = 1 + stages.draw(51);
  assert.equal(stages.count(), 780);
  assert.equal(vector.cut, cut);
  assert.deepEqual(vector.deck, prior.map((_, i) => prior[(cut + i) % 52]));

  const full = tape(vector.draws);
  const {passes, deck} = vector;
  assert.deepEqual(prepareShuffle(full.draw), {passes, cut, deck});
  assert.equal(full.count(), 780);
  checkDeal(deck, vector.deals);
}

function checkExtremes() {
  for (const high of [false, true]) {
    const input = tape(bounds.map(bound => high ? bound - 1 : 0));
    const {cut, passes, deck} = prepareShuffle(input.draw);
    assert.equal(input.count(), 780);
    assert.equal(cut, high ? 51 : 1);
    const uniform = high ? canonical : [...canonical.slice(1), canonical[0]];
    assert.equal(passes.length, 7);
    for (const pass of passes) {
      assert.equal(pass.split, high ? 52 : 0);
      assert.deepEqual(pass.deck, uniform);
    }
    assert.deepEqual(deck, uniform.slice(cut).concat(uniform.slice(0, cut)));
  }
}

function checkValidation() {
  const deck = [...canonical];
  delete deck[0];
  assert.throws(() => dealHoldem(deck, 6), /Invalid deck/);
  const truncated = fixtures.vectors[0].draws.slice(0, -1);
  let next = 0;
  assert.throws(() => prepareShuffle(() => truncated[next++]), /Invalid draw/);
  assert.equal(next, bounds.length);
}

function checkRejectionInWorker() {
  // Never change the main thread's entropy provider. Feed whole uint32 words;
  // the first two must be discarded, including the exact rejection threshold.
  const range = 2 ** 32;
  const threshold = range - (range % 52);
  const words = [range - 1, threshold, threshold - 1, range - 1, range - 1];
  Object.defineProperty(globalThis, 'crypto', {value: {
    getRandomValues(view) {
      assert.ok(view instanceof Uint32Array && view.length === 1);
      if (!words.length) throw Error('Fixture entropy exhausted');
      view[0] = words.shift();
      return view;
    },
  }});
  for (const n of [0, -1, 1.5, NaN, Infinity, range + 1]) {
    assert.throws(() => randomBelow(n), /Invalid bound/);
  }
  assert.equal(randomBelow(52), 51);
  assert.equal(words.length, 2);
  assert.equal(randomBelow(1), 0);
  assert.equal(randomBelow(range), range - 1);
  assert.throws(() => randomBelow(52), /Fixture entropy exhausted/);
}

if (!isMainThread) {
  assert.equal(workerData, 'shuffle-v1-bounded-test');
  checkRejectionInWorker();
} else {
  assert.equal(bounds.length, 780);
  assert.deepEqual(newDeck(), canonical);
  assert.equal(fixtures.version, 1);
  assert.deepEqual(fixtures.vectors.map(v => v.seed), [17, 20261229]);
  for (const vector of fixtures.vectors) checkVector(vector);
  checkExtremes();
  checkValidation();
  const worker = new Worker(new URL(import.meta.url), {workerData: 'shuffle-v1-bounded-test'});
  const [code] = await once(worker, 'exit');
  assert.equal(code, 0);

  const smokeHands = 16;
  for (let i = 0; i < smokeHands; i++) {
    const {deck, passes, cut} = prepareShuffle();
    permutation(deck);
    assert.equal(passes.length, 7);
    for (const pass of passes) permutation(pass.deck);
    assert.ok(Number.isInteger(cut) && cut >= 1 && cut <= 51);
    assert.deepEqual(deck, passes[6].deck.slice(cut).concat(passes[6].deck.slice(0, cut)));
    checkDeal(deck);
  }
  console.log(JSON.stringify({
    passed: true, sourceSha256, vectorSha256, vectors: fixtures.vectors.length,
    drawsPerShuffle: bounds.length, smokeHands,
    scope: 'Offline reference conformance only; not a live-hand or randomness certificate.',
  }));
}
