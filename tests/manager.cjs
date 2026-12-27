const {test}=require('node:test'),assert=require('node:assert/strict');
const manager=require('../BetterTag/tag-manager.js');
const named=(name,i,aliases=[])=>({id:String(i),name,aliases});
const pairs=(...names)=>manager.duplicatePairs(names.map((x,i)=>Array.isArray(x)?named(x[0],i,x[1]):named(x,i)));
const reasons=(...names)=>pairs(...names).map(p=>p.reason+' '+p.score);
const link=(id,...parents)=>({id,parents:parents.map(id=>({id}))});
const empty={parents:[],children:[],scene_count:0,scene_marker_count:0,image_count:0,gallery_count:0,studio_count:0,performer_count:0,group_count:0};
test('accents, case and punctuation are ignored but Japanese, Hindi and Thai marks are not',()=>{
 for(const [a,b] of [['Île-bleue','ile BLEUE'],['Forêt','foret'],['\u2764\ufe0f Lake','\u2764 lake']])assert.deepEqual(reasons(a,b),['spelling 98'],a);
 for(const [a,b] of [['ガール','カール'],['バス','パス'],['की','का'],['ดี','ดุ'],['\u2764\ufe0f','\u2b50\ufe0f']])assert.deepEqual(reasons(a,b),[],a);
 assert.deepEqual(reasons('ガール','ガール'.normalize('NFD')),['spelling 98']);
 assert(!manager.norm('ガール').includes(manager.norm('カ')));
});
test('each duplicate reason has its own score and the best one wins',()=>{
 assert.deepEqual(reasons('Outdoor','Outdoors'),['plural 84']);
 assert.deepEqual(reasons('Extérieur','Outdoor'),['variant 80']);
 assert.deepEqual(reasons(['Lake',['Pond']],'Pond'),['alias 94']);
 assert.deepEqual(reasons('Lakes',['Lake',['Lakes']]),['alias 94']);
 assert.deepEqual(reasons('Grass','Gras'),[]);
 assert.deepEqual(reasons('Bus','Bu'),[]);
 assert.deepEqual(reasons(['Lake',['lake','LAKE']]),[]);
 assert.deepEqual(reasons(['Lake',['LAKE']],['lake',['Lake']]),['spelling 98']);
 assert.deepEqual(reasons('Part 1','Part 2'),[]);
 assert.deepEqual(reasons('--','!!'),[]);
 assert.deepEqual(pairs('Outdoor','Outdoors','Lake','lake').map(p=>p.score),[98,84]);
 assert.equal(pairs('Lake','lake')[0].key,'0-1');
});
test('ancestors follow every parent, survive cycles and unknown parents',()=>{
 const map=new Map([link('a'),link('b','a'),link('c','b','x'),link('d','e'),link('e','d')].map(t=>[t.id,t]));
 assert.deepEqual([...manager.ancestors(map,'c')].sort(),['a','b','x']);
 assert.deepEqual([...manager.ancestors(map,'a')],[]);
 assert.deepEqual([...manager.ancestors(map,'d')].sort(),['d','e']);
});
test('a parent is redundant only when another parent already leads to it',()=>{
 const tags=[link('a'),link('b','a'),link('c','a','b'),link('d'),link('e','a','d'),link('f','f')],graph=manager.treeFlags(tags);
 assert.deepEqual(tags.filter(graph.redundant).map(t=>t.id),['c']);
 assert.deepEqual(tags.filter(graph.cycle).map(t=>t.id),['f']);
});
test('scene tags are added, removed and replaced without touching the others',()=>{
 const before=['1','3'];
 assert.deepEqual(manager.sceneTags(before,'add','',['3','2']),['1','2','3']);
 assert.deepEqual(manager.sceneTags(before,'remove','1',''),['3']);
 assert.deepEqual(manager.sceneTags(before,'replace','3','1'),['1']);
 assert.deepEqual(manager.sceneTags(before,'replace','9','2'),before);
 assert.throws(()=>manager.sceneTags(before,'other','1','2'),/invalid/);
 assert.deepEqual(before,['1','3']);
});
test('statistics count each file once, flag unknown sizes and use the short side for resolution',()=>{
 const file=(id,width,height,size=10)=>({id,width,height,size,duration:5});
 const scene=(files,month,more)=>({created_at:month+'-02',tags:[{id:'t',name:'Self'}],performers:[],files,...more});
 const shared=file('1',1080,1920),phone=file('6',720,1280);
 const r=manager.aggregate([scene([shared,file('2',3840,2160)],'2025-01',{play_count:3}),scene([shared],'2025-01',{play_count:0}),
  scene([file('3',1280,720,null),file('4',640,480),file('5',0,0),phone],'2025-02')],'t');
 assert.equal(r.count,3);assert.equal(r.bytes,50);assert.equal(r.missing,1);assert.equal(r.seconds,30);assert.equal(r.played,1);
 assert.deepEqual(r.quality,{'1080p':1,'4K+':1,'720p':2,SD:1,'?':1});
 assert.deepEqual(r.months,{'2025-01':2,'2025-02':1});assert.deepEqual(r.related,[]);
});
test('a tag is free to delete only without content, parent or child',()=>{
 assert(manager.bare(empty));
 assert(!manager.bare({...empty,parents:[{id:'2'}]}));assert(!manager.bare({...empty,children:[{id:'2'}]}));
 for(const k of Object.keys(empty).filter(k=>k.endsWith('_count')))assert(!manager.bare({...empty,[k]:1}),k);
 assert(!manager.bare({...empty,scene_count:undefined}));
});
test('a tag is found in ranking, nested groups and native criteria, not in labels or depth',()=>{
 const native=(items,depth=0)=>({object_filter:{tags:{modifier:'INCLUDES',value:{items,excluded:[{id:'8',label:'Out'}],depth}}}});
 const items=[{name:'rank',draft:{ranking:{slots:[{id:''},{id:'5'}]}}},
  {name:'group',draft:{logic:{op:'and',children:[{op:'or',children:[{field:'tag',value:'6'},{field:'width',value:'9'}]}]}}},
  {name:'native',native:native([{id:'7',label:'42'}],2)},{name:'plain'}];
 const used=id=>manager.tagRefs(items,id);
 assert.deepEqual(['5','6','7','8'].map(used),[['rank'],['group'],['native'],['native']]);
 assert.deepEqual(['42','2','9','1'].map(used),[[],[],[],[]]);
});
test('names and aliases are taken unless they belong only to the tag itself',()=>{
 const taken=manager.nameIndex([named('Forest',1,['Sylvan']),named('Lake',2,['Pond']),named('POND',3)]);
 assert(!taken('forêst','1'));assert(!taken('sylvan','1'));assert(taken('Forest','2'));assert(taken('Sylvan','2'));
 assert(taken('pond','2'));assert(taken('Forest'));assert(!taken('Meadow','1'));assert(!taken('Meadow'));
 assert.equal(taken('sylvan','2'),'1');assert.equal(taken('pond','2'),'3');
});
test('CSV cells never start a formula, also when a spreadsheet splits on semicolons',()=>{
 const cell=manager.csvCell;
 assert.equal(cell('=1+1'),'"\'=1+1"');assert.equal(cell('  @x'),'"  \'@x"');
 assert.equal(cell('a\n=50+5;tail'),'"a\n\'=50+5;tail"');
 assert.equal(cell('a;+1;-2'),'"a;\'+1;\'-2"');
 assert.equal(cell('a;"=1"'),'"a;""\'=1"""');
 for(const text of ['a=b','well-known','x - y','a; b',''])assert.equal(cell(text),'"'+text+'"');
 assert.equal(cell(null),'""');assert.equal(cell(0),'"0"');assert.equal(cell('say "hi"'),'"say ""hi"""');
});
test('edited values read as text, not as stored data',()=>{
 const {readable}=manager;
 assert.equal(readable({favorite:false})+' → '+readable({favorite:true}),'☆ → ★');
 assert.equal(readable({name:'Drone'}),'Drone');
 assert.equal(readable({aliases:['Lake','Pond']}),'Lake, Pond');
 assert.equal(readable({tag_ids:['12','7']}),'#12, #7');
 for(const none of [{aliases:[]},{description:''},{parent_ids:[]}])assert.equal(readable(none),'—');
});
test('a restore counts per change and only while it is not itself restored',()=>{
 const op=(key,of,...ids)=>({key,of,changes:ids.map(id=>({id,applied:true}))});
 const undone=(list,key)=>[...manager.undone(list,list.find(x=>x.key===key))].sort();
 const first=op('a',undefined,'1','2','3'),half=op('b','a','1','2'),rest=op('c','a','3');
 half.changes[1].applied=false;
 assert.deepEqual(undone([first],'a'),[]);
 assert.deepEqual(undone([half,first],'a'),['1']);
 assert.deepEqual(undone([op('d','a','2'),rest,half,first],'a'),['1','2','3']);
 assert.deepEqual(undone([op('e','b','1'),half,first],'a'),[]);
 assert.deepEqual(undone([op('e','b','1'),half,first],'b'),['1']);
 assert.deepEqual(undone([op('f','e','1'),op('e','b','1'),half,first],'a'),['1']);
 assert.deepEqual(undone([op('x','x','1'),first],'x'),[]);
 assert.deepEqual(undone([{changes:[]},first,{changes:[{id:'1',applied:true}]}],'a'),[]);
});
