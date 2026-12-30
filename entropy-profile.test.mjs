import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {commitSecret,createBoundedDraws,replayPrivateShuffle,PROFILE} from './entropy-profile.mjs';

// The release kit places its byte-pinned 1.0.1 reference next to this test.
// In the source workspace, load that same source from its frozen ZIP without
// creating a copy or accidentally testing the older in-app module instead.
const shuffleUrl=new URL('./poker-shuffle.mjs',import.meta.url);
const sourceBytes=existsSync(fileURLToPath(shuffleUrl))?readFileSync(shuffleUrl):
  execFileSync('unzip',['-p',fileURLToPath(new URL('../v1.0.1/open-poker-shuffle-1.0.1.zip',import.meta.url)),
    'poker-shuffle.mjs']);
const {prepareShuffle,dealHoldem}=await import('data:text/javascript;base64,'+sourceBytes.toString('base64'));
const sourceHash=createHash('sha256').update(sourceBytes).digest('hex');
assert.equal(sourceHash,'ac1b67bce1969a97d9720648cd3183d68dedb94592ce467793f92ddce89556c5');
const secretSeed=Buffer.from(Array.from({length:32},(_,i)=>i));
const beaconRandomness=Buffer.from(Array.from({length:32},(_,i)=>255-i));
const context={tableId:'table-17',handId:42,beaconNetwork:'fixture-chain',beaconRound:311,
  dealContextSha256:'a'.repeat(64),shuffleSourceSha256:sourceHash};
const input={secretSeed,beaconRandomness,context,
  expectedSeedCommitment:commitSecret({secretSeed,context}),
  expectedBeaconDigest:createHash('sha256').update(beaconRandomness).digest('hex')};

test('deterministic private replay yields exactly one stable canonical result for fixed inputs',()=>{
  const first=replayPrivateShuffle(input,prepareShuffle),second=replayPrivateShuffle(input,prepareShuffle);
  assert.equal(first.publicCommitments.profile,PROFILE);
  assert.equal(first.publicCommitments.seedCommitment,input.expectedSeedCommitment);
  assert.equal(first.publicCommitments.seedCommitment,'23daad5c755c0ead4953e5f483a3cac00c0ad4863086e6e991efeb54ad3c4c91');
  assert.equal(first.publicCommitments.deckCommitment,'224ba21431d53186dea38aacb13ce5eacb9000bc149c200b3dfef80a6c51f5a8');
  assert.deepEqual(first.privateResult,second.privateResult);
  assert.equal(first.publicCommitments.deckCommitment,second.publicCommitments.deckCommitment);
  assert.equal(first.privateResult.deck.length,52);
  assert.equal(new Set(first.privateResult.deck).size,52);
  assert.deepEqual(first.privateResult.deck.slice(0,10),['9♥','4♠','9♠','5♣','6♠','5♥','4♣','A♦','K♠','6♥']);
  assert.equal(first.privateResult.cut,32);
  assert.equal(first.privateResult.passes.length,7);
  assert.equal(first.drawStats.boundedDraws,780);
  assert.equal(first.drawStats.rawWords,780);
  assert.deepEqual(dealHoldem(first.privateResult.deck,6).board,['K♣','A♣','6♦','J♥','3♣']);
});

test('fresh hand, beacon, or private seed yields a different commitment and deck',()=>{
  const original=replayPrivateShuffle(input,prepareShuffle);
  for(const change of [
    {context:{...context,handId:43}},
    {context:{...context,beaconRound:312}},
    {beaconRandomness:Buffer.alloc(32,23)},
    {secretSeed:Buffer.alloc(32,71)}
  ]){
    const changed={...input,...change};
    changed.expectedSeedCommitment=commitSecret(changed);
    changed.expectedBeaconDigest=createHash('sha256').update(changed.beaconRandomness).digest('hex');
    const result=replayPrivateShuffle(changed,prepareShuffle);
    assert.notDeepEqual(result.privateResult.deck,original.privateResult.deck);
    assert.notEqual(result.publicCommitments.deckCommitment,original.publicCommitments.deckCommitment);
  }
});

test('private seed must match the pre-beacon commitment and fixed deal context',()=>{
  assert.throws(()=>createBoundedDraws({...input,secretSeed:Buffer.alloc(32,99)}),/Seed commitment mismatch/);
  assert.throws(()=>createBoundedDraws({...input,context:{...context,dealContextSha256:'b'.repeat(64)}}),/Seed commitment mismatch/);
  assert.throws(()=>createBoundedDraws({...input,context:{...context,beaconNetwork:'another-chain'}}),/Seed commitment mismatch/);
  assert.throws(()=>createBoundedDraws({...input,context:{...context,shuffleSourceSha256:'b'.repeat(64)}}),/Seed commitment mismatch/);
});

test('private replay rejects beacon bytes that differ from the witnessed digest',()=>{
  assert.throws(()=>createBoundedDraws({...input,beaconRandomness:Buffer.alloc(32,23)}),
    /Beacon digest mismatch/);
  assert.throws(()=>createBoundedDraws({...input,expectedBeaconDigest:'0'.repeat(64)}),
    /Beacon digest mismatch/);
});

test('private audit checks the published deck commitment against the canonical replay',()=>{
  const original=replayPrivateShuffle(input,prepareShuffle);
  assert.equal(replayPrivateShuffle({...input,expectedDeckCommitment:original.publicCommitments.deckCommitment},
    prepareShuffle).publicCommitments.deckCommitment,original.publicCommitments.deckCommitment);
  assert.throws(()=>replayPrivateShuffle({...input,expectedDeckCommitment:'0'.repeat(64)},prepareShuffle),
    /Deck commitment mismatch/);
});

test('a callback cannot retarget a deal by mutating input after derivation begins',()=>{
  const original=replayPrivateShuffle(input,prepareShuffle);
  const mutable={...input,secretSeed:Buffer.from(secretSeed),beaconRandomness:Buffer.from(beaconRandomness),
    context:{...context}};
  const attacked=replayPrivateShuffle(mutable,random=>{
    mutable.secretSeed.fill(0);
    mutable.beaconRandomness.fill(0);
    mutable.context.handId=999;
    mutable.expectedSeedCommitment='0'.repeat(64);
    return prepareShuffle(random);
  });
  assert.deepEqual(attacked.privateResult.deck,original.privateResult.deck);
  assert.deepEqual(attacked.publicCommitments,original.publicCommitments);
});

test('invalid private input, noncanonical identifiers and bounds fail closed',()=>{
  assert.throws(()=>commitSecret({secretSeed:Buffer.alloc(31),context}),/secret seed/);
  assert.throws(()=>createBoundedDraws({...input,beaconRandomness:Buffer.alloc(31)}),/beacon randomness/);
  for(const bad of [0,-1,1.5,Number.MAX_SAFE_INTEGER+1])
    assert.throws(()=>commitSecret({secretSeed,context:{...context,handId:bad}}),/hand ID/);
  assert.throws(()=>commitSecret({secretSeed,context:{...context,tableId:'a/b'}}),/table ID/);
  assert.throws(()=>commitSecret({secretSeed,context:{...context,dealContextSha256:'x'.repeat(64)}}),/deal context hash/);
  const random=createBoundedDraws(input).randomBelow;
  for(const bad of [0,-1,1.5,Number.MAX_SAFE_INTEGER,NaN])assert.throws(()=>random(bad),/Invalid bound/);
  for(const bound of [1,2,3,52,0x100000000]){
    const value=random(bound);
    assert.ok(Number.isInteger(value)&&value>=0&&value<bound);
  }
});

test('32-bit rejection discards out-of-range words rather than biasing a large bound',()=>{
  const source=createBoundedDraws(input);
  assert.deepEqual(Array.from({length:8},()=>source.randomBelow(0x80000001)),
    [402914860,1070083054,414318457,2104073264,313078060,38287689,1033314015,472595352]);
  assert.deepEqual(source.stats(),{rawWords:16,boundedDraws:8});
});

test('confidential replay rejects an incomplete or malformed shuffle reference',()=>{
  assert.throws(()=>replayPrivateShuffle(input,()=>({deck:[],passes:[],cut:1})),/Invalid shuffle result/);
  const sparseDeck=[...prepareShuffle(()=>0).deck];
  delete sparseDeck[12];
  assert.throws(()=>replayPrivateShuffle(input,()=>({deck:sparseDeck,passes:new Array(7).fill({}),cut:1})),/Invalid shuffle result/);
  assert.throws(()=>createBoundedDraws(input).commitDeck(sparseDeck),/Invalid deck/);
  const shapeOnly=()=>({deck:prepareShuffle(()=>0).deck,passes:new Array(7).fill({}),cut:1});
  assert.throws(()=>replayPrivateShuffle(input,shapeOnly),/Unexpected bounded draw count/);
  assert.throws(()=>replayPrivateShuffle(input,null),/Invalid shuffle reference/);
});

test('the publication object contains commitments, never seed or private cards',()=>{
  const replay=replayPrivateShuffle(input,prepareShuffle);
  assert.deepEqual(Object.keys(replay.publicCommitments),['profile','seedCommitment','deckCommitment']);
  const publicJson=JSON.stringify(replay.publicCommitments);
  assert.ok(!publicJson.includes(secretSeed.toString('hex')));
  assert.ok(!publicJson.includes(beaconRandomness.toString('hex')));
  for(const card of replay.privateResult.deck)assert.ok(!publicJson.includes(card));
  assert.ok(!publicJson.includes('privateResult'));
});
