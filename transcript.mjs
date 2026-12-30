// Offline reference checker for public anti-reroll records. It does not deal
// cards, verify a private shuffle, or establish that a room used this protocol.
import { createHash } from 'node:crypto';

export const TRANSCRIPT_VERSION = 'OPS-AR-1.0.2';

const HEX_32 = /^[a-f0-9]{64}$/;
const TYPES = new Set(['intent', 'deck', 'completed', 'voided']);
const VOID_REASONS = new Set([
  'BEACON_UNAVAILABLE',
  'DEALER_ERROR',
  'SEAT_CHANGE',
  'WITNESS_UNAVAILABLE',
  'OTHER_REVIEW_REQUIRED',
]);

function fail(message) {
  throw new Error(`Invalid anti-reroll transcript: ${message}`);
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(record, keys, label) {
  if (!isRecord(record)) fail(`${label} must be an object`);
  const actual = Object.keys(record).sort();
  const expected = [...keys].sort();
  if (actual.length !== expected.length || actual.some((key, i) => key !== expected[i])) {
    fail(`${label} has missing or unexpected fields`);
  }
}

function nonempty(value, label, max = 128) {
  if (typeof value !== 'string' || value.length === 0 || value.length > max || value.trim() !== value) {
    fail(`${label} must be a bounded nonempty string`);
  }
  return value;
}

function identifier(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(value)) {
    fail(`${label} must be a bounded ASCII identifier`);
  }
  return value;
}

function hash32(value, label) {
  if (typeof value !== 'string' || !HEX_32.test(value)) fail(`${label} must be a lowercase SHA-256 hex digest`);
  return value;
}

function positiveInteger(value, label) {
  if (!Number.isSafeInteger(value) || value < 1) fail(`${label} must be a positive safe integer`);
  return value;
}

function eventPayload(event) {
  if (!isRecord(event) || !TYPES.has(event.type)) fail('unknown event type');
  const common = ['type', 'handId', 'prevHash', 'witnessReceiptSha256'];
  const fields = {
    intent: ['tableId', 'shuffleProfile', 'shuffleSourceSha256', 'entropySourceSha256', 'dealContextSha256', 'seedCommitment', 'beaconNetwork', 'beaconRound'],
    deck: ['beaconNetwork', 'beaconRound', 'beaconDigest', 'beaconProofSha256', 'deckCommitment'],
    completed: [],
    voided: ['reason'],
  }[event.type];
  exactKeys(event, [...common, ...fields], event.type);
  positiveInteger(event.handId, 'handId');
  hash32(event.prevHash, 'prevHash');
  hash32(event.witnessReceiptSha256, 'witnessReceiptSha256');

  if (event.type === 'intent') {
    identifier(event.tableId, 'tableId');
    identifier(event.shuffleProfile, 'shuffleProfile');
    hash32(event.shuffleSourceSha256, 'shuffleSourceSha256');
    hash32(event.entropySourceSha256, 'entropySourceSha256');
    hash32(event.dealContextSha256, 'dealContextSha256');
    hash32(event.seedCommitment, 'seedCommitment');
    identifier(event.beaconNetwork, 'beaconNetwork');
    positiveInteger(event.beaconRound, 'beaconRound');
  } else if (event.type === 'deck') {
    identifier(event.beaconNetwork, 'beaconNetwork');
    positiveInteger(event.beaconRound, 'beaconRound');
    hash32(event.beaconDigest, 'beaconDigest');
    hash32(event.beaconProofSha256, 'beaconProofSha256');
    hash32(event.deckCommitment, 'deckCommitment');
  } else if (event.type === 'voided' && !VOID_REASONS.has(event.reason)) {
    fail('unrecognized void reason');
  }

  // The witness receipt digest is intentionally outside the signed event
  // payload. The independent witness must sign/bind this event digest.
  return [
    TRANSCRIPT_VERSION,
    event.type,
    event.handId,
    event.prevHash,
    ...fields.map((field) => event[field]),
  ];
}

export function eventDigest(event) {
  return createHash('sha256').update(JSON.stringify(eventPayload(event))).digest('hex');
}

function verifiedTime(result, label) {
  if (!isRecord(result) || result.valid !== true || !Number.isSafeInteger(result.observedAtMs) || result.observedAtMs < 0) {
    fail(`${label} failed independent verification`);
  }
  return result.observedAtMs;
}

/**
 * Verify only the structure and external receipts of a PUBLIC transcript.
 * The caller must pin expected table/hand range and previous hash using an
 * independent witness, not values supplied by the room under inspection.
 * Callbacks must verify real signatures/inclusion and the beacon network;
 * accepting fields as self-reported makes the result meaningless.
 */
export async function verifyPublicTranscript(transcript, options) {
  exactKeys(transcript, ['version', 'events'], 'transcript');
  if (transcript.version !== TRANSCRIPT_VERSION) fail('unsupported transcript version');
  if (!Array.isArray(transcript.events) || transcript.events.length === 0 || transcript.events.length > 100_000) {
    fail('events must be a nonempty bounded array');
  }
  if (!isRecord(options)) fail('independent verification options are required');
  const {
    expectedTableId,
    expectedShuffleProfile,
    expectedShuffleSourceSha256,
    expectedEntropySourceSha256,
    firstHandId,
    lastHandId,
    previousEventHash,
    verifyWitnessReceipt,
    verifyBeacon,
    verifyDealContext,
  } = options;
  nonempty(expectedTableId, 'expectedTableId');
  nonempty(expectedShuffleProfile, 'expectedShuffleProfile');
  hash32(expectedShuffleSourceSha256, 'expectedShuffleSourceSha256');
  hash32(expectedEntropySourceSha256, 'expectedEntropySourceSha256');
  positiveInteger(firstHandId, 'firstHandId');
  positiveInteger(lastHandId, 'lastHandId');
  if (lastHandId < firstHandId) fail('invalid hand range');
  hash32(previousEventHash, 'previousEventHash');
  if (typeof verifyWitnessReceipt !== 'function' || typeof verifyBeacon !== 'function' || typeof verifyDealContext !== 'function') {
    fail('independent witness, beacon, and deal-context verifiers are required');
  }

  let expectedHandId = firstHandId;
  let prevHash = previousEventHash;
  let previousObservedAtMs = -1;
  let phase = 'ready';
  let intent = null;
  let intentBeaconAvailableAtMs = null;
  let completed = 0;
  let voided = 0;

  for (const event of transcript.events) {
    const digest = eventDigest(event);
    if (event.prevHash !== prevHash) fail('event hash chain changed or has a missing entry');
    if (event.handId !== expectedHandId) fail('hand ID skipped, reused, or reordered');
    const observedAtMs = verifiedTime(
      await verifyWitnessReceipt({ event, digest, receiptDigest: event.witnessReceiptSha256 }),
      'witness receipt',
    );
    if (observedAtMs < previousObservedAtMs) fail('witness receipts are out of time order');
    previousObservedAtMs = observedAtMs;

    if (event.type === 'intent') {
      if (phase !== 'ready') fail('second intent before previous hand ended');
      if (event.tableId !== expectedTableId) fail('table ID changed');
      if (event.shuffleProfile !== expectedShuffleProfile) fail('shuffle profile changed or is not approved');
      if (event.shuffleSourceSha256 !== expectedShuffleSourceSha256) fail('shuffle source changed or is not approved');
      if (event.entropySourceSha256 !== expectedEntropySourceSha256) fail('entropy source changed or is not approved');
      if (await verifyDealContext({ tableId: event.tableId, handId: event.handId, digest: event.dealContextSha256 }) !== true) {
        fail('deal context does not match independent seat/button snapshot');
      }
      const round = await verifyBeacon({ stage: 'intent', network: event.beaconNetwork, round: event.beaconRound });
      if (!isRecord(round) || round.valid !== true || !Number.isSafeInteger(round.earliestAvailableAtMs) || round.earliestAvailableAtMs < 0) {
        fail('beacon round not independently verified');
      }
      if (observedAtMs >= round.earliestAvailableAtMs) fail('hand intent was witnessed after beacon could be known');
      intent = event;
      intentBeaconAvailableAtMs = round.earliestAvailableAtMs;
      phase = 'committed';
    } else if (event.type === 'deck') {
      if (phase !== 'committed') fail('deck without exactly one prior intent');
      if (event.beaconNetwork !== intent.beaconNetwork || event.beaconRound !== intent.beaconRound) {
        fail('beacon network or round changed after intent');
      }
      const proof = await verifyBeacon({
        stage: 'deck',
        network: event.beaconNetwork,
        round: event.beaconRound,
        digest: event.beaconDigest,
        proofDigest: event.beaconProofSha256,
      });
      if (!isRecord(proof) || proof.valid !== true) fail('beacon proof failed independent verification');
      if (observedAtMs < intentBeaconAvailableAtMs) fail('deck was witnessed before selected beacon round');
      phase = 'sealed';
    } else if (event.type === 'completed') {
      if (phase !== 'sealed') fail('completed hand without one sealed deck');
      phase = 'ready';
      intent = null;
      intentBeaconAvailableAtMs = null;
      expectedHandId += 1;
      completed += 1;
    } else {
      if (phase !== 'committed' && phase !== 'sealed') fail('void without an open hand');
      phase = 'ready';
      intent = null;
      intentBeaconAvailableAtMs = null;
      expectedHandId += 1;
      voided += 1;
    }
    prevHash = digest;
  }

  if (phase !== 'ready') fail('transcript ends with an unresolved hand');
  if (expectedHandId - 1 !== lastHandId) fail('transcript does not cover independently expected final hand ID');
  return { valid: true, completed, voided, finalEventHash: prevHash, lastHandId };
}
