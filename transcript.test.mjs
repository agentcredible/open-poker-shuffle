import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { eventDigest, TRANSCRIPT_VERSION, verifyPublicTranscript } from './transcript.mjs';

// Every verifier below is a TEST DOUBLE. A passing test does not establish
// any real external witness, beacon, dealer deployment, or private derivation.
const H = (character) => character.repeat(64);
const ZERO = H('0');
const TABLE = 'synthetic-table';
const PROFILE = 'OPS-DET-HMAC-SHA256-v1';
const SOURCE = H('a');
const ENTROPY_SOURCE = H('e');
const CONTEXT = new Map([[1, H('1')], [2, H('2')]]);
const BEACONS = new Map([
  ['test-beacon:11', { earliestAvailableAtMs: 4000, digest: H('b'), proofDigest: H('6') }],
  ['test-beacon:12', { earliestAvailableAtMs: 9000, digest: H('c'), proofDigest: H('7') }],
]);
const syntheticReceiptDigest = (digest) => createHash('sha256').update(`synthetic-receipt:${digest}`).digest('hex');

function fixture({
  secondId = 2,
  firstIntentAt = 1000,
  firstDeckAt = 5000,
  firstContext = CONTEXT.get(1),
  firstDeckRound = 11,
  firstBeaconProofSha256 = H('6'),
  firstDeckPrevHash = undefined,
} = {}) {
  const events = [];
  const witness = new Map();
  let prior = ZERO;
  function add(type, handId, fields, observedAtMs) {
    const event = {
      type,
      handId,
      prevHash: prior,
      ...fields,
      witnessReceiptSha256: H('0'),
    };
    const digest = eventDigest(event);
    event.witnessReceiptSha256 = syntheticReceiptDigest(digest);
    witness.set(event.witnessReceiptSha256, { digest, observedAtMs });
    prior = digest;
    events.push(event);
    return event;
  }
  add('intent', 1, {
    tableId: TABLE,
    shuffleProfile: PROFILE,
    shuffleSourceSha256: SOURCE,
    entropySourceSha256: ENTROPY_SOURCE,
    dealContextSha256: firstContext,
    seedCommitment: H('3'),
    beaconNetwork: 'test-beacon',
    beaconRound: 11,
  }, firstIntentAt);
  const deck = add('deck', 1, {
    beaconNetwork: 'test-beacon',
    beaconRound: firstDeckRound,
    beaconDigest: H('b'),
    beaconProofSha256: firstBeaconProofSha256,
    deckCommitment: H('4'),
  }, firstDeckAt);
  if (firstDeckPrevHash !== undefined) {
    deck.prevHash = firstDeckPrevHash;
    const digest = eventDigest(deck);
    deck.witnessReceiptSha256 = syntheticReceiptDigest(digest);
    witness.set(deck.witnessReceiptSha256, { digest, observedAtMs: firstDeckAt });
  }
  add('completed', 1, {}, 6000);
  add('intent', secondId, {
    tableId: TABLE,
    shuffleProfile: PROFILE,
    shuffleSourceSha256: SOURCE,
    entropySourceSha256: ENTROPY_SOURCE,
    dealContextSha256: CONTEXT.get(2),
    seedCommitment: H('5'),
    beaconNetwork: 'test-beacon',
    beaconRound: 12,
  }, 7000);
  add('voided', secondId, { reason: 'SEAT_CHANGE' }, 7200);

  const transcript = { version: TRANSCRIPT_VERSION, events };
  const options = {
    expectedTableId: TABLE,
    expectedShuffleProfile: PROFILE,
    expectedShuffleSourceSha256: SOURCE,
    expectedEntropySourceSha256: ENTROPY_SOURCE,
    firstHandId: 1,
    lastHandId: 2,
    previousEventHash: ZERO,
    verifyWitnessReceipt: async ({ digest, receiptDigest }) => {
      const entry = witness.get(receiptDigest);
      return { valid: entry?.digest === digest, observedAtMs: entry?.observedAtMs };
    },
    verifyBeacon: async ({ stage, network, round, digest, proofDigest }) => {
      const expected = BEACONS.get(`${network}:${round}`);
      if (stage === 'intent') return { valid: !!expected, earliestAvailableAtMs: expected?.earliestAvailableAtMs };
      return { valid: !!expected && digest === expected.digest && proofDigest === expected.proofDigest };
    },
    verifyDealContext: async ({ handId, digest }) => CONTEXT.get(handId) === digest,
  };
  return { transcript, options };
}

async function rejects(config, mutate, pattern) {
  const { transcript, options } = fixture(config);
  mutate?.(transcript, options);
  await assert.rejects(verifyPublicTranscript(transcript, options), pattern);
}

test('two witnessed synthetic hands: one completed and one visibly voided', async () => {
  const { transcript, options } = fixture();
  const result = await verifyPublicTranscript(transcript, options);
  assert.deepEqual({ valid: result.valid, completed: result.completed, voided: result.voided, lastHandId: result.lastHandId },
    { valid: true, completed: 1, voided: 1, lastHandId: 2 });
  assert.match(result.finalEventHash, /^[a-f0-9]{64}$/);
  assert.equal(JSON.stringify(transcript).includes('fullDeck'), false);
  assert.equal(JSON.stringify(transcript).includes('secretSeed'), false);
});

test('duplicate and skipped hand IDs fail even if synthetic witness recorded them', async () => {
  await rejects({ secondId: 1 }, null, /hand ID skipped, reused/);
  await rejects({ secondId: 3 }, null, /hand ID skipped, reused/);
});

test('missing void and truncated witness range are not silently accepted', async () => {
  await rejects({}, ({ events }) => { events.pop(); }, /unresolved hand/);
  await rejects({}, ({ events }) => { events.splice(3); }, /final hand ID/);
});

test('fork, altered deck root, and rewritten void are rejected', async () => {
  await rejects({ firstDeckPrevHash: H('f') }, null, /hash chain changed/);
  await rejects({}, ({ events }) => { events[1].deckCommitment = H('e'); }, /witness receipt/);
  await rejects({}, ({ events }) => { events[4].reason = 'DEALER_ERROR'; }, /witness receipt/);
});

test('late intent, early deck, changed beacon round, and invalid beacon proof fail', async () => {
  await rejects({ firstIntentAt: 4000 }, null, /after beacon could be known/);
  await rejects({ firstDeckAt: 3500 }, null, /deck was witnessed before/);
  await rejects({ firstDeckRound: 12, firstBeaconProofSha256: H('7') }, null, /beacon network or round changed/);
  await rejects({ firstBeaconProofSha256: H('e') }, null, /beacon proof failed/);
});

test('changed seat/button commitment fails independent context comparison', async () => {
  await rejects({ firstContext: H('f') }, null, /deal context does not match/);
});

test('forged receipt and missing outside verifiers fail closed', async () => {
  await rejects({}, ({ events }) => { events[0].witnessReceiptSha256 = H('f'); }, /witness receipt/);
  await rejects({}, (_transcript, options) => { options.verifyWitnessReceipt = undefined; }, /independent witness/);
  await rejects({}, (_transcript, options) => { options.verifyBeacon = undefined; }, /independent witness/);
  await rejects({}, (_transcript, options) => { options.verifyDealContext = undefined; }, /independent witness/);
});

test('public event schema refuses raw seed, full deck, and undeclared fields', async () => {
  await rejects({}, ({ events }) => { events[0].secretSeed = H('d'); }, /unexpected fields/);
  await rejects({}, ({ events }) => { events[1].fullDeck = ['A♠']; }, /unexpected fields/);
  await rejects({}, ({ events }) => { events[2].playerCards = ['A♠']; }, /unexpected fields/);
  await rejects({}, ({ events }) => { events[0].tableId = 'table-A♠'; }, /ASCII identifier/);
  await rejects({}, ({ events }) => { events[0].beaconNetwork = 'beacon\nprivate-cards'; }, /ASCII identifier/);
});

test('external anchors and pinned shuffle source cannot be self-selected by the transcript', async () => {
  await rejects({}, (_transcript, options) => { options.previousEventHash = H('f'); }, /hash chain changed/);
  await rejects({}, (_transcript, options) => { options.lastHandId = 3; }, /final hand ID/);
  await rejects({}, (_transcript, options) => { options.expectedShuffleSourceSha256 = H('f'); }, /shuffle source changed/);
  await rejects({}, (_transcript, options) => { options.expectedEntropySourceSha256 = H('f'); }, /entropy source changed/);
});
