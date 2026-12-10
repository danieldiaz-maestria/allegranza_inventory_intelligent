const assert=require('node:assert/strict');
const m=require('../assets/commercial.js');
const houses=[...Array.from({length:40},(_,i)=>({id:'A'+String(i+1).padStart(2,'0')})),...Array.from('BCDEFGHI').flatMap(b=>Array.from({length:10},(_,i)=>({id:b+String(i+1).padStart(2,'0')}))),...Array.from({length:4},(_,i)=>({id:'J'+String(i+1).padStart(2,'0')}))].map(h=>({...h,enabled:false,status:'pendiente'}));
assert.equal(houses.length,124);
assert.equal(houses.filter(h=>m.isExcluded(h.id)).length,13);
assert.deepEqual([1,2,3,4].map(s=>houses.filter(h=>m.stage(h.id)===s).length),[37,28,29,30]);
assert.deepEqual(m.limits,[17,33,48,63,78,94,111]);
for(let n=0;n<=111;n++){const x=m.commercialState(n);assert.equal(x.tier,m.limits.findIndex(v=>n<v));assert.equal(x.available,x.remaining);}
assert.equal(m.commercialState(14,3).available,0);
assert.throws(()=>m.commercialState(14,4));
const first=m.recommend(houses,63);
assert.equal(first.length,63);assert.equal(new Set(first).size,63);
assert.deepEqual([1,2,3,4].map(s=>first.filter(id=>m.stage(id)===s).length),[33,24,6,0]);
assert.ok(first.every(id=>!m.isExcluded(id)));
const next=m.recommend(houses.map(h=>({...h,enabled:first.includes(h.id)})),15);
assert.equal(next.length,15);assert.ok(next.every(id=>!first.includes(id)));
console.log('Commercial rules: OK');
