# Anti-reroll deal protocol — 1.0.2 draft

Status: design for independent review, **not** an implemented live-dealer
guarantee. This document adds a proposed accountability protocol; it does not
change the 1.0.1 shuffle algorithm, its test vectors, or any deployed game.

## The claim and its limit

A pre-deal hash of a final deck binds only that published deck. An operator
could compute several decks before publishing one hash. No software-only log
controlled by that operator can prove that an unlogged computation never
happened. The defensible goal is to prevent the operator from knowing a hand's
outcome when committing to its unique inputs, and to make subsequent aborts,
gaps, or replacements detectable by parties outside the operator's control.

This is **not** proof of one CPU execution, unbiased deployment, dealer
secrecy, or independently audited live play. In particular, an operator could
still abort after learning a deck. Such an abort must be visible and reviewed;
a hash or log alone cannot force the operator to continue dealing.

## Proposed hand lifecycle

1. **Assign a hand before randomness is knowable.** The dealer fixes the
   next consecutive, never-reused `hand_id` within its table. Before the
   selected external beacon round becomes available, it submits a canonical
   `hand_intent` containing the protocol/profile ID, shuffle-source hash and
   deterministic-entropy-source hash,
   `table_id`, `hand_id`, previous witnessed event hash, a
   `dealContextSha256` commitment to the fixed variant, button and
   seat/deal-order snapshot, and a commitment to a fresh secret with at
   least 256 bits of entropy, and the exact *future*
   beacon network/round. The round-selection rule must itself be fixed in the
   profile; the operator cannot switch rounds or reorder seats after seeing
   the beacon. An unavoidable seat change voids this hand ID and is logged.
   An independent witness gives a signed, externally timestamped inclusion
   receipt. No receipt before the round means **no valid deal**.
2. **Derive exactly one canonical candidate.** Verify the beacon round and
   signature against a pinned network identity. Combine the previously
   committed private secret with that round and the hand's domain-separated
   identifiers in a precisely specified deterministic cryptographic generator.
   Feed its bounded draws into the existing Fisher–Yates, seven GSR riffles,
   and cut in that order. The resulting 52-card order is the only valid order
   for this hand ID. A different order must fail independent verification.
   The proposed `OPS-DET-HMAC-SHA256-v1` entropy-source profile needs source
   review, vectors, and compatibility tests; the 1.0.1 reference's fresh Web Crypto
   calls cannot be silently relabeled as this profile.
3. **Seal the deck before dealing.** Record a domain-separated, hiding deck
   commitment and obtain a witnessed receipt before the first private card is
   sent. Bind it to the original `hand_intent`, verified beacon proof,
   byte-pinned reference sources and hand ID. The dealer cannot submit a
   second deck commitment for the same hand ID. A salted per-position
   commitment tree may support selective
   verification of legitimately revealed cards, but opened positions alone
   do not prove that the entire shuffle was correctly derived.
4. **Account for every outcome.** The hand ends with exactly one witnessed
   `completed` or `voided` event. A void includes a bounded reason code and
   timing, but no private card information. A restart gets a *new* consecutive
   hand ID; the prior ID is never erased or reused. Missing IDs, conflicting
   commitments, late receipts, witness silence, and any uncertain state stop
   admission until reconciled. A room-controlled hash chain without an
   independent witness is insufficient because the room can rewrite it.

The public transcript includes commitments, version and source IDs,
fixed-length references to independently retrievable beacon proofs and
witness receipts, consecutive hand IDs, hash-chain order, and outcome status.
It must **not**
include the secret seed, full deck, undealt board, burn cards, folded or
mucked hole cards, player identities, or player-visible future results. The
private audit transcript may contain the inputs and deck only under strict
access control and encrypted retention, with an independent auditor able to
verify the exact derivation and every void. Revealing a seed publicly after
play would reveal hidden past cards; it is not acceptable for this privacy
profile.

For *public mathematical verification* of the hidden derivation, a separately
reviewed zero-knowledge/verifiable-dealing proof would be needed. A public
deck hash, selective card openings, and the witnessed sequence establish a
narrower form of accountability, not that proof. An auditor must also assess
whether voids correlate with advantageous or disadvantageous hidden outcomes.

The included `transcript.mjs` is an **offline public-record checker**. Its
caller must supply independently pinned table, source, profile, context and
hand-range anchors plus actual witness-receipt and beacon-signature verifiers.
Public records carry fixed-length SHA-256 references to those externally
retrieved receipts/proofs, not arbitrary receipt/proof payloads. A malicious
producer could still encode private information in a nominally public digest
field; schema checks alone do not establish absence of covert channels.
It does not contain a witness or beacon client; test callbacks are synthetic.
The separate `entropy-profile.mjs` models one proposed private deterministic
source. For confidential replay, its caller must pass beacon bytes whose
SHA-256 matches the independently verified public beacon digest, and compare
the replayed deck commitment to the witnessed deck event. Neither module is
connected to Arena's live dealer or proves that a real room submitted all its
activity to an external witness. The checker
validates event order only; it cannot observe when a live dealer actually
sent its first private card.

## Minimum conformance and attack checks

- Preserve every 1.0.1 shuffle vector; add deterministic-source vectors for
  the new entropy profile. Verify the exact 52 cards and ordered deal, not a
  hand-frequency histogram.
- Reject reused or skipped hand IDs; a second seed or deck commitment for an
  ID; changed table, version, beacon round, roster/seat rules, or previous
  event hash; late or unverified witness/beacon receipts; and any first card
  sent before the deck receipt.
- Detect a removed, renumbered, backdated, or changed void event and an
  altered append-only log root. Compare independent witnesses rather than
  accepting only the operator's copy.
- Interrupt between every lifecycle step and verify that recovery neither
  redraws nor erases the hand. Invalid entropy, unavailable beacon, and
  uncertain witness state must fail closed.
- Check that public responses, source maps, reconnects, logs, analytics, and
  error messages reveal no seed, private deck, hidden card, burn card, or
  future board. Test from separate player accounts and an unauthenticated
  client.
- Demonstrate the explicit residual risk: a malicious operator can still
  compute extra values and can selectively void a committed hand. Conformance
  must never be reported as proof that neither event can happen.

## Release boundary

Do not claim this protocol is implemented on a room merely because its spec
and verifier are published. A live claim requires independent witness service,
durable storage and recovery, dealer integration, confidential audit or
reviewed zero-knowledge verification, redaction tests, and an external
security review. Do not enable funded play on the strength of this document.

Background: [NIST randomness-beacon applications](https://csrc.nist.gov/projects/interoperable-randomness-beacons/apps),
[drand protocol](https://docs.drand.love/docs/specification/), and
[Certificate Transparency append-only logs](https://www.rfc-editor.org/rfc/rfc9162.html).
