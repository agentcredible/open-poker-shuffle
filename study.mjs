// Reanalyze a frozen offline study, not a new draw and not a live-game audit.
// Usage: node study.mjs DIRECTORY_CONTAINING_BOTH_GZIP_FILES
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createGunzip} from 'node:zlib';
import {analyzeShuffleCounts, categoryBenchmarks, pairIndex, rankSevenCategory} from './statistics.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const zeros = n => Array(n).fill(0);
const matrix = (rows, columns) => Array.from({length: rows}, () => zeros(columns));
const suits = Array.from('♠♥♦♣');
const cards = suits.flatMap(suit => '2 3 4 5 6 7 8 9 10 J Q K A'.split(' ').map(rank => rank + suit));

// Authenticate the same bytes that will be decompressed. No network, no shell,
// no unbounded buffering, no reopening the input after its digest is checked.
export function readPinned(path, bytes, digest) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    assert.ok(stat.isFile() && stat.size === bytes, 'Unexpected file type or byte length');
    const buf = Buffer.alloc(bytes);
    for (let at = 0; at < bytes;) {
      const n = readSync(fd, buf, at, bytes - at);
      assert.ok(n, 'Truncated file');
      at += n;
    }
    assert.equal(readSync(fd, Buffer.alloc(1), 0, 1), 0, 'Input changed size');
    assert.equal(sha(buf), digest, 'File SHA-256 mismatch');
    return buf;
  } finally {
    closeSync(fd);
  }
}

function evidence(name, bytes, digest) {
  return JSON.parse(readPinned(new URL(name, import.meta.url), bytes, digest));
}

async function scanArchive(directory, file, consume) {
  const input = readPinned(join(directory, file.filename), file.bytes, file.sha256);
  const stream = createGunzip({chunkSize: 128 * 1024});
  const hash = createHash('sha256');
  let bytes = 0, rows = 0, pending = '';
  stream.end(input);
  for await (const chunk of stream) {
    bytes += chunk.length;
    assert.ok(bytes <= file.rawBytes, 'Unexpected decompressed size');
    hash.update(chunk);
    // Buffers are scanned for newline bytes, never split Unicode characters.
    // Only the numeric full-deck archive needs parsing; its text is ASCII.
    if (!consume) {
      for (const byte of chunk) if (byte === 10) rows++;
      continue;
    }
    const lines = (pending + chunk.toString('latin1')).split('\n');
    pending = lines.pop();
    if (pending.length > 1024) throw Error('Oversized deck record');
    for (const line of lines) {
      if (line.length > 1024 || ++rows > file.records) throw Error('Unexpected deck record');
      consume(JSON.parse(line), rows);
    }
  }
  assert.equal(pending.length, 0, 'Truncated record');
  assert.equal(rows, file.records);
  assert.equal(bytes, file.rawBytes);
  assert.equal(hash.digest('hex'), file.rawSha256);
}

function counters() {
  return {positions: matrix(52, 52), cuts: zeros(51), splits: matrix(7, 53),
    holePairs: zeros(1326), serial: zeros(52 * 52)};
}

export function reconstruct(row, hand, batch, batchHand) {
  const {deck, button, seats, cut, splits, board, burns} = row;
  if (row.hand !== hand || row.batch !== batch || row.batchHand !== batchHand ||
      seats !== [2, 6, 8][(batchHand - 1) % 3] || button !== Math.floor((batchHand - 1) / 3) % seats)
    throw Error('Invalid hand sequence');
  if (!Array.isArray(deck) || deck.length !== 52 || new Set(deck).size !== 52)
    throw Error('Invalid deck');
  for (const card of deck) {
    if (!Number.isInteger(card) || card < 0 || card >= 52) throw Error('Invalid card');
  }
  if (!Number.isInteger(cut) || cut < 1 || cut > 51 || !Array.isArray(splits) || splits.length !== 7)
    throw Error('Invalid cut or splits');
  for (const split of splits) {
    if (!Number.isInteger(split) || split < 0 || split > 52) throw Error('Invalid split');
  }
  // Two rounds left of the button; the tracked seat is always physical seat 0.
  const first = seats - 1 - button;
  const hole = [deck[first], deck[first + seats]];
  const after = 2 * seats;
  if (!Array.isArray(board) || board.length !== 5 || !Array.isArray(burns) || burns.length !== 3 ||
      ![1, 2, 3, 5, 7].every((d, i) => deck[after + d] === board[i]) ||
      ![0, 4, 6].every((d, i) => deck[after + d] === burns[i]))
    throw Error('Invalid board or burn order');
  if (!Array.isArray(row.endStacks) || row.endStacks.length !== seats ||
      !row.endStacks.every(n => Number.isSafeInteger(n) && n >= 0 && n <= seats * 1000) ||
      !Number.isSafeInteger(row.rakeCents) || row.rakeCents < 0 ||
      row.endStacks.reduce((a, b) => a + b, row.rakeCents) !== seats * 1000 ||
      !Number.isInteger(row.actions) || row.actions < 1 || row.actions > 8 * seats)
    throw Error('Invalid simulation accounting');
  const category = rankSevenCategory([...hole, ...board]);
  return {hole, category};
}

const asCard = id => cards[id];
const suitIndex = card => Math.floor(card / 13);
function tally(bin, row, hole, prior) {
  for (let i = 0; i < 52; i++) bin.positions[i][row.deck[i]]++;
  bin.cuts[row.cut - 1]++;
  for (let i = 0; i < 7; i++) bin.splits[i][row.splits[i]]++;
  bin.holePairs[pairIndex(...hole)]++;
  // Pair consecutive first cards without overlapping or crossing a batch boundary.
  if (row.batchHand % 2 === 0) bin.serial[prior * 52 + row.deck[0]]++;
}

function analyze(bin) {
  const result = analyzeShuffleCounts(bin);
  return {...result, notEvaluated: result.family.filter(t => !t.evaluated).map(t => t.name)};
}

function comparePooled(actual, expected) {
  assert.equal(actual.family.length, expected.length);
  for (const [i, row] of actual.family.entries()) {
    const ref = expected[i];
    assert.ok(row.evaluated && row.name === ref.name && row.degreesOfFreedom === ref.degreesOfFreedom);
    // Permit platform-dependent last-bit variation in transcendental functions.
    for (const key of ['statistic', 'pValue']) {
      assert.ok(Math.abs(row[key] - ref[key]) <= 1e-10 * Math.max(1, Math.abs(ref[key])),
        'Historical pooled statistic mismatch: ' + row.name);
    }
  }
}

export async function study(directory) {
  const original = evidence('./expected.json', 11633,
    'c492b249cff2ad18bc8f3f54742d8b9c28c545640812b0e0b8cd0682c9d74ad5');
  const sample = evidence('./sample.json', 2350,
    'e1098893b1badd19319c512242f3109cda49c5257595e5fa0d7fe6989fabf9e0');
  assert.equal(sample.shuffleSourceSha256, original.studySourceSha256);
  assert.equal(sample.synthetic, true);
  assert.deepEqual(suits, sample.suits);
  const [decks, hands] = original.archives;
  assert.deepEqual({sha256: hands.sha256, bytes: hands.bytes, records: hands.records}, sample.handData);
  await scanArchive(directory, hands);
  const pooledBin = counters(), batchBins = original.batches.map(() => counters());
  const positions = {hole: matrix(2, 4), board: matrix(5, 4)};
  const counts = {hole: zeros(4), board: zeros(4), together: zeros(4), burns: zeros(4)};
  const startingHands = {pairs: 0, aces: 0, suited: 0};
  const categories = Object.fromEntries(categoryBenchmarks.map(c => [c.id, 0]));
  const seats = {2: 0, 6: 0, 8: 0};
  const seen = new Set(), rebuilt = createHash('sha256');
  let totalHands = 0, batch = 0, batchHand = 0, prior = null;
  await scanArchive(directory, decks, (row, hand) => {
    const {hole, category} = reconstruct(row, hand, batch, ++batchHand);
    // Recompute the exact UTF-8 JSON Lines stream, including all seat-zero
    // hole cards, boards, burns and categories; no per-hand output is printed.
    rebuilt.update(JSON.stringify({hand, batch, batchHand, seats: row.seats, button: row.button,
      seat: 0, hole: hole.map(asCard), board: row.board.map(asCard),
      burns: row.burns.map(asCard), category}) + '\n');
    seen.add(String.fromCharCode(...row.deck));
    totalHands++;
    seats[row.seats]++;
    categories[category]++;
    const [a, b] = hole;
    if (a % 13 === b % 13) {
      startingHands.pairs++;
      if (a % 13 === 12) startingHands.aces++;
    }
    if (suitIndex(a) === suitIndex(b)) startingHands.suited++;
    for (const [field, group] of [['hole', hole], ['board', row.board], ['burns', row.burns]]) {
      for (let i = 0; i < group.length; i++) {
        const suit = suitIndex(group[i]);
        counts[field][suit]++;
        if (field !== 'burns') {
          positions[field][i][suit]++;
          counts.together[suit]++;
        }
      }
    }
    tally(pooledBin, row, hole, prior);
    tally(batchBins[batch], row, hole, prior);
    prior = row.deck[0];
    if (batchHand === original.batches[batch].hands) {
      assert.equal(batchHand % 2, 0);
      batchHand = 0;
      batch++;
      prior = null;
    }
  });

  assert.equal(batch, original.batches.length);
  assert.equal(batchHand, 0);
  assert.equal(totalHands, sample.totalHands);
  assert.equal(rebuilt.digest('hex'), hands.rawSha256, 'Reconstructed hands differ from the hand archive');
  const duplicateDecks = totalHands - seen.size;
  assert.equal(duplicateDecks, original.duplicateDecks);
  assert.deepEqual(categories, original.categories);
  assert.deepEqual(positions, sample.positions);
  assert.deepEqual(counts, sample.counts);
  assert.deepEqual(seats, sample.seats);
  const pooledSha256 = sha(JSON.stringify(pooledBin));
  assert.equal(pooledSha256, original.pooledSha256, 'Original count matrices differ');
  const pooled = analyze(pooledBin);
  comparePooled(pooled, original.pooledTests);
  const batches = batchBins.map((bin, index) => {
    const result = analyze(bin);
    const summary = {index, hands: bin.positions[0].reduce((a, b) => a + b, 0),
      flags: result.flags, notEvaluated: result.notEvaluated};
    assert.deepEqual(summary, original.batches[index]);
    return {...summary, ...result};
  });
  const statisticalChecks = {
    evaluated: pooled.family.filter(t => t.evaluated).length,
    flags: pooled.flags,
    familyAlpha: pooled.familyAlpha,
    batchesEvaluated: batches.length,
    flaggedBatches: batches.filter(b => b.flags.length).map(({index, flags}) => ({index, flags})),
  };
  assert.deepEqual(statisticalChecks, sample.statisticalChecks);
  return {passed: true, synthetic: true, historicalSourceSha256: original.studySourceSha256,
    totalHands, archives: original.archives, seats, suits, counts, positions, startingHands, categories,
    duplicateDecks, pooledSha256, statisticalChecks, pooled, batches,
    scope: 'Reproduced the historical offline analysis, including flagged and skipped checks. Not a live-game audit.'};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 3) {
    console.error('Usage: node study.mjs DIRECTORY_CONTAINING_BOTH_GZIP_FILES');
    process.exitCode = 2;
  } else {
    try {
      console.log(JSON.stringify(await study(process.argv[2]), null, 2));
    } catch (e) {
      console.error('Study comparison failed:', e.code && e.code !== 'ERR_ASSERTION' ? e.code : e.message);
      process.exitCode = 1;
    }
  }
}
