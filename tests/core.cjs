const {test}=require('node:test'),assert=require('node:assert/strict');
const {size,bounds,select,collect,since}=require('../BetterTag/better-tag.js');
const {measurements,summarize,storageOptions,defaults}=require('../BetterTag/better-tag.js');
const {weights,makeScorer,initialTags,tagText}=require('../BetterTag/better-tag.js');
const {rulesOf,recipes,smartMatch,monthStart,due}=require('../BetterTag/better-tag.js');
const group=(op,...children)=>({op,children}),rule=(field,value,cmp='min')=>({field,value,cmp});
const tree=logic=>storageOptions({min:'',max:'',unit:1,logic});
test('groups count whole native results, before pagination, including nested exclusions',()=>{
  const rows=Array.from({length:1100},(_,i)=>({id:String(i+1),bytes:BigInt(i)*1000000000n,
    dimensions:[{width:1920},{video_codec:'hevc'}],unseen:i%2===0,tagIds:i%5?[]:['3']}));
  const query=group('and',rule('size','5'),group('or',rule('width','3840'),rule('video_codec','h265')),
    group('except',group('or',rule('tag','3'),rule('watched','yes'))));
  const options=tree(JSON.parse(JSON.stringify(query)));
  const page=select(rows,options,{page:2,per_page:24},[{id:'3'}]);
  const expected=rows.filter((_,i)=>i>=5&&i%2===0&&i%5);
  assert.deepEqual(page.ids,expected.slice(24,48).map(x=>+x.id));
  assert.equal(page.count,expected.length);
  assert.throws(()=>select(rows,options,{}),/missingTag/);
});
test('paused and empty groups are neutral, studio and performer names use exact case-insensitive matches',()=>{
  const off={...group('or',rule('tag','1')),off:true};
  assert.equal(tree(group('except',off,group('and'))),null);
  const rows=[{id:'4',bytes:null,studio:{name:'Star'},performers:[{name:'Ada'}]}];
  assert.equal(select(rows,tree(group('and',off,rule('studio','STAR'),rule('performer','ada'))),{}).count,1);
  assert.equal(select(rows,tree(group('and',rule('size','0'))),{}).count,0);
});
test('reject impossible ranges, exclusions, unknown fields and excessive imports',()=>{
  assert.throws(()=>tree(group('and',rule('size','5'),rule('size','4','max'))),/conflict/);
  assert.throws(()=>tree(group('and',rule('tag','1'),group('except',rule('tag','1')))),/conflict/);
  assert.throws(()=>tree(group('or',rule('unknown','1'))),/logic/);
  assert.throws(()=>tree(group('or',...Array(80).fill(rule('size','5')))),/logic/);
  assert.throws(()=>tree(Array(7).fill(0).reduce(n=>group('and',n),rule('size','5'))),/logic/);
});
test('collection snapshots cover all pages and flag partial totals',()=>{
 const rows=[{id:'1',bytes:7n},{id:'2',bytes:null},{id:'3',bytes:5n}];
 const view=select(rows,{smart:{id:'custom-42'}},{page:2,per_page:1,sort:'filesize',direction:'ASC'});
 assert.deepEqual(view.members,[3,1,2]);
 assert.deepEqual(view.ids,[1]);
 assert.equal(view.partial,true);
 assert.equal(view.filesize,12);
});
test('collections combine dimensions, tags and indexed tracks without inventing matches',()=>{
 const row={id:'7',tagIds:[],dimensions:[{width:2160,height:3840}],captions:[]};
 const flags={uhd:true,multi:true,french:true,untagged:true};
 assert.equal(smartMatch(row,flags,null),false);
 const index={items:{7:{audio:[{},{}],subs:['fra']}}};
 assert.equal(smartMatch(row,flags,index),true);
 assert.equal(smartMatch({...row,tagIds:['1']},flags,index),false);
 assert.equal(smartMatch(row,{multi:true},{items:{7:{audio:[{}]}}}),false);
 assert.equal(smartMatch({...row,dimensions:[{width:1920,height:1080}]},flags,index),false);
 assert.equal(smartMatch({...row,captions:[{language_code:'fr-CA'}]},{french:true},null),true);
 assert.equal(smartMatch({...row,captions:[{language_code:'en'}]},{french:true},null),false);
});
test('collection periods and visible refresh schedule',()=>{
 assert.equal(monthStart(new Date(2028,1,29)),'2028-02-01');
 assert.equal(monthStart(new Date(2027,0,1)),'2027-01-01');
 assert.equal(due(60000,0,1,true,false),true);
 assert.equal(due(59999,0,1,true,false),false);
 assert.equal(due(60000,0,1,false,false),false);
 assert.equal(due(60000,0,1,true,true),false);
});
test('seven dynamic collections, strict lower size boundaries',()=>{
 const items=recipes(en=>en);
 assert.equal(new Set(items.map(x=>x.id)).size,7);
 for(const p of items) {
   const options=storageOptions({...p.draft,smart:p.flags});
   assert(options.smart);
   if(p.id==='large') assert.equal(options.lo,10000000001n);
   if(p.id==='bare') assert.equal(options.lo,2000000001n);
 }
});
const tags=[{id:'a',parents:[{id:'e'}]},{id:'b'},{id:'c'},{id:'d',parents:[{id:'a'}]},{id:'e',parents:[{id:'d'}]}];
function ranking(ids='abc',other={}) {
 const spec=initialTags();
 spec.slots.forEach((s,i)=>s.id=ids[i]||'');
 return weights({...spec,...other});
}
test('weights, normalized active slots and exact cutoff',()=>{
 assert.equal(makeScorer(ranking(),tags)(['a','c']),70);
 assert.equal(makeScorer(ranking('a'),tags)(['a']),100);
 assert.equal(makeScorer(ranking('ab'),tags)(['a']),100*60/90);
 assert.equal(makeScorer(ranking('ab',{threshold:67}),tags)(['a']),null);
 assert.equal(makeScorer(ranking('abc',{threshold:70}),tags)(['a','c']),70);
 assert.equal(makeScorer(ranking(),tags)([]),0);
 assert.equal(tagText('  ÉtÉ '),'ete');
});
test('duplicate IDs, missing tags and invalid values are rejected',()=>{
 assert.equal(ranking(''),null);
 assert.throws(()=>ranking('aba'),/duplicate/);
 assert.throws(()=>makeScorer(ranking('z'),tags),/missingTag/);
 assert.throws(()=>ranking('a',{threshold:101}),/percent/);
 assert.throws(()=>ranking('a',{slots:[{id:'a',weight:0}]}),/zero/);
});
test('cycles terminate, descendants count once, all means every selected slot',()=>{
 assert.equal(makeScorer(ranking('abc',{descendants:true}),tags)(['a','d','e','d']),60);
 assert.equal(makeScorer(ranking(),tags)(['d','e']),0);
 const scorer=makeScorer(ranking('abc',{descendants:true,all:true}),tags);
 assert.equal(scorer(['e','b']),null);
 assert.equal(scorer(['e','b','c']),100);
});
test('score precedes size and ID, missing size last, native order preserved on request',()=>{
 const rows=[['3',2n,['a']],['1',2n,['a']],['4',null,['a']],['2',8n,['c']],['5',1n,['a','c']]]
   .map(([id,bytes,tagIds])=>({id,bytes,tagIds}));
 const f={sort:'filesize',direction:'DESC'};
 assert.deepEqual(select(rows,{tags:ranking()},f,tags).ids,[5,1,3,4,2]);
 assert.deepEqual(select(rows,{tags:ranking(),lo:2n},f,tags).ids,[1,3,2]);
 assert.deepEqual(select(rows,{tags:ranking('abc',{order:'native'})},f,tags).ids,[2,1,3,5,4]);
 assert.deepEqual(select(rows,{tags:ranking('abc',{order:'native'})},{sort:'date'},tags).ids,[3,1,4,2,5]);
});
const video={id:'1',size:120000000,duration:120,bit_rate:8000000};
const second={id:'2',size:30000000,duration:60,bit_rate:4000000};
const sample={id:'1',files:[video,second,video],play_count:0,play_duration:0,resume_time:0,
  studio:{id:'11',name:'Studio'},performers:[{id:'5',name:'P'},{id:'6',name:'Q'}]};
const config=opts=>storageOptions({min:'',max:'',unit:1,storage:{...defaults,...opts}});
test('combined file metrics and exact target savings',()=>{
 const row=measurements(sample);
 assert.equal(row.minute,50);
 assert.equal(row.rate,20/3);
 const s=summarize([row],5);
 assert.equal(s.saving,45000000);
 assert.equal(s.eligible,1);
 assert.equal(s.total,150000000);
 assert.equal(s.unseenBytes,s.total);
 assert.equal(s.studios[0].bytes,s.total);
 assert.equal(s.people.length,2);
 assert(s.people.every(p=>p.bytes===s.total));
});
test('shared files counted once, per-scene mean, missing duration',()=>{
 const s=summarize([measurements(sample),measurements({...sample,id:'2',files:[video],play_count:1}),
   measurements({...sample,id:'3',files:[{id:'3',size:30000000,duration:0}]})],5);
 assert.equal(s.total,180000000);
 assert.equal(s.average,100000000);
 assert.equal(s.saving,45000000);
 assert.equal(s.missing,1);
 assert.equal(s.studios[0].bytes,s.total);
});
test('partial and completed plays excluded, min/max inclusive, rankings before paging',()=>{
 const rows=[sample,{...sample,id:'2',resume_time:1},{...sample,id:'3',play_duration:1},
   {...sample,id:'4',play_count:1}].map(measurements);
 const page=select(rows,config({minuteMin:'50',minuteMax:'50',rateMin:'6,5',rateMax:'7'}),{page:2,per_page:1});
 assert.deepEqual(page.ids,[2]);assert.equal(page.stats.count,4);
 assert.deepEqual(select(rows,config({unseen:true}),{}).ids,[1]);
 assert.throws(()=>config({target:'0'}));
 assert.throws(()=>config({rateMin:'10',rateMax:'9'}));
 assert.equal(select([measurements({id:'4',files:[]})],config({rateMin:'0'}),{}).count,0);
});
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
test('fixed dates include the full final day at month and year boundaries',()=>{
  const {dateInput}=require('../BetterTag/better-tag.js');
  assert.deepEqual(dateInput({from:'2024-02-28',to:'2024-02-29'}),
    {modifier:'BETWEEN',value:'2024-02-28',value2:'2024-03-01'});
  assert.equal(dateInput({from:'2026-12-31',to:'2026-12-31'}).value2,'2027-01-01');
});
test('a rolling shortcut is recalculated each day',()=>{
  const {dateInput}=require('../BetterTag/better-tag.js');
  const RealDate=Date;
  try {
    for(const day of [15,16]){
      global.Date=class extends RealDate {constructor(...args){super(...(args.length?args:[2026,5,day,12]));}};
      assert.equal(dateInput({days:7}).value,'2026-06-'+String(day-6).padStart(2,'0'));
    }
  } finally {global.Date=RealDate;}
});
test('collection size uses readable units',()=>{
 const {librarySize}=require('../BetterTag/better-tag.js');
 assert.equal(librarySize(12500,true),'12,5 ko');
 assert.equal(librarySize(7,false),'7 B');
 assert.equal(librarySize(1450000000,false),'1.45 GB');
 for(const [bytes,text] of [[999,'999 B'],[1000,'1 kB'],[999999,'1 MB'],[999994999,'999.99 MB'],[999995000,'1 GB'],[999999999,'1 GB'],[999999999999,'1 TB'],[1500000000000,'1.5 TB'],[2e15,'2,000 TB']])
   assert.equal(librarySize(bytes,false),text);
});
const {videoRules}=require('../BetterTag/better-tag.js');
test('all positive video conditions must hold on the same file, exclusions cover all versions',()=>{
 const a={width:3840,height:2160,video_codec:'h264',frame_rate:23.976};
 const b={width:1920,height:1080,video_codec:'h265',frame_rate:60};
 const width={op:'and',field:'width',cmp:'min',value:'3840'};
 const codec={op:'or',field:'video_codec',value:'HEVC'};
 const fps={op:'or',field:'frame_rate',cmp:'eq',value:'23,976'};
 assert.equal(videoRules([width,codec])([a,b]),false);
 assert.equal(videoRules([width,codec,fps])([a,b]),true);
 assert.equal(videoRules([width,fps,{...codec,op:'except'}])([a,b]),false);
 assert.equal(videoRules([width])([]),false);
 assert.equal(videoRules([{...codec,op:'except'}])([]),true);
});
test('video units, ratio tolerance, codecs, extension, missing values and validation',()=>{
 const test=(field,value,cmp='min')=>videoRules([{op:'and',field,value,cmp}]);
 const files=[{width:1920,height:1088,duration:90,bit_rate:2500000,basename:'Movie.MKV',audio_codec:'AC-3'}];
 for(const [field,value] of [['ratio','16:9'],['duration','1,5'],['orientation','wide'],['audio_codec','ac3'],['extension','.mkv'],['bit_rate','2.5']]){
   assert(test(field,value)(files));assert(!test(field,value)([{}]));
 }
 assert(!test('duration','1.49','max')(files));
 assert(!test('ratio','1:1')(files));
 for(const [k,v] of [['ratio','0:0'],['height','-1'],['duration',''],['invalid','abc']])assert.throws(()=>test(k,v),/video/);
});
test('AND and two OR groups, EXCEPT and penalties normalize independently',()=>{
 const ids='abcdefghij'.split('');
 const dir=ids.map(id=>({id,parents:[]}));
 const slots=['and','or','or','or2','or2','except','penalty','prefer','prefer','prefer'].map((mode,i)=>({id:ids[i],mode,weight:'10'}));
 const score=makeScorer(weights({...initialTags(),slots}),dir);
 assert.equal(score(['a','b','d']),37.5);
 assert.equal(score(['a','b','e','g']),25);
 assert.equal(score(['a','b','e','f']),null);
 assert.equal(score(['a','b']),null);
 assert.equal(score(['a','d']),null);
 assert.equal(score(['b','d']),null);
 assert.throws(()=>weights({...initialTags(),slots:slots.concat(slots[0])}),/mode/);
 const veto=makeScorer(weights({...initialTags(),slots:slots.slice(5,7)}),dir);
 assert.equal(veto(['g']),90);assert.equal(veto([]),100);assert.equal(veto(['f']),null);
});
test('advanced rules survive a JSON round trip and filter before pagination',()=>{
 const draft={min:'',max:'',unit:1,video:[{field:'height',op:'and',cmp:'min',value:'720'}]};
 const rows=[360,720,1080,2160].map((height,i)=>({id:String(i+1),bytes:null,dimensions:[{height}]}));
 const view=select(rows,storageOptions(JSON.parse(JSON.stringify(draft))),{page:2,per_page:1});
 assert.equal(view.count,3);assert.deepEqual(view.ids,[3]);
});
const manager=require('../BetterTag/tag-manager.js');
test('duplicate hints explain normalization, plurals, aliases and dictionary matches',()=>{
 const names=['Île-bleue','ile bleue','Outdoor','Outdoors','French','Français','Water','Beach','7','8'];
 const tags=names.map((name,i)=>({name,id:String(i),aliases:i===7?['Water']:[]}));
 assert.deepEqual(manager.duplicatePairs(tags).map(p=>p.reason).sort(),['alias','plural','spelling','variant']);
});
test('hierarchy catches cycles, multiple parents and redundant links',()=>{
 const tags=[[],[0],[0,1],[4],[3]].map((parents,id)=>({id,parents:parents.map(id=>({id}))}));
 const graph=manager.treeFlags(tags);
 assert(graph.redundant(tags[2]));assert(graph.cycle(tags[3]));assert(!graph.cycle(tags[1]));
});
test('scene tag changes preserve unrelated tags and never add duplicates',()=>{
 const ids=['1','3'];
 assert.deepEqual(manager.sceneTags(ids,'add','','1'),ids);
 assert.deepEqual(manager.sceneTags(ids,'add','',['2','3','4']),['1','2','3','4']);
 assert.deepEqual(manager.sceneTags(ids,'remove',['1','3'],''),[]);
 assert.deepEqual(manager.sceneTags(ids,'replace','2','4'),ids);
 assert.deepEqual(manager.sceneTags(ids,'replace','3','1'),['1']);
 assert.deepEqual(manager.sceneTags(ids,'remove','1',''),['3']);
});
test('tag metrics count shared files once, distinct people and plays',()=>{
 const row={created_at:'2026-01-01',tags:[{id:'a',name:'A'},{id:'b',name:'B'}],performers:[{id:'1'}],
   studio:{id:'3'},files:[{id:'1',height:1080,width:1920,size:20,duration:90}]};
 const result=manager.aggregate([row,{...row,play_count:2}],'a');
 assert.equal(result.bytes,20);assert.equal(result.seconds,90);assert.equal(result.people,1);
 assert.equal(result.played,1);assert.deepEqual(result.related,[['B',2]]);
});
test('unused tag protection covers seven content categories and both directions of hierarchy',()=>{
 const row={parents:[],children:[],scene_count:0,scene_marker_count:0,image_count:0,gallery_count:0,studio_count:0,performer_count:0,group_count:0};
 assert(manager.bare(row));assert(!manager.bare({...row,children:[{id:2}]}));
 for(const field of Object.keys(row).filter(k=>k.endsWith('_count')))assert(!manager.bare({...row,[field]:1}));
});
const {ageAt,sceneAges}=require('../BetterTag/better-tag.js');
test('performer age counts completed years and handles birthdays, leap days and partial dates',()=>{
 assert.equal(ageAt('1990-06-15','2020-06-14'),29);
 assert.equal(ageAt('1990-06-15','2020-06-15'),30);
 assert.equal(ageAt('1992-02-29','2021-02-28'),28);
 assert.equal(ageAt('1992-02-29','2021-03-01'),29);
 assert.equal(ageAt('1990','2020-03'),30);
 for(const pair of [[null,'2020-01-01'],['1990-01-01',null],['','2020'],['unknown','2020']])assert.equal(ageAt(...pair),null);
});
test('scene age prefers production date, falls back to release and ignores unknown birthdates',()=>{
 const performers=[{birthdate:'1990-01-01'},{birthdate:null}];
 assert.deepEqual(sceneAges({production_date:'2015-05-01',date:'2020-05-01',performers}),[25]);
 assert.deepEqual(sceneAges({production_date:null,date:'2020-05-01',performers}),[30]);
 assert.deepEqual(sceneAges({production_date:null,date:null,performers}),[]);
 assert.deepEqual(sceneAges({date:'2020-05-01',performers:[]}),[]);
});
test('age filter is inclusive, needs one matching performer and applies before pagination',async()=>{
 const scene=(id,date,...born)=>({id:String(id),files:[],production_date:null,date,performers:born.map(birthdate=>({birthdate}))});
 const scenes=[scene(1,'2020-01-01','1995-01-01'),scene(2,'2020-01-01','1990-01-01'),scene(3,'2020-01-01','1980-01-01','1992-01-01'),
  scene(4,null,'1995-01-01'),scene(5,'2020-01-01',null),scene(6,'2020-01-01'),scene(7,'2020-01-01','2010-01-01')];
 const rows=await collect(async()=>({count:scenes.length,scenes}),()=>{});
 const pick=(min,max,filter={})=>select(rows,storageOptions({min:'',max:'',unit:1,age:{min,max}}),filter);
 assert.deepEqual(pick('25','30').ids,[1,2,3]);
 assert.deepEqual(pick('29','').ids,[2,3]);
 assert.deepEqual(pick('','25').ids,[1]);
 const page=pick('25','30',{page:2,per_page:2});
 assert.equal(page.count,3);assert.deepEqual(page.ids,[3]);
 assert.equal(storageOptions({min:'',max:'',unit:1,age:{min:'',max:''}}),null);
 assert.throws(()=>pick('30','25'),/range/);
 for(const bad of ['17','x','25.5','-1'])assert.throws(()=>pick(bad,''),/age/);
});
test('each panel error message has its own key, so none hides another',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../BetterTag/better-tag.js'),'utf8');
 const map=source.match(/role:'alert'\},\(\{([\s\S]*?)\}\)\[error\]/)[1];
 const keys=[...map.matchAll(/^\s*(\w+):t\(/gm)].map(x=>x[1]);
 assert(keys.length>10);assert.deepEqual(keys,[...new Set(keys)]);
});
test('damaged stored lists fall back to their valid entries',()=>{
 const {list}=require('../BetterTag/better-tag.js');
 const from=(key,raw,...rest)=>list(key,rest[0],{getItem:k=>k==='betterTag.'+key?raw:null});
 const good={name:'A',draft:{min:''}};
 for(const key of ['collections','presets','backup']){
   for(const raw of [null,'{"a":1}','"text"','5','not json','null'])assert.deepEqual(from(key,raw),[]);
   assert.deepEqual(from(key,JSON.stringify([null,5,'x',{},{name:'B'},{name:3,draft:{}},good])),[good]);
 }
 assert.equal(from('backup','{}',null),null);
 assert.deepEqual(from('backup','[]',null),[]);
 assert.deepEqual(from('operations','[null,5,{"key":"a"}]'),[{key:'a'}]);
 assert.deepEqual(from('ignored','["1-2",null,3]'),['1-2']);
 assert.deepEqual(from('seen.custom-1','[1,null,"2",3]'),[1,3]);
 assert.deepEqual(from('seen.custom-1','{}',[7]),[7]);
});
test('an EXCEPT tag needs no weight',()=>{
 const spec=weights({...initialTags(),slots:[{id:'a',mode:'except',weight:''}]});
 assert.equal(makeScorer(spec,tags)(['a']),null);
 assert.equal(makeScorer(spec,tags)([]),100);
 assert.throws(()=>weights({...initialTags(),slots:[{id:'a',mode:'and',weight:''}]}),/percent/);
});
test('collection import accepts real exports and rejects malformed items',()=>{
 const {validCollection}=require('../BetterTag/better-tag.js');
 const good={id:'custom-1',name:'A',query:'',sort:'date',direction:'DESC',draft:{min:'1',max:'',unit:1},date:null,flags:{},
   native:{tags:{modifier:'INCLUDES',value:{items:[{id:'1',label:'Forest'}],excluded:[],depth:0}}}};
 const ranked=order=>({draft:{...good.draft,ranking:{...initialTags(),order}}});
 for(const patch of [{},{date:{days:7,signature:'x'}},{date:{month:true}},{date:{from:'2024-02-28',to:'2024-02-29'}},{date:{fixed:['BETWEEN','2024-01-01','']}},
   {date:{fixed:['IS_NULL',null,'']}},{folder:'F',description:null},ranked('ASC'),ranked('native')])
   assert(validCollection(JSON.parse(JSON.stringify({...good,...patch}))),JSON.stringify(patch));
 for(const item of recipes(en=>en))assert(validCollection(item),item.id);
 for(const bad of [null,5,[],{}])assert.equal(validCollection(bad),false);
 for(const patch of [{name:' '},{name:5},{query:null},{sort:1},{direction:'UP'},{native:[]},{native:null},{draft:null},{draft:{...good.draft,min:'x'}},
   {draft:{...good.draft,logic:{op:'and'}}},{flags:5},{folder:5},{description:{}},{date:5},{date:{}},{date:{days:'x'}},{date:{days:0}},{date:{days:1.5}},{date:{month:'x'}},
   {date:{fixed:5}},{date:{fixed:['BETWEEN']}},{date:{fixed:['BETWEEN',{a:1},{b:2}]}},{date:{fixed:[null,'2024-01-01']}},{date:{from:{a:1},to:'2024-01-01'}},
   {date:{from:'2024-01-01'}},{date:{from:'2024-13-01',to:'2024-13-02'}},{native:{tags:{value:{items:[{id:'1',label:{a:1}}]}}}},ranked('X')])
   assert.equal(validCollection({...good,...patch}),false,JSON.stringify(patch));
});
test('sync never overwrites when both sides changed',()=>{
 const {syncStep}=require('../BetterTag/better-tag.js');
 const step=(mode,dirty,newer,remote=true,paired=true)=>syncStep(mode,{paired,remote,dirty,newer});
 assert.equal(step('auto',false,false),'ok');
 assert.equal(step('auto',true,false),'send');
 assert.equal(step('auto',false,true),'receive');
 assert.equal(step('auto',true,true),'conflict');
 for(const dirty of [true,false])for(const newer of [true,false]){
   assert.equal(step('pull',dirty,newer),'receive');
   assert.equal(step('join',dirty,newer,true,false),'receive');
   assert.equal(step('push',dirty,newer),'send');
   assert.equal(step('create',dirty,newer,false,false),'send');
   for(const mode of ['auto','pull','push','join']){
     assert.equal(step(mode,dirty,newer,false,true),'gone');
     assert.equal(step(mode,dirty,newer,false,false),'code');
   }
 }
});
test('older storage criteria filter by studio, performer, none and possible gain',()=>{
 const rows=[sample,{...sample,id:'2',studio:null,performers:[]},{...sample,id:'3',studio:{id:'12'},performers:[{id:'6',name:'Q'}],files:[second]}].map(measurements);
 const pick=opts=>select(rows,config(opts),{}).ids;
 assert.deepEqual(pick({group:{type:'studio',id:'11'}}),[1]);
 assert.deepEqual(pick({group:{type:'studio',id:'none'}}),[2]);
 assert.deepEqual(pick({group:{type:'performer',id:'6'}}),[1,3]);
 assert.deepEqual(pick({group:{type:'performer',id:'none'}}),[2]);
 assert.deepEqual(pick({gains:true}),[1,2]);
 const {cards,stats}=select(rows,config({gains:true}),{});
 assert.equal(cards[1].saving,45000000);assert.equal(stats.saving,45000000);
});
test('an exclusive minimum leaves the exact size out and cannot equal the maximum',()=>{
 const range=(min,max)=>storageOptions({min,max,unit:1,exclusive:true});
 const rows=[2000000000n,2000000001n,3000000000n,3000000001n].map((bytes,i)=>({id:String(i+1),bytes}));
 assert.deepEqual(select(rows,range('2','3'),{}).ids,[2,3]);
 assert.throws(()=>range('2','2'),/range/);
});
test('penalties never go below zero',()=>{
 const slots=[{id:'a',mode:'prefer',weight:'10'},{id:'b',mode:'penalty',weight:'60'}];
 assert.equal(makeScorer(weights({...initialTags(),slots}),tags)(['a','b']),0);
 assert.equal(makeScorer(weights({...initialTags(),slots}),tags)(['a']),100);
});
test('month and fixed date rules, with fixed values kept as they are',()=>{
 const {dateInput}=require('../BetterTag/better-tag.js');
 assert.deepEqual(dateInput({month:true}),{modifier:'GREATER_THAN',value:monthStart()});
 assert.deepEqual(dateInput({fixed:['BETWEEN','2024-01-01','2024-02-01']}),{modifier:'BETWEEN',value:'2024-01-01',value2:'2024-02-01'});
 assert.deepEqual(dateInput({fixed:['LESS_THAN','2024-01-01','']}),{modifier:'LESS_THAN',value:'2024-01-01',value2:undefined});
});
test('collect rejects moving results and carries only the requested details',async()=>{
 const pages=(...list)=>collect(async page=>list[page-1],()=>{});
 const s=id=>({id,files:[]});
 await assert.rejects(pages({count:3,scenes:[s('1')]},{count:2,scenes:[s('2')]}),/changed/);
 await assert.rejects(pages({count:2,scenes:[s('1')]},{count:2,scenes:[s('1')]}),/changed/);
 await assert.rejects(pages({count:1,scenes:[s('1'),s('2')]}),/changed/);
 const file={id:'9',size:5,width:640,height:360},progress=[];
 const [row,bare]=await collect(async()=>({count:2,scenes:[{id:'1',files:[file],tags:[{id:'4'}],captions:[{language_code:'fr'}]},{id:'2',files:[{id:'8',size:1}]}]}),(...n)=>progress.push(n));
 assert.deepEqual(row,{id:'1',bytes:5n,captions:[{language_code:'fr'}],dimensions:[file],tagIds:['4']});
 assert.deepEqual(bare,{id:'2',bytes:1n});
 assert.deepEqual(progress,[[2,2]]);
});
test('page size defaults to 25, -1 returns all, and unknown sizes count only with a size bound',()=>{
 const rows=Array.from({length:30},(_,i)=>({id:String(i+1),bytes:i?1n:null,tagIds:['a']}));
 assert.equal(select(rows,{},{}).ids.length,25);
 assert.deepEqual(select(rows,{},{page:2}).ids,[26,27,28,29,30]);
 assert.equal(select(rows,{},{per_page:-1}).ids.length,30);
 assert.equal(select(rows,{tags:ranking()},{},tags).unknown,0);
 assert.equal(select(rows,{lo:0n},{}).unknown,1);
 const aged=[{id:'1',ages:[30]},{id:'2',ages:[]},{id:'3'},{id:'4',ages:[20]}];
 assert.deepEqual([{age:{lo:25}},{}].map(range=>{const r=select(aged,range,{});return [r.count,r.ageless];}),[[1,2],[4,0]]);
 assert.equal(select(rows,{hi:5n},{}).count,29);
});
test('collection rules ignore moving dates and the order of criteria, not real changes',()=>{
 const day=value=>({value:{value},modifier:'GREATER_THAN'});
 const item=(native,x={})=>({draft:{min:'',max:'',unit:1},native,query:'',flags:{uhd:false},date:{days:7,signature:'a'},...x});
 const saved=rulesOf(item({created_at:day('2026-01-01'),organized:'false'}));
 assert.equal(rulesOf(item({organized:'false',created_at:day('2026-01-02')},{date:{days:7,signature:'b'},flags:{}})),saved);
 assert.notEqual(rulesOf(item({organized:'true',created_at:day('2026-01-01')})),saved);
 assert.notEqual(rulesOf(item({organized:'false'},{date:{days:30}})),saved);
 assert.notEqual(rulesOf(item({organized:'false'},{flags:{uhd:true}})),saved);
 const at=(value,fixed)=>rulesOf(item({created_at:day(value)},{date:fixed?{fixed:['GREATER_THAN',value,'']}:null}));
 for(const fixed of [true,false]) assert.notEqual(at('2026-01-01',fixed),at('2026-01-02',fixed));
});
test('sizes that a number cannot hold exactly are unknown, except as text',()=>{
 assert.equal(size([{id:1,size:2**53}]),null);
 assert.equal(size([{id:1,size:'9007199254740993'}]),9007199254740993n);
});
test('filters of every kind combine with AND',()=>{
 const base={bytes:5n,tagIds:['a'],dimensions:[{width:3840,height:2160}],ages:[30]};
 const rows=[base,{...base,bytes:1n},{...base,tagIds:[]},{...base,dimensions:[{width:1920,height:1080}]},{...base,dimensions:[{width:2160,height:3840}]},{...base,ages:[20]}].map((r,i)=>({...r,id:String(i+1)}));
 const range=storageOptions({min:'0.000003',max:'',unit:0,smart:{uhd:true},age:{min:'25',max:''},
   ranking:{...initialTags(),slots:[{id:'a',mode:'and',weight:'10'}]},video:[{op:'and',field:'orientation',value:'wide'}]});
 assert.deepEqual(select(rows,range,{},tags).ids,[1]);
});
test('AND, OR and EXCEPT groups give the expected truth table',()=>{
 const rows=[[],['1'],['2'],['1','2']].map((tagIds,i)=>({id:String(i+1),bytes:null,tagIds}));
 const pick=(op,...ids)=>select(rows,tree(group('and',group(op,...ids.map(id=>rule('tag',id))))),{},[{id:'1'},{id:'2'}]).ids;
 assert.deepEqual(pick('and','1','2'),[4]);
 assert.deepEqual(pick('or','1','2'),[2,3,4]);
 assert.deepEqual(pick('except','1','2'),[1]);
});
