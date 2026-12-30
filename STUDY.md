# Reproduce the million-hand study

**Question:** If an independent analyst starts with our original simulated decks, do they get the same poker hands, counts, flags and skipped tests? This release includes the inputs and analysis needed to answer that question. It does not infer the original randomness from results, regenerate the original entropy, or attest to any live room.

## Run the analysis

Use Node.js 24 or later from this repository. Download both **original compressed files** from the [1.0.1 release](https://github.com/agentcredible/open-poker-shuffle/releases/tag/v1.0.1) and put them together in a directory named `data`. Do not decompress, rename or recompress them. The analysis runs offline. Allow room for around 114 MB of downloads plus working memory.

| File | Compressed bytes | SHA-256 |
| --- | ---: | --- |
| [shuffle-hands.jsonl.gz](https://github.com/agentcredible/open-poker-shuffle/releases/download/v1.0.1/shuffle-hands.jsonl.gz) | 27,633,261 | `d896c6e1e8555c1eca7b03907fe3050804e412c03ead1c6bf35b6d7412510139` |
| [shuffle-decks.jsonl.gz](https://github.com/agentcredible/open-poker-shuffle/releases/download/v1.0.1/shuffle-decks.jsonl.gz) | 86,575,968 | `e06ddca239ecb24c83d44c4a2d7680b133faae94c2639c32c67f9045dc25589e` |

```sh
node study.mjs data > replay.json
```

A zero exit code and `passed: true` mean **the historical results were reproduced**, including the exceptions. Inspect `pooled.family` and each `batches[i].family` for per-test statistics, degrees of freedom and p-values or a reason the test could not run. `startingHands`, `categories`, `positions` and `counts` contain the poker results. No individual decks appear in the output.

For a smaller check, download only the hands file and run `node recount.mjs data/shuffle-hands.jsonl.gz`. That command recomputes the suit and seat counts, not the 62 tests. Its `statisticalChecks` field quotes history for compatibility.

## What was saved

These were one million offline Hold’em simulations, not player histories. The [original shuffler](https://github.com/agentcredible/open-poker-shuffle/blob/f4acfb3fb2045f4898d528a496302a2a775e2c0f/poker-shuffle.mjs) had SHA-256 `6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f`. We retained the first 250,000 hands and added six 125,000-hand batches. No sample was replaced to remove a flag.

- Each UTF-8 JSON line is one simulation. `hand` and `batchHand` start at 1. Batches, seats, button and deck positions start at 0. Batch lengths are 20,000; 49,000; 50,000; 50,000; 81,000; then six times 125,000.
- Within each batch, the table size cycles through 2, 6 and 8. The button advances after each group of three, modulo the number of seats. We follow **physical seat 0**, not always the first recipient. Every board runs to the river under a check/call policy.
- The numeric deck file gives the final order, cut and seven packet sizes, not the original random words or intermediate decks. Card IDs 0–51 are suit-major (spades, hearts, diamonds, clubs), ranks 2 through ace. The simulated stack, rake and action fields are bookkeeping, not transactions. The replay checks conservation, not betting strategy or payment settlement.
- Seat 0 receives the cards at indices `seats - 1 - button` and that index plus `seats`. After two rounds, relative offsets 0, 4, 6 are burns; 1, 2, 3, 5, 7 are board cards. The second archive gives those ten cards as text plus the best five-card category, with royals counted separately.
- [study.mjs](study.mjs) verifies byte counts and digests before decompression. It reconstructs the entire seat-0 stream from the full decks and compares its digest with the archived hand stream. It computes counts from records before comparing with [sample.json](sample.json) and [expected.json](expected.json). The latter contains the original pooled test values, a digest of the count matrices, batch summaries and archive identities. Floating-point statistics allow a tolerance of `1e-10 × max(1, |reference|)`.

## The 62 checks

The fixed test family is in [statistics.mjs](statistics.mjs). It asks different questions from simply counting suits.

| Checks | What is compared |
| ---: | --- |
| 52 | At each deck position, counts of each card against a uniform distribution over 52 cards. |
| 1 | Final cut size against a uniform distribution over 1–51. |
| 7 | One test per riffle split against a binomial distribution with 52 trials and probability ½, grouped into 0–17, 18–21, 22–25, 26–29, 30–33 and 34–52. |
| 1 | Seat 0’s unordered starting cards across all 1,326 possible pairs of distinct cards. |
| 1 | First-card independence across disjoint consecutive deals (1 with 2, 3 with 4, etc.) using a 52 × 52 contingency table and observed margins. |

Each family uses Pearson chi-square diagnostics and a Bonferroni cutoff of 0.01 / 62 ≈ 0.00016129. A flag means the approximate tail probability fell below that cutoff. It is not the probability that a shuffle is fair or unfair. The same threshold was applied separately in the pool and within each batch, not as a single correction across all 12 reports. Tests with an expected cell count below five are not evaluated.

**Pooled:** all 62 ran, none flagged. **Individual batches:** batch 6 flagged position 49 (p ≈ 0.00002323); batch 7 flagged position 44 (p ≈ 0.00010778). Batch 0 had too few observations for the consecutive-first-card test. These results warrant inspection; pooling does not erase them. A useful next study would register the follow-up tests first and retain fresh results regardless of outcome.

## What a player would have seen

One tracked seat, one best five-card category per board. These descriptive counts are **not** additional formal tests.

| Best hand | Count | Best hand | Count |
| --- | ---: | --- | ---: |
| Royal flush | 36 | Straight | 46,090 |
| Other straight flush | 275 | Three of a kind | 48,261 |
| Four of a kind | 1,643 | Two pair | 235,180 |
| Full house | 25,444 | One pair | 438,466 |
| Flush | 30,367 | High card | 174,238 |

A fresh sample will differ. Reproduction here means redoing the analysis on the exact recorded inputs. It cannot establish that an operator used this algorithm or refrained from selecting among decks. For those questions, review the deployed dealer and its operating controls separately.
