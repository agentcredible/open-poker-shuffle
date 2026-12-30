// Historical diagnostic math. Uses the fixed 62-test family on the original records.
// No selective reruns. A discrepancy is a study result, not a reason to replace a batch.
export const PRIMARY_TEST_COUNT=62;
export const FAMILY_ALPHA=0.01;
export const SPLIT_GROUPS=[[0,17],[18,21],[22,25],[26,29],[30,33],[34,52]];

const need=(ok,message)=>{if(!ok)throw new Error(message);};
const coefficients=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
function logGamma(z){
  need(Number.isFinite(z)&&z>0,'Positive gamma argument required.');
  if(z<0.5)return Math.log(Math.PI)-Math.log(Math.sin(Math.PI*z))-logGamma(1-z);
  z-=1;let x=coefficients[0];for(let i=1;i<coefficients.length;i++)x+=coefficients[i]/(z+i);
  const t=z+7.5;return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x);
}
export function gammaUpperRegularized(a,x){
  need(Number.isFinite(a)&&a>0&&Number.isFinite(x)&&x>=0,'Invalid gamma arguments.');
  if(x===0)return 1;
  const scale=Math.exp(-x+a*Math.log(x)-logGamma(a)),epsilon=1e-14,tiny=1e-300;
  if(x<a+1){
    let sum=1/a,term=sum,ap=a;
    for(let n=1;n<=100000;n++){
      term*=x/++ap;sum+=term;
      if(Math.abs(term)<Math.abs(sum)*epsilon)return Math.max(0,Math.min(1,1-sum*scale));
    }
  }else{
    let b=x+1-a,c=1/tiny,d=1/b,h=d;
    for(let i=1;i<=100000;i++){
      const an=-i*(i-a);b+=2;d=an*d+b;if(Math.abs(d)<tiny)d=tiny;c=b+an/c;if(Math.abs(c)<tiny)c=tiny;
      d=1/d;const change=d*c;h*=change;
      if(Math.abs(change-1)<epsilon)return Math.max(0,Math.min(1,h*scale));
    }
  }
  throw new Error('Gamma calculation did not converge.');
}
export function chiSquare(observed,expected,{degreesOfFreedom=observed.length-1}={}){
  need(Array.isArray(observed)&&Array.isArray(expected)&&observed.length===expected.length&&observed.length>1,'Matching count vectors required.');
  need(observed.every(x=>Number.isSafeInteger(x)&&x>=0)&&expected.every(x=>Number.isFinite(x)&&x>=0),'Invalid diagnostic counts.');
  const count=observed.reduce((a,b)=>a+b,0),expectedTotal=expected.reduce((a,b)=>a+b,0);
  need(Math.abs(count-expectedTotal)<Math.max(1e-7,count*1e-10),'Expected counts must sum to observed total.');
  need(Number.isSafeInteger(degreesOfFreedom)&&degreesOfFreedom>0,'Positive degrees of freedom required.');
  const minExpected=Math.min(...expected);
  if(minExpected<5)return {evaluated:false,count,degreesOfFreedom,minExpected,reason:'Expected cell counts below five; chi-square approximation not used.'};
  const statistic=observed.reduce((sum,value,i)=>sum+(value-expected[i])**2/expected[i],0);
  return {evaluated:true,count,degreesOfFreedom,minExpected,statistic,pValue:gammaUpperRegularized(degreesOfFreedom/2,statistic/2)};
}
export function uniformDiagnostic(counts){const n=Array.from(counts),total=n.reduce((a,b)=>a+b,0);return chiSquare(n,Array(n.length).fill(total/n.length));}
export function serialDiagnostic(matrix){
  need(matrix.length===52*52,'Expected a 52 by 52 matrix.');
  const rows=Array(52).fill(0),columns=Array(52).fill(0);
  for(let r=0;r<52;r++)for(let c=0;c<52;c++){const n=matrix[r*52+c];need(Number.isSafeInteger(n)&&n>=0,'Invalid serial count.');rows[r]+=n;columns[c]+=n;}
  const total=rows.reduce((a,b)=>a+b,0);
  if(!total||rows.some(n=>!n)||columns.some(n=>!n))return {evaluated:false,count:total,reason:'Insufficient serial sample; empty row or column.'};
  const expected=[];for(let r=0;r<52;r++)for(let c=0;c<52;c++)expected.push(rows[r]*columns[c]/total);
  return {...chiSquare(Array.from(matrix),expected,{degreesOfFreedom:51*51}),pairing:'Disjoint pairs of consecutive shuffles; no overlapping pairs.'};
}
export function pairIndex(a,b){
  need(Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&b>=0&&a<52&&b<52&&a!==b,'Two distinct legal card indices required.');
  const lo=Math.min(a,b),hi=Math.max(a,b);return lo*(103-lo)/2+hi-lo-1;
}
export function binomial52(){
  const probabilities=[];let choose=1;
  for(let k=0;k<=52;k++){if(k)choose=choose*(53-k)/k;probabilities.push(choose/2**52);}
  return probabilities;
}
export function splitDiagnostic(counts){
  need(counts.length===53,'Expected split values 0 through 52.');
  const probabilities=binomial52(),observed=[],expected=[],total=Array.from(counts).reduce((a,b)=>a+b,0);
  for(const [lo,hi]of SPLIT_GROUPS){observed.push(Array.from(counts).slice(lo,hi+1).reduce((a,b)=>a+b,0));expected.push(probabilities.slice(lo,hi+1).reduce((a,b)=>a+b,0)*total);}
  return {...chiSquare(observed,expected),groups:SPLIT_GROUPS,observed,expected};
}
export function analyzeShuffleCounts({positions,cuts,splits,holePairs,serial}){
  need(positions.length===52&&positions.every(row=>row.length===52)&&cuts.length===51&&splits.length===7&&holePairs.length===1326,'Invalid fixed sample matrices.');
  const family=[];
  positions.forEach((row,i)=>family.push({name:`card-at-position-${i}`,kind:'uniform-52-cards',...uniformDiagnostic(row)}));
  family.push({name:'nonzero-cut',kind:'uniform-1-through-51',...uniformDiagnostic(cuts)});
  splits.forEach((row,i)=>family.push({name:`riffle-split-${i+1}`,kind:'binomial-52-0.5',...splitDiagnostic(row)}));
  family.push({name:'seat-zero-unordered-hole-pair',kind:'uniform-1326-pairs',...uniformDiagnostic(holePairs)});
  family.push({name:'consecutive-first-card-independence',kind:'52-by-52-independence',...serialDiagnostic(serial)});
  need(family.length===PRIMARY_TEST_COUNT,'The predeclared test family changed.');
  const perTestAlpha=FAMILY_ALPHA/PRIMARY_TEST_COUNT,flags=family.filter(row=>row.evaluated&&row.pValue<perTestAlpha).map(row=>row.name);
  const sampleCount=Array.from(positions[0]).reduce((a,b)=>a+b,0),expected=sampleCount/52;
  let largestCellDeviation={position:0,card:0,count:positions[0][0],z:0};
  for(let position=0;position<52;position++)for(let card=0;card<52;card++){
    const count=positions[position][card],z=expected?(count-expected)/Math.sqrt(expected*(51/52)):0;
    if(Math.abs(z)>Math.abs(largestCellDeviation.z))largestCellDeviation={position,card,count,z};
  }
  return {familyAlpha:FAMILY_ALPHA,primaryTestCount:PRIMARY_TEST_COUNT,perTestAlpha,adjustment:'Bonferroni; valid without independence between diagnostic tests.',family,flags,status:family.some(row=>!row.evaluated)?'insufficient-sample':flags.length?'review-needed':'no-predeclared-statistical-flags',largestCellDeviation,limits:['No finite sample tests all 52! permutations or proves unpredictability.','P-values are approximate diagnostic tail probabilities, not the probability the shuffler is fair.','The CSPRNG implementation and trusted server remain outside what these statistics can certify.','This shuffle/deal sample does not exercise persisted hand tracking, networking, cameras, or live wallets.','One fixed sample is retained even if flagged; no rerun-until-pass selection.']};
}


// Offline reporting only. Independent of the shuffle and showdown engines.
// Each category is exclusive; royal flushes are separated from other
// straight flushes. The benchmark covers every unordered seven-card set.
export const uniformDenominator = 133_784_560;
export const categoryBenchmarks = Object.freeze([
  ['royal-flush', 'Royal flush', 4_324],
  ['straight-flush', 'Straight flush', 37_260],
  ['four-of-a-kind', 'Four of a kind', 224_848],
  ['full-house', 'Full house', 3_473_184],
  ['flush', 'Flush', 4_047_644],
  ['straight', 'Straight', 6_180_020],
  ['three-of-a-kind', 'Three of a kind', 6_461_620],
  ['two-pair', 'Two pair', 31_433_400],
  ['one-pair', 'One pair', 58_627_800],
  ['high-card', 'High card', 23_294_460],
].map(([id, label, uniformCombinations]) => Object.freeze({ id, label, uniformCombinations })));

// Bit 0 is a deuce; bit 12 is an ace. The wheel is the one wrap allowed.
const royal = 0x1f00, wheel = 0x100f;
const hasStraight = mask =>
  (mask & (mask >>> 1) & (mask >>> 2) & (mask >>> 3) & (mask >>> 4)) !== 0 ||
  (mask & wheel) === wheel;
function hasFive(mask) {
  for (let i = 0; i < 4; i++) mask &= mask - 1;
  return mask !== 0;
}

export function rankSevenCategory(cards) {
  if (!Array.isArray(cards) || cards.length !== 7) throw new TypeError('Expected seven numeric card IDs.');
  const suits = [0, 0, 0, 0];
  let once = 0, twice = 0, thrice = 0, four = 0;
  for (const card of cards) {
    if (!Number.isInteger(card) || card < 0 || card >= 52) throw new TypeError('Expected an integer card ID from 0 to 51.');
    const suit = Math.floor(card / 13), bit = 1 << (card % 13);
    if (suits[suit] & bit) throw new TypeError('Duplicate card ID.');
    suits[suit] |= bit;
    if (thrice & bit) four |= bit;
    if (twice & bit) thrice |= bit;
    if (once & bit) twice |= bit;
    once |= bit;
  }

  // Among seven cards, at most one suit can contain at least five.
  const flushSuit = suits.find(hasFive) ?? 0;
  if ((flushSuit & royal) === royal) return 'royal-flush';
  if (hasStraight(flushSuit)) return 'straight-flush';
  if (four) return 'four-of-a-kind';
  // Two ranks with at least two cards suffice, even if both are trips.
  const multiplePairs = (twice & (twice - 1)) !== 0;
  if (thrice && multiplePairs) return 'full-house';
  if (flushSuit) return 'flush';
  if (hasStraight(once)) return 'straight';
  if (thrice) return 'three-of-a-kind';
  if (multiplePairs) return 'two-pair';
  if (twice) return 'one-pair';
  return 'high-card';
}
