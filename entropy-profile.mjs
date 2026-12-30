import {createHash,createHmac,timingSafeEqual} from 'node:crypto';

// Experimental offline profile. This is a deterministic input to the existing
// shuffle callback, not a live dealer, beacon verifier, witness, or ZK proof.
export const PROFILE='OPS-DET-HMAC-SHA256-v1';
const LEGAL_CARDS=new Set([...('♠♥♦♣')].flatMap(suit=>
  ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].map(rank=>rank+suit)));
function validDeck(deck){
  if(!Array.isArray(deck)||deck.length!==52)return false;
  const seen=new Set();
  for(let i=0;i<52;i++){
    if(!Object.hasOwn(deck,i)||!LEGAL_CARDS.has(deck[i])||seen.has(deck[i]))return false;
    seen.add(deck[i]);
  }
  return true;
}
const bytes32=(value,name)=>{
  if(!(value instanceof Uint8Array)||value.byteLength!==32)throw Error(`Invalid ${name}`);
  return Buffer.from(value);
};
const hash64=(value,name)=>{
  if(typeof value!=='string'||!(/^[0-9a-f]{64}$/).test(value))throw Error(`Invalid ${name}`);
  return value;
};
const id=(value,name)=>{
  if(typeof value!=='string'||!(/^[A-Za-z0-9._:-]{1,128}$/).test(value))throw Error(`Invalid ${name}`);
  return value;
};
const positive=(value,name)=>{
  if(!Number.isSafeInteger(value)||value<1)throw Error(`Invalid ${name}`);
  return value;
};
const utf8=value=>Buffer.from(value,'utf8');
function fields(parts){
  const chunks=[];
  for(const part of parts){
    const length=Buffer.allocUnsafe(4);
    length.writeUInt32BE(part.length);
    chunks.push(length,part);
  }
  return Buffer.concat(chunks);
}
function contextBytes(context){
  if(!context||typeof context!=='object')throw Error('Invalid deal context');
  const {tableId,handId,beaconNetwork,beaconRound,dealContextSha256,shuffleSourceSha256}=context;
  return fields([
    utf8(PROFILE),utf8(id(tableId,'table ID')),utf8(String(positive(handId,'hand ID'))),
    utf8(id(beaconNetwork,'beacon network')),
    utf8(String(positive(beaconRound,'beacon round'))),
    Buffer.from(hash64(dealContextSha256,'deal context hash'),'hex'),
    Buffer.from(hash64(shuffleSourceSha256,'shuffle source hash'),'hex')
  ]);
}
const sha256=bytes=>createHash('sha256').update(bytes).digest();
const hmac=(key,message)=>createHmac('sha256',key).update(message).digest();
const domain=(name,...parts)=>fields([utf8(PROFILE+':'+name),...parts]);

// Commit BEFORE the specified future beacon round. A 32-byte seed generated
// with a CSPRNG is mandatory; this helper cannot prove how that seed was made.
export function commitSecret({secretSeed,context}){
  const seed=bytes32(secretSeed,'secret seed');
  return sha256(domain('seed-commit',contextBytes(context),seed)).toString('hex');
}

// Call only after independently verifying the beacon signature, network and
// round, and an independent witness receipt for the prior seed commitment.
// The returned callback is private dealer/auditor material. Never ship it or
// its inputs to a player browser.
export function createBoundedDraws({secretSeed,beaconRandomness,context,expectedSeedCommitment,expectedBeaconDigest}){
  const seed=bytes32(secretSeed,'secret seed');
  const beacon=bytes32(beaconRandomness,'beacon randomness');
  const beaconDigest=Buffer.from(hash64(expectedBeaconDigest,'beacon digest'),'hex');
  if(!timingSafeEqual(beaconDigest,sha256(beacon)))throw Error('Beacon digest mismatch');
  const encodedContext=contextBytes(context);
  const expected=Buffer.from(hash64(expectedSeedCommitment,'seed commitment'),'hex');
  const actual=sha256(domain('seed-commit',encodedContext,seed));
  if(!timingSafeEqual(expected,actual))throw Error('Seed commitment mismatch');
  const key=hmac(seed,domain('derive-key',encodedContext,beacon));
  let block=Buffer.alloc(0),offset=0,counter=0n,rawWords=0,boundedDraws=0;
  function nextWord(){
    if(offset>=block.length){
      if(counter>0xffffffffffffffffn)throw Error('Entropy counter exhausted');
      const sequence=Buffer.alloc(8);
      sequence.writeBigUInt64BE(counter++);
      block=hmac(key,domain('words',sequence));
      offset=0;
    }
    const word=block.readUInt32BE(offset);
    offset+=4;
    rawWords++;
    return word;
  }
  function randomBelow(bound){
    if(!Number.isSafeInteger(bound)||bound<1||bound>0x100000000)throw Error('Invalid bound');
    const limit=Math.floor(0x100000000/bound)*bound;
    for(let attempts=0;attempts<4096;attempts++){
      const word=nextWord();
      if(word<limit){boundedDraws++;return word%bound;}
    }
    throw Error('Deterministic entropy rejection limit exceeded');
  }
  return {
    randomBelow,
    stats:()=>Object.freeze({rawWords,boundedDraws}),
    seedCommitment:expected.toString('hex'),
    // The private key and salt remain inside this closure; callers receive
    // only the hiding digest. The captured context cannot change mid-replay.
    commitDeck:deck=>{
      if(!validDeck(deck))throw Error('Invalid deck');
      return sha256(domain('deck-commit',encodedContext,beacon,
        hmac(key,domain('deck-salt')),fields(deck.map(card=>utf8(card))))).toString('hex');
    }
  };
}

// Executes the caller-supplied, byte-verified shuffle reference in a private
// auditor/dealer process. This function does NOT itself attest that the caller
// supplied the published reference or that the live room used its result.
export function replayPrivateShuffle(input,prepareShuffle){
  if(typeof prepareShuffle!=='function')throw Error('Invalid shuffle reference');
  const claimedDeck=input.expectedDeckCommitment;
  const source=createBoundedDraws(input);
  const result=prepareShuffle(source.randomBelow);
  if(!result||!validDeck(result.deck)||
     !Array.isArray(result.passes)||result.passes.length!==7||
     !Number.isInteger(result.cut)||result.cut<1||result.cut>51)
    throw Error('Invalid shuffle result');
  if(source.stats().boundedDraws!==780)throw Error('Unexpected bounded draw count');
  const deckCommitment=source.commitDeck(result.deck);
  if(claimedDeck!==undefined){
    const expected=Buffer.from(hash64(claimedDeck,'deck commitment'),'hex');
    if(!timingSafeEqual(expected,Buffer.from(deckCommitment,'hex')))throw Error('Deck commitment mismatch');
  }
  return {
    privateResult:result,
    publicCommitments:Object.freeze({profile:PROFILE,
      seedCommitment:source.seedCommitment,deckCommitment}),
    drawStats:source.stats()
  };
}
