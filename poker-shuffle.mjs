export function randomBelow(bound) {
  if (!Number.isSafeInteger(bound) || bound < 1 || bound > 0x100000000) throw new Error('Invalid bound');
  const limit = Math.floor(0x100000000 / bound) * bound;
  const word = new Uint32Array(1);
  do { globalThis.crypto.getRandomValues(word); } while (word[0] >= limit);
  return word[0] % bound;
}
export function newDeck() {
  return [...'♠♥♦♣'].flatMap(suit => ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].map(rank => rank + suit));
}
export function uniformShuffle(deck, random = randomBelow) {
  const result = [...deck];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
// Gilbert–Shannon–Reeds riffle: binomial cut, then proportional interleaving.
// Every pass operates on the prior deck, preserving each packet's order.
export function riffle(deck, random = randomBelow) {
  let split = 0;
  for (let i = 0; i < deck.length; i++) split += random(2);
  const left = deck.slice(0, split), right = deck.slice(split), result = [];
  let l = 0, r = 0;
  while (l < left.length || r < right.length) {
    const a = left.length - l, b = right.length - r;
    if (random(a + b) < a) result.push(left[l++]);
    else result.push(right[r++]);
  }
  return { deck: result, split };
}
export function prepareShuffle(random = randomBelow) {
  let deck = uniformShuffle(newDeck(), random);
  const passes = [];
  for (let i = 0; i < 7; i++) {
    const pass = riffle(deck, random);
    deck = pass.deck;
    passes.push(pass);
  }
  const cut = random(51) + 1;
  deck = [...deck.slice(cut), ...deck.slice(0, cut)];
  return { passes, cut, deck };
}
export function dealHoldem(deck, seats) {
  if (![2,6,8].includes(seats) || deck.length !== 52 || new Set(deck).size !== 52 || deck.some(c => !newDeck().includes(c))) throw new Error('Invalid deck or seats');
  let cursor = 0;
  const hands = Array.from({ length: seats }, () => []);
  for (let round = 0; round < 2; round++) for (const hand of hands) hand.push(deck[cursor++]);
  const burns = [deck[cursor++]];
  const board = deck.slice(cursor, cursor + 3); cursor += 3;
  burns.push(deck[cursor++]); board.push(deck[cursor++]);
  burns.push(deck[cursor++]); board.push(deck[cursor++]);
  return { hands, board, burns, remaining: deck.slice(cursor) };
}
