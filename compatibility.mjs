// Compare the two known reference modules, never arbitrary vendor code.
// For another implementation, submit synthetic JSON traces to compare.mjs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';

const previousSha256 = '6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f';
const currentSha256 = 'ac1b67bce1969a97d9720648cd3183d68dedb94592ce467793f92ddce89556c5';

// Bound both reads and use the exact bytes checked, not a path-based import.
function pinnedModule(file, length, expectedHash) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = fstatSync(fd);
    assert.ok(info.isFile() && info.size === length);
    const bytes = Buffer.alloc(length);
    for (let offset = 0; offset < length;) {
      const n = readSync(fd, bytes, offset, length - offset);
      assert.ok(n > 0);
      offset += n;
    }
    assert.equal(readSync(fd, Buffer.alloc(1), 0, 1), 0);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expectedHash);
    return 'data:text/javascript;base64,' + bytes.toString('base64');
  } finally {
    closeSync(fd);
  }
}

// Synthetic fixtures only: this deterministic generator is NOT a game RNG.
function tape(seed) {
  const bounds = [];
  function draw(n) {
    assert.ok(bounds.length < 780);
    bounds.push(n);
    seed = (seed * 48271) % 2147483647;
    return seed % n;
  }
  return {draw, bounds};
}

async function compare(file) {
  const original = pinnedModule(file, 2367, previousSha256);
  const patched = pinnedModule(new URL('./poker-shuffle.mjs', import.meta.url), 3240, currentSha256);
  const [before, after] = await Promise.all([import(original), import(patched)]);
  const tapes = 1000;
  const seats = [2, 6, 8];
  for (let seed = 1; seed <= tapes; seed++) {
    const a = tape(seed), b = tape(seed);
    const oldShuffle = before.prepareShuffle(a.draw);
    const newShuffle = after.prepareShuffle(b.draw);
    assert.equal(a.bounds.length, 780);
    assert.deepEqual(b.bounds, a.bounds);
    assert.deepEqual(newShuffle, oldShuffle);
    for (const n of seats) {
      assert.deepEqual(after.dealHoldem(newShuffle.deck, n), before.dealHoldem(oldShuffle.deck, n));
    }
  }
  return {passed: true, previousSha256, currentSha256, tapes, seats, deals: tapes * seats.length,
    scope: 'Valid synthetic inputs only. Not a randomness test or a live-game audit.'};
}

if (process.argv.length !== 3) {
  console.error('Usage: node compatibility.mjs path/to/previous/poker-shuffle.mjs');
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await compare(process.argv[2])));
  } catch {
    console.error('Compatibility check failed. Check both module files, pinned hashes and outputs.');
    process.exitCode = 1;
  }
}
