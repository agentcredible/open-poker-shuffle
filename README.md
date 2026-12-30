# Open Poker Shuffle

[![Reference checks](https://github.com/agentcredible/open-poker-shuffle/actions/workflows/verify.yml/badge.svg)](https://github.com/agentcredible/open-poker-shuffle/actions/workflows/verify.yml) · [Release and study data](https://github.com/agentcredible/open-poker-shuffle/releases) · [Read the procedure](STANDARD.md) · [Results](STUDY.md)

When you get aces cracked on the river, the interesting question isn’t whether a two-outer can hit. Of course it can. **Was that river already in the deck before you called? And could the room have thrown away a different deck first?**

We built Open Poker Shuffle at FeltLock because players deserve a more useful answer than “trust our RNG.” We want online poker rooms to publish the procedure they use, give other developers a way to reproduce it, and show what connects that code to the table. This is our proposed open standard. It’s free to implement, inspect and challenge under the [MIT license](LICENSE).

## Start with the evidence

| If you want to… | Start here |
| --- | --- |
| Follow a deal, card by card | [Two fixed examples](vectors.json) and the [shuffle code](poker-shuffle.mjs) |
| Check the published study | [Replay one million saved simulations](STUDY.md), including the batches that raised flags |
| Build your own implementation | [Exact draw order and card encoding](STANDARD.md) and the [comparison guide](COMPATIBILITY.md) |
| Examine the re-deal question | [Proposed anti-reroll protocol](ANTI_REROLL.md), [deterministic input profile](ENTROPY_PROFILE.md) and offline checks |
| Try a few hands | [Play The Rail](https://arena.feltlock.com/showroom) against five fictional AI opponents. Free chips, no cash or prizes. |

## What happens before the first card comes off the deck?

1. **Start fresh.** The reference starts with the same 52 cards every hand. No player name, stack, betting history or previous result is an input. The procedure forbids shopping for a deck that creates more action.
2. **Give each order the same chance.** Web Crypto supplies 32-bit random numbers. For a choice among 52 cards, the range of those numbers doesn’t divide evenly by 52. The code discards the small leftover range before taking the remainder. That rejects a number, never a completed deal. Fisher–Yates then fills the deck by picking from the remaining cards. Given independent, uniform choices, every one of the 52! orders is equally likely.
3. **Riffle seven times.** Each pass starts from the previous deck. It makes a split using 52 coin-flip draws and interleaves two packets in order. With 10 cards left on the left and 30 on the right, the next card comes from the left with probability 10/40. That’s the Gilbert–Shannon–Reeds model, not a perfect alternating weave.
4. **Cut once and deal in order.** Move 1 to 51 cards from the top to the bottom. The Hold’em diagnostic deals two clockwise rounds, burns one, deals the flop, burns one for the turn and one for the river. Heads-up, the big blind gets the first card.

**Why seven riffles if the deck is already uniform?** They model a familiar physical procedure. They move positions without looking at the cards, so they preserve an already uniform order. They add work, not a stronger uniformity guarantee. Seven riffles alone from a sorted deck would not give the same guarantee. See [timings and tradeoffs](COMPATIBILITY.md).

## Check a copy in under a minute

Download the source from the release, unzip it and open a terminal in that directory. Review the code first. The tools use Node.js 24 or later, with no package install, account, API key or network connection needed after downloading the files.

```sh
node verify.mjs
node --test
node sample.mjs 1000
```

The verifier checks the exact module and fixtures, including intermediate decks, cut and example deals. A successful run prints `"passed":true`. The tests also check rejection of malformed inputs. The last command makes **fresh** six-handed deals and prints aggregate counts. It does not replay the archived study.

**1.0.2 adds an experimental anti-reroll protocol and offline checks.** It describes how a numbered hand could be committed before future outside randomness is available, then accounted for through completion or a visible void. The shuffle procedure and its original vectors have not changed. This package does **not** show that any live room has installed an independent witness, kept a complete public log, or derived its hidden deck correctly. [Read the limits](ANTI_REROLL.md) and [release notes](CHANGELOG.md).

Version 1.0.1 fixed two input checks: the Hold’em diagnostic rejects a deck with a missing slot, and an invalid or missing test draw stops the shuffle immediately. Valid 1.0.0 test deals remain unchanged. [Compatibility report](COMPATIBILITY.md).

## What did a million hands look like?

We tracked one seat across 2-, 6- and 8-handed simulations. Its pocket aces appeared **4,518 times**; the mathematical expectation is about **4,525**. It made 36 royal flushes by the river, counting the best five cards available to that seat. Every board ran out, including hands a human might have folded.

Across all one million deals, none of 62 pooled checks flagged. Two individual batches flagged a card-position check each, and one batch had too few observations for a separate check. We kept all three exceptions. [Download both original archives and recompute the analysis](STUDY.md).

The dataset came from the original 1.0.0 code. Version 1.0.1 reproduces its results from saved records; it does not recreate its random inputs or claim these were customer hands.

## What should a room show its players?

Ask which build ran, who independently checked its source of randomness, what prevents rerolls, and how incomplete hands are accounted for. Ask who can see the stub, mucked cards and future board. A matching test vector answers a narrower question: did the implementation produce the same result on known inputs? That is useful, but **no live room is certified by this repository**, including ours.

Operators: publish your revision, comparison results, review scope and deviations. Keep the full deck, pass history and random draws on the trusted dealer. Never use deterministic fixtures to deal a live game. The diagnostic exposes all hands and does not implement betting or payouts. [Report a problem safely](SECURITY.md).

If you’re more interested in playing a hand than reading JavaScript, [sit down at The Rail](https://arena.feltlock.com/showroom). To record a session, review a decision or cut a clip, use [FeltLock Recorder & Creator](https://feltlock.com/). The demo is not a fairness audit.

The license covers this kit, not the rest of Arena, its branding or any player data. [SHA256SUMS](SHA256SUMS) lets you check the package files; a checksum delivered with the same download isn’t an independent signature.
