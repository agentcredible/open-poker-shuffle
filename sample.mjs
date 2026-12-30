// Local aggregate demo. Never print a deck or trace.
import assert from 'node:assert/strict';
import {newDeck,prepareShuffle,dealHoldem} from './poker-shuffle.mjs';

const hands=Number(process.argv[2]??1000);
assert.ok(Number.isSafeInteger(hands)&&hands>0&&hands<=100000,'Use 1 to 100000 hands');
const suits=Array.from('♠♥♦♣');
const positions=['hole1','hole2','flop1','flop2','flop3','turn','river'];
const counts=Object.fromEntries(positions.map(name=>[name,suits.map(()=>0)]));
const cards=new Set(newDeck());
for(let i=0;i<hands;i++){
  const {deck}=prepareShuffle();
  assert.ok(deck.length===52&&new Set(deck).size===52&&deck.every(c=>cards.has(c)));
  const {hands:seats,board}=dealHoldem(deck,6);
  [...seats[0],...board].forEach((card,index)=>counts[positions[index]][suits.indexOf(card.slice(-1))]++);
}
console.log(JSON.stringify({hands,seats:6,tracked:'first recipient',suits,counts,
  note:'Fresh synthetic deals. Counts vary; this is not an audit of live hands.'},null,2));
