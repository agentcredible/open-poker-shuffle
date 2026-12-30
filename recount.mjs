// Offline, Node.js 24. Counts are computed; the historical study metadata
// below is quoted, not inferred from a partial view of each simulated deck.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';
import {createInterface} from 'node:readline';
import {createGunzip} from 'node:zlib';

const bytes = 27_633_261;
const expected = 'd896c6e1e8555c1eca7b03907fe3050804e412c03ead1c6bf35b6d7412510139';
const suits = ['♠', '♥', '♦', '♣'];
const fresh = () => suits.map(() => 0);
const cards = new Map();
for (const [i, suit] of suits.entries()) {
  for (const rank of ['2','3','4','5','6','7','8','9','10','J','Q','K','A']) cards.set(rank + suit, i);
}

// Bound the read and verify exactly the bytes that will be decompressed.
function readSample(path) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = fstatSync(fd);
    assert.ok(info.isFile() && info.size === bytes, 'Expected the original 27,633,261-byte gzip file.');
    const input = Buffer.alloc(bytes);
    for (let offset = 0; offset < bytes;) {
      const n = readSync(fd, input, offset, bytes - offset);
      assert.ok(n > 0, 'Incomplete sample.');
      offset += n;
    }
    assert.equal(readSync(fd, Buffer.alloc(1), 0, 1), 0, 'Sample size changed while reading.');
    const sha256 = createHash('sha256').update(input).digest('hex');
    assert.equal(sha256, expected, 'Sample SHA-256 mismatch.');
    return {input, sha256};
  } finally {
    closeSync(fd);
  }
}

async function recount(path) {
  const {input, sha256} = readSample(path);
  const counts = {hole: fresh(), board: fresh(), together: fresh(), burns: fresh()};
  const positions = {hole: Array.from({length: 2}, fresh), board: Array.from({length: 5}, fresh)};
  const seats = {2: 0, 6: 0, 8: 0};
  const batches = [20_000, 49_000, 50_000, 50_000, 81_000, ...Array(6).fill(125_000)];
  let totalHands = 0, batch = 0, batchHand = 0;
  const stream = createGunzip();
  const lines = createInterface({input: stream, crlfDelay: Infinity});
  stream.end(input);
  for await (const line of lines) {
    const row = JSON.parse(line);
    totalHands++;
    batchHand++;
    if (row.hand !== totalHands || row.batch !== batch || row.batchHand !== batchHand ||
        row.seat !== 0 || row.seats !== [2, 6, 8][(batchHand - 1) % 3] ||
        row.button !== Math.floor((batchHand - 1) / 3) % row.seats) {
      throw Error('Invalid deal order at row ' + totalHands);
    }
    seats[row.seats]++;
    const seen = new Set();
    for (const field of ['hole', 'board', 'burns']) {
      const group = row[field], bins = positions[field];
      if (!Array.isArray(group) || group.length !== (bins?.length ?? 3)) {
        throw Error('Invalid ' + field + ' length at row ' + totalHands);
      }
      for (const [position, card] of group.entries()) {
        const i = cards.get(card);
        if (i === undefined || seen.has(card)) throw Error('Invalid or repeated card at row ' + totalHands);
        seen.add(card);
        counts[field][i]++;
        if (bins) {
          bins[position][i]++;
          counts.together[i]++;
        }
      }
    }
    assert.equal(seen.size, 10);
    if (batchHand === batches[batch]) { batch++; batchHand = 0; }
  }
  assert.equal(totalHands, 1_000_000);
  assert.equal(batch, batches.length);
  return {
    schemaVersion: 1, totalHands, synthetic: true,
    method: 'Offline Hold’em simulation. One tracked seat (seat 0) per deal, with 2, 6 or 8 seats and a rotating button. The check/call policy runs every board to the river. Together counts only hole and board cards. Positions follow deal order within each group; columns follow suits.',
    completedAt: '2026-11-23T18:32:00.868Z',
    shuffleSourceSha256: '6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f',
    handData: {sha256, bytes, records: totalHands},
    suits, counts, positions, seats,
    statisticalChecks: {
      evaluated: 62, flags: [], familyAlpha: 0.01, batchesEvaluated: 11,
      flaggedBatches: [
        {index: 6, flags: ['card-at-position-49']},
        {index: 7, flags: ['card-at-position-44']},
      ],
    },
    caveat: 'The original full-deck study flagged 0 of 62 pooled checks. Individual batches 6 and 7 flagged positions 49 and 44, respectively. This recount verifies the sample file and counts suits, not those historical tests, the randomness source or any live deal.',
  };
}

if (process.argv.length !== 3) {
  console.error('Usage: node recount.mjs shuffle-hands.jsonl.gz');
  process.exitCode = 2;
} else {
  try {
    console.log(JSON.stringify(await recount(process.argv[2]), null, 2));
  } catch (error) {
    console.error('Recount failed:', error.code && error.code !== 'ERR_ASSERTION' ? error.code : error.message);
    process.exitCode = 1;
  }
}
