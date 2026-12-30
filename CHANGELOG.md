# Release notes

## 1.0.2 — Proposed deal accountability

- Add a separate, experimental anti-reroll protocol describing a witnessed hand intent before future outside randomness, one canonical committed deck per numbered hand, and an accountable record of completions and voids.
- Add offline deterministic entropy and public-transcript verification examples with adversarial tests. These are reference components, **not** a deployed dealer, independent witness, confidential auditor, or zero-knowledge proof.
- Preserve the OPS 1.0.0 shuffle procedure, original fixtures, historical million-hand study and 1.0.1 validation fixes. The proposed entropy-binding profile has its own name and does not silently replace fresh Web Crypto draws in the existing reference.
- State the limits plainly: no software-only log proves a machine never computed an unused deck; a pre-deal hash alone cannot catch pre-commit shopping; and publicly revealing the private seed would expose hidden past cards.

No live Arena service, custody system or funded game changes with this repository release.

## 1.0.1 — Reproducible verification

- Reject incomplete or invalid 52-card inputs before the Hold’em diagnostic deals. The old validation could skip a hole in a JavaScript array.
- Reject invalid test draws, including a callback that runs out of values. The previous helpers could return an invalid deck or cut. No change to the default source of randomness or the shuffle order.
- Exercise all missing-card positions and all 780 bounded draw positions. Preserve the original two test vectors and their exact valid outputs.
- Add a data-only comparison tool for other implementations, a local timing benchmark and automated reference checks.
- Publish the original offline hand and deck archives separately from the code. Recompute all 62 pooled tests, the 11 batch reports and the tracked seat’s results. Preserve both batch flags and the skipped check.
- Verify the abbreviated recount against the archived report and label the historical fields it does not recompute.

The **package** version is 1.0.1. The [shuffle procedure](STANDARD.md) and fixture format are still OPS 1.0.0. The historical study used the original implementation; it is not a new million-hand run on the patch.

## 1.0.0 — Original reference

[Frozen kit](https://arena.feltlock.com/assets/open-shuffle/v1/open-poker-shuffle-1.0.0.zip) · [Original GitHub files](https://github.com/agentcredible/open-poker-shuffle/tree/f4acfb3fb2045f4898d528a496302a2a775e2c0f)

Published the shuffle procedure, JavaScript reference, deterministic fixtures, local verifier, sampler and abbreviated historical report.
