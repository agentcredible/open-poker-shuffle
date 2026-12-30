# Compatibility and cost

## Did a valid deal change?

No differences appeared in the comparisons below. This is an implementation patch to OPS 1.0.0. The procedure in [STANDARD.md](STANDARD.md), both [test vectors](vectors.json) and the archived [study](sample.json) are unchanged.

| Module | SHA-256 |
| --- | --- |
| 1.0.0 | `6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f` |
| 1.0.1 | `ac1b67bce1969a97d9720648cd3183d68dedb94592ce467793f92ddce89556c5` |

Download and extract the [original kit](https://arena.feltlock.com/assets/open-shuffle/v1/open-poker-shuffle-1.0.0.zip) into a **separate** directory. From the 1.0.1 source directory, run:

```sh
node compatibility.mjs ../previous/poker-shuffle.mjs
```

The comparison accepts only the two exact module versions above. For each test seed from 1 through 1,000, both versions requested the same 780 bounds and agreed on all seven splits and pass decks, cuts, final decks and all 3,000 diagnostic deals (2, 6, 8 seats). This checks compatibility under selected inputs, not randomness. Never use fixture seeds in play.

**Expected changes:** a missing card in any of 52 slots must now throw before dealing, for each seat count. A test callback returning a negative number, the upper bound, a fraction or no value must throw immediately at any of 780 positions. `node --test` exercises all 156 missing-slot combinations and all 3,120 invalid-draw combinations, plus other malformed inputs.

## Compare a port without running its code

1. Produce both synthetic fixtures in your language using the [spec](STANDARD.md). Use the same UTF-8 JSON structure as [vectors.json](vectors.json), including the top-level version, ordered fixtures, draws, post-Fisher–Yates deck, every split and pass, cut, final deck and deals. Supply no live data.
2. Save the result as a regular file of at most 256 KiB. JSON property order and whitespace do not matter; array order does.
3. Run `node compare.mjs my-port.json`. A mismatch returns a nonzero exit code; where available the output points to the differing field. No submitted code is executed. Matching data alone does not establish how it was generated.
4. Publish your source revision, test environment and any deviations. Identify the first differing step, not just the final hands.

## What do the seven riffles cost?

```sh
node benchmark.mjs 250
```

On one Intel Mac run (Node 24.22.1), the median round averaged **0.77 ms** per fresh Fisher–Yates deck and **11.36 ms** per complete reference shuffle. The complete path includes seven riffles, the cut and intermediate deck snapshots. The code warms each path 50 times, alternates the order and takes the median of seven rounds of 250 shuffles per path. The two paths use fresh randomness and intentionally perform different work: 51 versus 780 bounded draws.

These are illustrative timings on a shared machine, not a service capacity estimate or a guarantee. No networking, gameplay, ledger or persistence is timed. Fisher–Yates alone is a timing baseline, not a conforming seven-riffle implementation.
