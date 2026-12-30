# Reporting an issue with Open Poker Shuffle

Review and fixes focus on the most recent tagged 1.x release. For an older integration, include its exact version and whether the problem still occurs in the current release.

**Incorrect result with public test inputs?** Open a [GitHub issue](https://github.com/agentcredible/open-poker-shuffle/issues/new) with the runtime, revision, fixture ID, expected result and first differing step. Use only synthetic examples.

**Possible exposure of hidden cards or other sensitive information?** Do not post details publicly. Use the repository’s [Security tab](https://github.com/agentcredible/open-poker-shuffle/security) to report privately if “Report a vulnerability” is available. Otherwise open an issue asking the maintainer to arrange a private channel, without including any details of the flaw. For a concern about a specific poker room, use that operator’s private security channel. Do not test on live tables or other players.

Never share real seeds, live decks, private cards, player data, account credentials or access tokens. Our reproducibility archives contain only offline simulations.

## Integration boundary

- Keep the random source and unrevealed cards on a trusted dealer. Never send the output of `prepareShuffle` or `dealHoldem` to an untrusted client or log it. These helpers intentionally expose more than a player may see.
- The draw callback exists for reproducible tests. Validation checks its range, not its quality. Never deal with a known test sequence, user-supplied randomness or predictable fallback.
- Stop on an error, record the failed attempt without secrets and reconcile the hand before retrying. Do not select a replacement deck based on its outcome.
- A passing reference check neither binds a live service to this code nor verifies its source of randomness, permissions, network isolation or operator behavior.
