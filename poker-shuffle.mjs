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
const validCards = new Set(newDeck());

// Call the source exactly once per bounded draw. A malformed test tape must
// abort at the first bad value, even with one card or an empty packet left.
function checkedDraw(random, bound) {
  const value = random(bound);
  if (!Number.isSafeInteger(value) || value < 0 || value >= bound) {
    throw new RangeError('Invalid draw');
  }
  return value;
}

export function uniformShuffle(deck, random = randomBelow) {
  const result = [...deck];
  for (let i = result.length - 1; i > 0; i--) {
    const j = checkedDraw(random, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
// Gilbert–Shannon–Reeds riffle: binomial cut, then proportional interleaving.
// Every pass operates on the prior deck, preserving each packet's order.
export function riffle(deck, random = randomBelow) {
  let split = 0;
  for (let i = 0; i < deck.length; i++) split += checkedDraw(random, 2);
  const left = deck.slice(0, split), right = deck.slice(split), result = [];
  let l = 0, r = 0;
  while (l < left.length || r < right.length) {
    const a = left.length - l, b = right.length - r;
    if (checkedDraw(random, a + b) < a) result.push(left[l++]);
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
  const cut = checkedDraw(random, 51) + 1;
  deck = [...deck.slice(cut), ...deck.slice(0, cut)];
  return { passes, cut, deck };
}
export function dealHoldem(input, seats) {
  if (![2,6,8].includes(seats) || !Array.isArray(input) || input.length !== 52) {
    throw new Error('Invalid deck or seats');
  }
  // Array iteration helpers skip holes. Validate each own slot and deal
  // only from those exact values, without reading the caller's deck again.
  const deck = [], seen = new Set();
  for (let i = 0; i < 52; i++) {
    if (!Object.hasOwn(input, i)) throw new Error('Invalid deck or seats');
    const card = input[i];
    if (!validCards.has(card) || seen.has(card)) throw new Error('Invalid deck or seats');
    seen.add(card);
    deck.push(card);
  }
  let cursor = 0;
  const hands = Array.from({ length: seats }, () => []);
  for (let round = 0; round < 2; round++) for (const hand of hands) hand.push(deck[cursor++]);
  const burns = [deck[cursor++]];
  const board = deck.slice(cursor, cursor + 3); cursor += 3;
  burns.push(deck[cursor++]); board.push(deck[cursor++]);
  burns.push(deck[cursor++]); board.push(deck[cursor++]);
  return { hands, board, burns, remaining: deck.slice(cursor) };
}
