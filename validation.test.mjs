import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {dealHoldem, newDeck, prepareShuffle, riffle, uniformShuffle} from './poker-shuffle.mjs';

const fixtures = JSON.parse(readFileSync(new URL('./vectors.json', import.meta.url)));
const canonical = Object.freeze(newDeck());

test('reject a missing, undefined, unknown or duplicated card at every position', () => {
  for (const seats of [2, 6, 8]) {
    for (let i = 0; i < 52; i++) {
      const bad = canonical.slice();
      delete bad[i];
      assert.throws(() => dealHoldem(bad, seats), /Invalid deck/);
      for (const value of [undefined, null, 'T♠', '10♠️', canonical[(i + 1) % 52]]) {
        bad[i] = value;
        assert.throws(() => dealHoldem(bad, seats), /Invalid deck/);
      }
    }
  }
});

test('validate all own slots and deal from a single snapshot', () => {
  const inherited = canonical.slice();
  delete inherited[0];
  Object.setPrototypeOf(inherited, canonical);
  assert.throws(() => dealHoldem(inherited, 6), /Invalid deck/);
  const deck = canonical.slice();
  let reads = 0;
  Object.defineProperty(deck, 0, {get: () => ++reads === 1 ? canonical[0] : undefined});
  assert.deepEqual(dealHoldem(deck, 6), dealHoldem(canonical, 6));
  assert.equal(reads, 1);
  for (const invalid of [null, {}, {...canonical, length: 52}, canonical.slice(1), [...canonical, 'joker']]) {
    assert.throws(() => dealHoldem(invalid, 6), /Invalid deck/);
  }
  for (const n of [0, 1, 3, 7, 9, '2', NaN]) {
    assert.throws(() => dealHoldem(canonical, n), /Invalid deck/);
  }
});

test('reject invalid or exhausted draws immediately at each of the 780 positions', () => {
  const tape = fixtures.vectors[0].draws;
  assert.equal(tape.length, 780);
  for (let badAt = 0; badAt < tape.length; badAt++) {
    for (const invalid of [bound => bound, () => -1, () => 0.5, () => undefined]) {
      let seen = 0;
      assert.throws(() => prepareShuffle(bound => {
        const index = seen++;
        if (index > badAt) throw new Error('Drew again after invalid input');
        return index === badAt ? invalid(bound) : tape[index];
      }), /Invalid draw/);
      assert.equal(seen, badAt + 1, 'must stop before requesting another draw');
    }
  }
});

test('reject invalid draw types and propagate source failure in every helper', () => {
  const sourceFailure = new Error('No fixture value');
  for (const call of [prepareShuffle, draw => uniformShuffle(canonical, draw), draw => riffle(canonical, draw)]) {
    for (const value of [NaN, Infinity, -Infinity, '0', false, null, 0n, {}, [], Number.MAX_SAFE_INTEGER + 1]) {
      let seen = 0;
      assert.throws(() => call(() => {
        if (seen++) throw new Error('Drew again after invalid input');
        return value;
      }), /Invalid draw/);
    }
    assert.throws(() => call(() => { throw sourceFailure; }), error => error === sourceFailure);
  }
});

test('valid v1.0.0 tapes still match every pass, cut and Hold’em deal', () => {
  for (const fixture of fixtures.vectors) {
    const {draws, passes, cut, deck, deals} = fixture;
    let i = 0;
    assert.deepEqual(prepareShuffle(() => draws[i++]), {passes, cut, deck});
    assert.equal(i, 780);
    for (const n of [2, 6, 8]) {
      const actual = dealHoldem(Object.freeze(deck), n);
      assert.deepEqual(actual, {...deals[n], remaining: deck.slice(2 * n + 8)});
    }
  }
});

test('compare only complete public traces; no code execution or untrusted output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'ops-fixture-'));
  const path = join(dir, 'port.json');
  t.after(() => { unlinkSync(path); rmdirSync(dir); });
  const cli = fileURLToPath(new URL('./compare.mjs', import.meta.url));
  function run(input, expectedStatus) {
    writeFileSync(path, input);
    const result = spawnSync(process.execPath, [cli, path], {encoding: 'utf8', timeout: 15000});
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, result.stdout + result.stderr);
    assert.doesNotMatch(result.stdout + result.stderr, /untrusted-text/);
    return result.stdout ? JSON.parse(result.stdout) : null;
  }
  // Alternate key ordering and formatting are allowed for a port.
  const text = JSON.stringify({vectors: fixtures.vectors, version: fixtures.version}, null, 2);
  assert.equal(run(text, 0).passed, true);
  const bad = structuredClone(fixtures);
  bad.vectors[1].passes[5].deck[51] = 'untrusted-text';
  assert.equal(run(JSON.stringify(bad), 1).mismatch, '$.vectors[1].passes[5].deck[51]');
  assert.equal(run(JSON.stringify({...fixtures, extra: 'untrusted-text'}), 1).passed, false);
  assert.equal(run('console.log("untrusted-text")', 1), null);
  assert.equal(run(JSON.stringify(fixtures) + ' '.repeat(256 * 1024), 1), null);
});
