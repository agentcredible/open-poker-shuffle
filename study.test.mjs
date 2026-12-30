import test from 'node:test';
import assert from 'node:assert/strict';
import {gammaUpperRegularized,uniformDiagnostic,pairIndex,binomial52,splitDiagnostic,analyzeShuffleCounts,PRIMARY_TEST_COUNT} from './statistics.mjs';

test('gamma upper-tail mathematics matches closed-form exponential cases',()=>{
  for(const x of [0,0.01,0.1,1,5,20,100]){
    assert.ok(Math.abs(gammaUpperRegularized(1,x)-Math.exp(-x))<1e-12);
    assert.ok(Math.abs(gammaUpperRegularized(2,x)-Math.exp(-x)*(1+x))<1e-12);
  }
  assert.ok(Math.abs(gammaUpperRegularized(0.5,3.841458820694124/2)-0.05)<1e-10);
  for(const args of [[0,1],[1,-1],[NaN,1],[1,Infinity]])assert.throws(()=>gammaUpperRegularized(...args));
});
test('uniform diagnostic accepts exact equality, flags overwhelming fixed bias, and does not invent a p-value for tiny samples',()=>{
  assert.equal(uniformDiagnostic(Array(52).fill(1000)).pValue,1);
  const biased=Array(52).fill(0);biased[0]=52000;assert.equal(uniformDiagnostic(biased).pValue,0);
  assert.equal(uniformDiagnostic(Array(52).fill(1)).evaluated,false);
});
test('unordered hole pairs cover exactly 1326 outcomes and never depend on order',()=>{
  const indices=new Set();for(let a=0;a<52;a++)for(let b=a+1;b<52;b++){const n=pairIndex(a,b);assert.equal(n,pairIndex(b,a));indices.add(n);}
  assert.equal(indices.size,1326);assert.equal(Math.min(...indices),0);assert.equal(Math.max(...indices),1325);
  for(const args of [[0,0],[-1,4],[2,52],[0.5,1]])assert.throws(()=>pairIndex(...args));
});
test('binomial split probabilities are normalized, symmetric and grouped before testing',()=>{
  const p=binomial52();assert.ok(Math.abs(p.reduce((a,b)=>a+b,0)-1)<1e-13);
  p.forEach((x,i)=>assert.ok(Math.abs(x-p[52-i])<1e-13));
  assert.equal(splitDiagnostic(Array(53).fill(0)).evaluated,false);
  const biased=Array(53).fill(0);biased[26]=100000;assert.ok(splitDiagnostic(biased).pValue<0.00001);
});
test('predeclared family detects fixed decks and applies one fixed multiple-comparison threshold',()=>{
  const positions=Array.from({length:52},(_,i)=>{const row=Array(52).fill(0);row[i]=100000;return row;}),cuts=Array(51).fill(0),splits=Array.from({length:7},()=>Array(53).fill(0)),holePairs=Array(1326).fill(0),serial=Array(2704).fill(0);
  cuts[0]=100000;splits.forEach(row=>row[26]=100000);holePairs[0]=100000;serial[0]=50000;
  const result=analyzeShuffleCounts({positions,cuts,splits,holePairs,serial});
  assert.equal(result.family.length,PRIMARY_TEST_COUNT);assert.equal(result.perTestAlpha,0.01/62);assert.ok(result.flags.includes('card-at-position-0'));assert.ok(result.flags.includes('nonzero-cut'));assert.ok(result.flags.includes('seat-zero-unordered-hole-pair'));
});

import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {reconstruct, readPinned} from './study.mjs';
import {rankSevenCategory, categoryBenchmarks, uniformDenominator} from './statistics.mjs';

test('raw evidence must be a regular file matching its exact byte length and SHA-256', () => {
  const path = new URL('./expected.json', import.meta.url);
  const input = readFileSync(path);
  const hash = createHash('sha256').update(input).digest('hex');
  assert.deepEqual(readPinned(path, input.length, hash), input);
  assert.throws(() => readPinned(path, input.length - 1, hash), /length/);
  assert.throws(() => readPinned(path, input.length, '0'.repeat(64)), /mismatch/);
  assert.throws(() => readPinned(new URL('./', import.meta.url), input.length, hash));
});

test('study evidence ties to the historical kit and covers exactly 1M deals', () => {
  const sample = JSON.parse(readFileSync(new URL('./sample.json', import.meta.url)));
  const expected = JSON.parse(readFileSync(new URL('./expected.json', import.meta.url)));
  assert.equal(expected.studySourceSha256, sample.shuffleSourceSha256);
  assert.equal(expected.archives[1].sha256, sample.handData.sha256);
  assert.equal(expected.pooledTests.length, PRIMARY_TEST_COUNT);
  assert.equal(expected.batches.length, 11);
  assert.equal(expected.batches.reduce((sum, row) => sum + row.hands, 0), 1_000_000);
  assert.equal(expected.batches.reduce((sum, row) => sum + row.notEvaluated.length, 0), 1);
  assert.deepEqual(expected.batches.filter(b => b.flags.length).map(({index, flags}) => ({index, flags})),
    sample.statisticalChecks.flaggedBatches);
  assert.equal(Object.values(expected.categories).reduce((a,b) => a+b), sample.totalHands);
  assert.equal(categoryBenchmarks.reduce((sum, row) => sum + row.uniformCombinations, 0), uniformDenominator);
  for (const row of [...sample.positions.hole, ...sample.positions.board])
    assert.equal(row.reduce((a,b) => a+b), sample.totalHands);
});

function fixed(batchHand) {
  const seats = [2, 6, 8][(batchHand - 1) % 3];
  const button = Math.floor((batchHand - 1) / 3) % seats;
  const deck = Array.from({length: 52}, (_, i) => i);
  return {hand: batchHand, batch: 0, batchHand, seats, button, deck, cut: 51, splits: [0, 52, 26, 27, 24, 28, 29],
    board: [1, 2, 3, 5, 7].map(i => i + seats * 2), burns: [0, 4, 6].map(i => i + seats * 2),
    endStacks: Array(seats).fill(1000), rakeCents: 0, actions: 8};
}

test('rotating buttons map physical seat zero, including heads-up', () => {
  for (let i = 1; i <= 24; i++) {
    const row = fixed(i);
    const order = Array.from({length: row.seats}, (_, j) => (row.button + 1 + j) % row.seats);
    const offset = order.indexOf(0);
    assert.deepEqual(reconstruct(row, i, 0, i).hole, [offset, offset + row.seats]);
  }
});

test('study rejects damaged records before counting', () => {
  for (const damage of [
    r => {r.hand++;}, r => {r.button = 1;}, r => {r.seats = 3;}, r => {r.deck[1] = 0;},
    r => {r.deck[1] = -1;}, r => {r.deck.pop();}, r => {r.cut = 0;}, r => {r.splits[1] = 53;},
    r => {r.board[1]++;}, r => {r.burns[1]++;}, r => {r.rakeCents++;}, r => {r.actions = 0;}
  ]) {
    const row = fixed(1);
    damage(row);
    assert.throws(() => reconstruct(row, 1, 0, 1), /Invalid/);
  }
});

test('exclusive seven-card categories separate royals, wheels, full houses and made hands', () => {
  const records = [
    [[8,9,10,11,12,13,14], 'royal-flush'],
    [[12,0,1,2,3,20,21], 'straight-flush'],
    [[0,13,26,39,1,15,29], 'four-of-a-kind'],
    [[0,13,26,1,14,27,3], 'full-house'],
    [[0,2,4,6,8,14,16], 'flush'],
    [[12,13,1,28,42,9,21], 'straight'],
    [[0,13,26,2,5,11,21], 'three-of-a-kind'],
    [[0,13,2,15,6,19,42], 'two-pair'],
    [[0,13,2,16,6,20,42+5], 'one-pair'],
    [[0,15,4,19,8,23,12], 'high-card'],
  ];
  for (const [cards, category] of records) assert.equal(rankSevenCategory(cards), category);
  assert.throws(() => rankSevenCategory([1,2,3,4,5,6,6]), /Duplicate/);
});
