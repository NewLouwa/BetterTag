const {test}=require('node:test'),assert=require('node:assert/strict');
const {size,bounds,select,collect,since}=require('../BetterTag/better-tag.js');
test('decimal and binary, inclusive limits and validation',()=>{
  assert.deepEqual(bounds({min:'1,25',max:'2',unit:1}),{lo:1250000000n,hi:2000000000n});
  assert.deepEqual(bounds({min:'0',max:'1',unit:2}),{lo:0n,hi:1048576n});
  assert.deepEqual(bounds({min:'0.0000001',max:'',unit:0}),{lo:1n,hi:null});
  for(const min of ['-1','5','NaN'])assert.throws(()=>bounds({min,max:'2',unit:0}));
  assert.equal(bounds({min:'',max:'',unit:1}),null);
});
test('distinct ids, exact bytes and missing data',()=>{
  assert.equal(size([{id:1,size:2},{id:1,size:2},{id:3,size:'10000000000'}]),10000000002n);
  for(const f of [[],null,[{id:1,size:null}],[{id:1,size:1},{id:2,size:-1}]])assert.equal(size(f),null);
  assert.equal(size([{id:1,size:0}]),0n);
});
test('global order and complete pages across 25 batches',async()=>{
  const all=Array.from({length:12500},(_,i)=>({id:String(i+1),files:[{id:i,size:i%100}]}));
  const rows=await collect(async p=>({count:all.length,scenes:all.slice((p-1)*500,p*500)}),()=>{});
  const range={lo:97n,hi:98n};
  for(const per_page of [24,50]) {
    const ids=[];
    for(let page=1;page<=Math.ceil(250/per_page);page++)
      ids.push(...select(rows,range,{per_page,page,sort:'filesize',direction:'DESC'}).ids);
    assert.deepEqual(ids,[99,98].flatMap(n=>Array.from({length:125},(_,i)=>i*100+n)));
  }
});
test('inconsistent snapshot rejected',async()=>{
  await assert.rejects(collect(async()=>({count:2,scenes:[{id:1}]}),()=>{}),/changed/);
});
test('calendar days include today',()=>{
  assert.equal(since(7,new Date(2026,0,2)),'2025-12-27');
  assert.equal(since(1,new Date(2026,0,2)),'2026-01-02');
});
