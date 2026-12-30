# Open Poker Shuffle 1.0.0

Poker players should not have to take “our RNG is fair” on faith. A badge in a lobby says little about which procedure actually made a deck, whether another implementation gets the same answer, or whether a room can quietly reject a deal it dislikes.

This repository publishes FeltLock's proposed, MIT-licensed shuffle profile: the source, exact test vectors, a written procedure, an offline verifier, and the limits of those checks. We want an inspectable, reproducible shuffle to become an expectation for online poker operators—not a marketing phrase. Rooms can adopt the profile, port it, or challenge it in public. This is a proposal, **not** an adopted industry standard or a certification of any live room, including ours.

## How a deck is made

Each deal starts with a fresh, ordered 52-card deck. The procedure does not consult player identities, betting action, previous hands, desired runouts, or whether the result would be “exciting.” It completes one shuffle per deal; valid decks are not rerolled based on their outcome.

1. **Draw without modulo bias.** The reference gets cryptographically strong 32-bit words from Web Crypto, rejects out-of-range words, then maps a valid word into the needed range. If entropy or validation fails, the deal must abort rather than use a predictable fallback.
2. **Uniformly permute the deck.** Fisher–Yates makes one bounded choice at each position. Given independent, unbiased choices, every one of the 52! deck orders has equal probability. This is the mathematical basis for uniformity.
3. **Model seven riffles, then cut.** Each Gilbert–Shannon–Reeds pass splits the current deck with 52 coin-flip-style draws and interleaves the packets proportionally while keeping each packet's internal order. Every pass uses the previous pass's deck. A final nontrivial cut moves 1–51 top cards to the bottom. These card-agnostic operations preserve an already-uniform deck and model a style of physical shuffle. **Seven riffles alone do not guarantee exact uniformity.**
4. **Deal from that order.** The included Hold'em diagnostic deals two cards per seat clockwise and burns before flop, turn, and river. It is not a betting, payout, or live-game engine.

The precise card encoding, draw order, packet rules, cuts, and failure behavior are in [STANDARD.md](STANDARD.md). No suit correction, player weighting, runout replacement, streak control, or action-inducing deck selection belongs in this profile.

## Check the reference yourself

Use a clean directory and Node.js 24 or later. No packages, accounts, API keys, or network access are required. Read the files before running them. Compare the SHA-256 of poker-shuffle.mjs with a separately obtained trusted digest if available. The reference module for this version is:

    6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f

    node verify.mjs

A zero exit status and "passed":true mean this copy passed the reference tests. The two deterministic test tapes check intermediate decks after all seven riffles, the cut, and example deals with 2, 6, and 8 seats. Their simple fixture generator is **only** for comparing implementations; never use its seeds in a real game. A hash bundled with a download detects changes but is not an independent signature. Never run untrusted vendor submissions inside a poker server; compare their public test outputs in isolation.

## What the million-hand study observed

    node sample.mjs 1000

That command runs fresh synthetic six-player Hold'em deals locally; only aggregate counts leave memory. The historical [sample.json](sample.json) is a separate offline study of **one million synthetic deals**, not customer hands or the result to expect on every run. It tracked one seat across 2-, 6-, and 8-seat tables and ran every board to the river. Its two million hole cards were near 500,000 per suit; five million board cards were near 1.25 million per suit.

None of the 62 pooled statistical checks flagged at the study's stated family threshold. **Two individual batches did flag card-position checks**; those observations are disclosed in the report, not hidden. The original 27.6 MB simulated corpus is not in this repository. Its hash is recorded, and `node recount.mjs shuffle-hands.jsonl.gz` can recount suit frequencies if you separately have the corpus; it does not rerun the historical full-deck tests.

A million-hand sample is useful evidence to inspect and extend, but it cannot prove that a live dealer has sound entropy, ran this build for a particular hand, protected hidden cards, or never rerolled a deck.

## Make evidence normal in online poker

Implement the profile in your own language and compare [vectors.json](vectors.json) at every intermediate step—not only the final hand. Report the version, source hash, runtime, fixture IDs, mismatches, and independent review method. No vendor membership is required. A successful reproduction verifies a calculation, **not** what ran on a particular server.

A credible live-room claim also needs independent review of its entropy, build and deployment provenance, one-deal/no-reroll enforcement, hidden-card isolation, and audit records. Operators should publish what they actually run and any deviations. Players should be able to ask for that evidence without being asked to trust a logo.

If you find a flaw, open an issue with the profile version, source hash, fixture ID, environment, and a minimal reproducer. Do not post live secrets or identifiable player histories.

Keep random tapes, pass orders, private cards and undealt decks out of client APIs, logs, telemetry and public tests. Never use a fixture seed, user-supplied RNG or predictable fallback to deal a real game. The exported dealHoldem function is a diagnostic, not a live game engine, and prepareShuffle returns intermediate data for a trusted process only.

## Play a free-chip hand, then review your own play

Want to play rather than stare at a test vector? [The Rail](https://arena.feltlock.com/showroom) offers free-chip hands against fictional AI characters, with no cash or prizes. It is an experience demo, **not** an independent fairness audit. [FeltLock Recorder & Creator](https://feltlock.com/) helps you record and review your own poker sessions; it is a separate product, not a cash-poker site.

## License and versioning

The [MIT license](LICENSE) covers this shuffle kit, not the rest of Arena, its branding, or player data. The [versioned 1.0.0 ZIP](https://arena.feltlock.com/assets/open-shuffle/v1/open-poker-shuffle-1.0.0.zip) is frozen; explanatory prose on this repository's `main` branch may improve without changing that artifact. Compare source hashes and release versions when assessing a particular implementation.
