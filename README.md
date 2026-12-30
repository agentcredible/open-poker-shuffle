# Open Poker Shuffle 1.0.0

A proposed, vendor-neutral reference profile from FeltLock Arena. Not an industry certification.
The MIT license in this archive covers these files, not the rest of Arena, its branding or any player data.

## Check the reference

Download and unzip the kit from https://arena.feltlock.com/assets/open-shuffle .
Use a clean directory and Node.js 24 or later. No packages, accounts or network access required.
Read the files before running them. Compare the SHA-256 of poker-shuffle.mjs with a separately
obtained trusted digest if available. The reference module for this version is:

    6569d14b3ddc93ff051d939491cf35257b5940f68e87db08c7cd1f8afd7b983f

    node verify.mjs

A zero exit status and "passed":true mean this copy passed the reference tests. A hash bundled
with the same download is not an independent signature. Never run untrusted vendor submissions
as part of your server. Compare their public test outputs in isolation instead.

## Try your own deals

    node sample.mjs 1000

Runs fresh synthetic six-player Hold’em deals locally. Only aggregate counts leave memory.
The historical sample.json is a different offline experiment, not the output to expect each time.
It includes the original study's two batch flags, even though none of 62 pooled checks flagged.
It is not a list of live hands. If you have the original separate simulated corpus, run
`node recount.mjs shuffle-hands.jsonl.gz` to reproduce its suit counts. The 27.6 MB gzip is
not included; recount does not rerun the original full-deck statistical checks.

## Adopt or challenge this profile

See STANDARD.md and vectors.json. Implement the profile in your own language and compare
the intermediate decks, not just the final hand. Report version, tested source hash, fixture IDs,
every mismatch and your independent review method. No vendor membership is required.
A successful reproduction verifies a calculation, not what ran on a particular server.

Keep random tapes, pass orders, private cards and undealt decks out of client APIs, logs,
telemetry and public tests. Never use a fixture seed, user-supplied RNG or predictable
fallback to deal a real game. The exported dealHoldem function is a diagnostic, not a
live game engine, and prepareShuffle returns intermediate data for a trusted process only.
