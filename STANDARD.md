# Open Poker Shuffle — OPS 1.0.0

Proposed reference profile for a standard 52-card deck. Published by FeltLock,
not adopted by a standards body. A conforming implementation may be written in
any language. No private API, registration, or payment is required.

## Normative procedure

Indices start at zero. The first element is the top of the deck. UTF-8 cards
are the rank immediately followed by the suit, without variation selectors.
Start each hand with a fresh deck, suit-major in order ♠ ♥ ♦ ♣, ranks in each:
2 3 4 5 6 7 8 9 10 J Q K A. No jokers.

1. Draw B(n) uniformly in [0,n) using fresh cryptographically strong random
   values. The reference takes unsigned 32-bit words from Web Crypto. For integer
   n in 1..2^32, reject words >= floor(2^32/n)*n, then return word modulo n.
   Invalid bounds or source failure MUST abort, never use a weaker fallback.
   The deterministic interface below is for conformance tests only.
2. Fisher–Yates: for i from 51 down to 1, draw j = B(i+1) and swap i and j.
3. Exactly seven times, use the previous output for a Gilbert–Shannon–Reeds
   riffle. Sum 52 independent B(2) draws to get split s. Left packet = the
   first s cards, right = the rest. With a and b cards left in the two packets,
   take the next left card if B(a+b) < a, otherwise the next right card.
   Preserve the internal order in both packets. Consume all 52 draws, including
   B(1) and draws with an empty packet. Never retry an unusual split.
4. Draw c = 1 + B(51). Move the first c cards to the bottom, in order.
   This is a nontrivial cut, not a reroll. Deal only from the resulting order.
5. One completed shuffle per deal. No outcome-based rejection, player weighting,
   suit correction, runout replacement, streak control or historical feedback.
   Parameters, seats and actions MUST NOT select among shuffled candidate decks.
   If entropy or validation fails, fail closed and identify the aborted deal in
   an operational audit trail without disclosing secret card information.

## Hold’em diagnostic profile

For N = 2, 6 or 8 players, enumerate participating seats clockwise beginning
left of the dealer button (heads-up: big blind first). Each gets one card per
round for two rounds. At offset 2N, burn, flop three, burn, turn one, burn,
river one. Thus relative burn indices are 0,4,6 and board indices 1,2,3,5,7.
Diagnostic vectors always run out the board. A real hand can end earlier.
The shuffle profile and this diagnostic do not implement betting or settlement.

## Porting and acceptance

Each fixture in vectors.json supplies exactly 780 bounded draws: 51 selection
draws, 7 × (52 + 52) riffle draws and one cut draw. Rejected raw words do not
count. Fixture seeds 17 and 20261229 generate ONLY the test tapes: before each
draw set state = (48271 × state) mod 2147483647, then return state mod n.
This deliberately simple **test generator is not suitable for play**.

A port MUST reproduce both tapes, uniform decks, splits, seven pass decks,
cut sizes, final decks and all listed deals exactly. Each deck must preserve
all 52 identities. Also test empty packets, endpoint cuts, rejection including
the threshold, invalid bounds, missing entropy and dealer integration. Publish
the source revision, environment, fixture results, scope and deviations. Use
a new profile version for incompatible changes; retain older cases for replay.
No matching hand histogram substitutes for the exact fixture checks.

## What this establishes

There are 52 × 51 × ... × 2 = 52! distinct Fisher–Yates choice sequences, one
per permutation. Independent uniform choices therefore assign each order
probability 1/52!. For any fixed choices in later passes and the cut, the
transformation is a permutation of positions, independent of card values.
A mixture of such permutations preserves uniformity of a uniform input.
Seven riffles from a sorted deck, by themselves, do not provide this guarantee.
The model simulates a style of physical shuffle, not every human dealer.

Conformance does not demonstrate entropy quality, deployment integrity, hidden
card secrecy or the absence of operator manipulation. A live deployment needs
separate independent review of the entropy source, build provenance, one-deal
enforcement, access boundaries and audit records. Never publish live randomness,
secret decks, burn cards, folded cards or identifiable player histories.

Background: [Bayer & Diaconis, 1992](https://www.stat.berkeley.edu/users/aldous/157/Papers/bayer_diaconis.pdf),
[Fisher–Yates](https://mathworld.wolfram.com/Fisher-YatesShuffle.html),
[Web Crypto](https://www.w3.org/TR/webcrypto/#Crypto-method-getRandomValues).
