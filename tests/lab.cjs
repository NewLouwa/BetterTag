const fs=require('fs'),p=require('path'),cp=require('child_process'),assert=require('node:assert/strict');
const {chromium}=(()=>{try{return require('playwright-core');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;return require('playwright');}})();
// Windows uses the npm packages and Edge. Elsewhere ffmpeg and ffprobe come from PATH, with Playwright's Chromium.
const win=process.platform==='win32';
function tool(name){
 const found=process.env[name.toUpperCase()+'_EXE']||(win?require.resolve('@'+name+'-installer/win32-x64/'+name+'.exe'):
  process.env.PATH.split(p.delimiter).map(d=>p.join(d,name)).find(f=>fs.existsSync(f)));
 if(!found)throw Error('Install '+name+' or set '+name.toUpperCase()+'_EXE');
 // Tests change directory, and Stash runs in another one.
 return p.resolve(found);
}
const ffmpeg_path=tool('ffmpeg'),ffprobe_path=tool('ffprobe'),launch={channel:process.env.BT_CHANNEL||(win?'msedge':undefined),headless:true};
const stash=p.resolve(process.env.STASH_EXE||'');
if(!process.env.STASH_EXE||!fs.existsSync(stash))throw Error('Set STASH_EXE to a Stash executable');
const coexist=process.env.BT_TEST_UI&&p.resolve(process.env.BT_TEST_UI);
const managerOnly=process.env.BT_MANAGER_ONLY==='1'||process.argv.includes('--manager');
// npm starts scripts in the repository, which stays free of test files.
if(process.cwd()===p.resolve(__dirname,'..'))process.chdir(fs.mkdtempSync(p.join(require('os').tmpdir(),'bettertag-')));
const root=fs.mkdtempSync(p.resolve('lab-')), dir=n=>p.join(root,n);
console.log(root);
const config={ffmpeg_path,ffprobe_path,stash:[{path:dir('media')}],database:dir('test.sqlite'),plugins_path:dir('plugins'),plugins:{},host:'127.0.0.1'};
for(const k of ['generated','cache','metadata','blobs_path','downloads','backup_directory_path'])fs.mkdirSync(config[k]=dir(k));
fs.mkdirSync(dir('media'));
fs.cpSync(p.resolve(__dirname,'../BetterTag'),dir('plugins/BetterTag'),{recursive:true});
if(coexist) fs.cpSync(coexist,dir('plugins'),{recursive:true});
fs.writeFileSync(dir('config.yml'),JSON.stringify(config));
cp.execFileSync(ffmpeg_path,'-loglevel error -f lavfi -i color=blue:s=320x240:d=2 -c:v libx264'.split(' ').concat(dir('seed.mp4')));
for(let i=1;i<=66;i++){
 const path=dir('media/'+(i%3?'Blue':'Red')+i+'.mp4');
 fs.copyFileSync(dir('seed.mp4'),path);
 fs.appendFileSync(path,Buffer.alloc(i*4000,i));
}
if(coexist) {
 cp.execFileSync(ffmpeg_path,'-loglevel error -f lavfi -i color=green:s=320x240:d=2 -c:v libvpx'.split(' ').concat(dir('media/Silent.webm')));
 fs.appendFileSync(dir('media/Silent.webm'),Buffer.alloc(80000));
 cp.execFileSync(ffmpeg_path,'-loglevel error -f lavfi -i sine=frequency=330:duration=6 -c:a aac'.split(' ').concat(dir('media/Tone.mp4')));
}
const wait=t=>new Promise(r=>setTimeout(r,t));
const log=fs.openSync(dir('stash.log'),'w');
let server,broken,url;
async function start(){
 const net=require('node:net').createServer();
 const port=await new Promise((r,x)=>net.on('error',x).listen(0,'127.0.0.1',()=>r(net.address().port)));
 await new Promise(r=>net.close(r));
 url='http://127.0.0.1:'+port;
 server=cp.spawn(stash,['--config',dir('config.yml'),'--host','127.0.0.1','--port',String(port),'--nobrowser'],{cwd:root,windowsHide:true,stdio:['ignore',log,log]});
 server.on('error',e=>{broken=e;});
}
async function gql(query,variables={}){
 const r=await fetch(url+'/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
 const a=await r.json();if(a.errors)throw Error(JSON.stringify(a.errors));return a.data;
}
let browser,page;
(async()=>{
 await start();
 for(let i=0;;i++){if(broken)throw broken;if(server.exitCode!==null)throw Error('exit '+server.exitCode);if(i===80)throw Error('Stash did not start');try{await fetch(url);break}catch{await wait(200)}}
 const {configuration:{general:g},plugins,version}=await gql('{configuration{general{stashes{path}}}plugins{id enabled version} version{version}}');
 console.log(g,plugins,version);assert.deepEqual(g.stashes.map(s=>s.path),[dir('media')]);
 const errors=[];
 const watch=target=>{
 target.on('pageerror',e=>{
   // Reproduced on the same 0.32.1 lab with Better Tag entirely absent.
   // Keep the diagnostic visible and fail on any other exception.
   if(e.message==="Cannot read properties of null (reading 'querySelector')" &&
      /\/assets\/ScenePlayer-[\w-]+\.js/.test(e.stack)){
     console.warn('Native ScenePlayer navigation warning',e.message);
     return;
   }
   errors.push(e.message);console.log('JS',e.stack.slice(0,700));
 });
 target.on('response',async r=>{
   const path=new URL(r.url()).pathname;
   if(r.status()>=400){
     console.log('HTTP',r.status(),path);
     // Stash asks for previews and thumbnails that were never generated. Plugins from BT_TEST_UI may lack their backend.
     if(!coexist&&!(r.status()===404&&path.startsWith('/scene/')))errors.push('HTTP '+r.status()+' '+path);
   }else if(!coexist&&path==='/graphql'){
     const found=(await r.json().catch(()=>null))?.errors?.filter(e=>e.message!=='simulated');
     if(found?.length){errors.push('GraphQL '+JSON.stringify(found).slice(0,350));console.log(errors.at(-1));}
   }
 });
 };
 if(managerOnly){
   browser=await chromium.launch(launch);
   page=await browser.newPage({viewport:{width:1450,height:900}});
   watch(page);
   await require('./manage.cjs')({page,gql,url,wait});
   return assert.deepEqual(errors,[]);
 }
 const job=(await gql('mutation($i:ScanMetadataInput!){metadataScan(input:$i)}',{i:{paths:[dir('media')],scanGenerateCovers:false,scanGeneratePreviews:false,scanGeneratePhashes:false,scanGenerateSprites:false}})).metadataScan;
 for(let i=0;;i++){if(i===600)throw Error('Scan timed out');await wait(200);const j=(await gql('{findJob(input:{id:"'+job+'"}){status}}')).findJob;if(!j||j.status==='FINISHED')break;}
 const read=async()=> (await gql('{findScenes(filter:{per_page:-1}){scenes{id files{id basename size}}}}')).findScenes.scenes;
 let rows=await read(); console.log('scan',rows.length);assert.equal(rows.length,coexist?68:66);
 const find=n=>rows.find(s=>s.files[0].basename===n).id;
 await gql('mutation($i:SceneMergeInput!){sceneMerge(input:$i){id}}',{i:{source:[find('Blue5.mp4')],destination:find('Blue4.mp4')}});
 await gql('mutation{sceneCreate(input:{title:"No file"}){id}}');
 rows=await read();
 const hidden=rows.filter(s=>s.files.some(f=>['Silent.webm','Tone.mp4'].includes(f.basename)));
 if(coexist) {
   assert.equal(hidden.length,2);
   for (const s of hidden) assert(s.files[0].size>=35000 && s.files[0].size<=240000);
   rows=rows.filter(s=>!hidden.includes(s));
 }
 assert(rows.some(s=>s.files.length===2));assert(rows.some(s=>!s.files.length));
 const {studioCreate:studio,performerCreate:person}=await gql('mutation{studioCreate(input:{name:"North"}){id} performerCreate(input:{name:"Mint"}){id}}');
 for(const n of [3,6]) await gql('mutation($i:SceneUpdateInput!){sceneUpdate(input:$i){id}}',
   {i:{id:find('Red'+n+'.mp4'),studio_id:studio.id,performer_ids:[person.id]}});
 await gql('mutation($id:ID!){sceneAddPlay(id:$id){count}}',{id:find('Red3.mp4')});
 const tag=async(name,aliases=[],parent_ids=[])=>(await gql('mutation($i:TagCreateInput!){tagCreate(input:$i){id}}',{i:{name,aliases,parent_ids}})).tagCreate.id;
 const a=await tag('Forest',['Sylvan']),b=await tag('Lake'),c=await tag('Sunset'),child=await tag('Pine',[],[a]);
 await tag('A Sylvan grove');
 const assigned=rows.map((r,i)=>({id:r.id,tag_ids:[i%2===0?a:i%3===0?child:null,i%4===0?b:null,i%5===0?c:null].filter(Boolean)}));
 await gql('mutation($i:[SceneUpdateInput!]!){scenesUpdate(input:$i){id}}',{i:assigned});
 // Only the freshly created fixture database is edited. Simulate older additions
 // with newer modification dates to detect accidental sorting by updated_at.
 const db=new (require('node:sqlite').DatabaseSync)(dir('test.sqlite'));
 db.exec("UPDATE scenes SET created_at=CASE WHEN id%2=0 THEN '2020-01-01T00:00:00Z' ELSE created_at END, updated_at=CASE WHEN id%2=0 THEN '2030-01-01T00:00:00Z' ELSE updated_at END");
 db.close();
 browser=await chromium.launch(launch);
 page=await browser.newPage({viewport:{width:1450,height:900}});
 // Exercise BetterPlayer's real UI hook with a synthetic MKV index.
 if(coexist) await page.route('**/graphql',async route=>{
   const r=route.request();
   if(r.method()!=='POST'||!r.postData()?.includes('mutation BetterPlayer('))return route.continue();
   const op=r.postDataJSON().variables.args.op;
   const data={profile:{legacy:false},settings:{defaults:{}},library:{items:{
     [find('Red3.mp4')]:{audio:[{language:'en'},{language:'fr'}],subs:[]},
     [find('Red6.mp4')]:{audio:[{language:'en'}],subs:['fr']}
   },pending:0,errors:0,cursor:2,total:2}};
   if(!data[op])return route.continue();
   await route.fulfill({json:{data:{runPluginOperation:data[op]}}});
 });
 page.setDefaultTimeout(4500);
 watch(page);
 page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,160))});
 page.on('request',r=>{const b=r.postDataJSON?.bind(r);if(r.url().endsWith('graphql')&&r.method()==='POST'&&/FindScenes|BetterTagSizes/.test(r.postData()))console.log(b().operationName,JSON.stringify(b().variables).slice(0,150))});
 await page.goto(url+'/scenes?perPage=24');await wait(1200);
 await page.keyboard.press('Escape');await wait(300);if(await page.locator('.modal.show').count())await page.locator('.modal.show button').last().click();
 console.log(await page.evaluate(()=>[Object.keys(PluginApi.libraries.Apollo).filter(k=>['ApolloClient','Observable','gql','ApolloLink'].includes(k)),document.body.innerText.slice(0,230)]));
 const panel=page.locator('.bt-size');
 const cards=n=>page.waitForFunction(n=>document.querySelectorAll('.scene-card').length===n,n);
 await panel.waitFor();
 // Stash's saved filters and filter dialog live in the panel. The search field stays in the toolbar.
 assert.equal(await page.locator('.filtered-list-toolbar :is(.saved-filter-dropdown,.filter-button)').count(),0);
 assert.equal(await page.locator('.filtered-list-toolbar input').first().isVisible(),true);
 await panel.locator('.bt-stash-filter svg[data-icon=filter]').waitFor();
 await panel.locator('.bt-stash-filter').click();
 await page.locator('.modal.show .edit-filter-dialog, .modal.show').first().waitFor();
 await page.keyboard.press('Escape');await page.locator('.modal.show').waitFor({state:'detached'});
 const menu0=page.locator('.saved-filter-list-menu');
 await page.goto(url+'/scenes?perPage=24&q=Red');await panel.waitFor();
 await panel.locator('.bt-stash-saved button').click();
 await menu0.locator('input').fill('Native red');await menu0.locator('.input-group-append button').click();
 await menu0.getByText('Native red',{exact:true}).waitFor();
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();
 await panel.locator('.bt-stash-saved button').click();
 await menu0.getByText('Native red',{exact:true}).click();
 await page.waitForURL(/q=Red/);
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();
 await page.locator('.scene-card').first().hover();
 await page.locator('.scene-card input[type=checkbox]').first().evaluate(el=>el.click());
 await page.locator('.selected-items-info').waitFor();
 await panel.locator('.bt-stash-filter').waitFor();
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();await cards(24);
 // Saved filters are listed as buttons, native criteria show as chips, and the quick filter toggles.
 const chip=panel.locator('.bt-native-chip'),sortKey=()=>new URL(page.url()).searchParams.get('sortby');
 await panel.locator('.bt-saved-list').getByText('Native red',{exact:true}).click();
 await page.waitForURL(/q=Red/);
 assert.equal(await panel.locator('.bt-saved-list [aria-pressed=true]').count(),1);
 const done=(await gql('{findScenes(filter:{per_page:3,sort:"created_at",direction:DESC}){scenes{id}}}')).findScenes.scenes.map(x=>x.id);
 const mark=value=>gql('mutation($i:[SceneUpdateInput!]!){scenesUpdate(input:$i){id}}',{i:done.map(id=>({id,organized:value}))});
 await mark(true);
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();
 await panel.locator('.bt-inbox').click();await page.waitForURL(/organized/);await chip.waitFor();
 await page.waitForFunction(ids=>document.querySelectorAll('.scene-card').length===24&&!ids.some(id=>document.querySelector('.scene-card a[href^="/scenes/'+id+'?"]')),done);
 assert.equal(sortKey(),'created_at');
 assert.equal(await page.locator('.filter-tags:visible').count(),0);
 await chip.locator('button').first().click();await page.locator('.modal.show').waitFor();
 await page.keyboard.press('Escape');await page.locator('.modal.show').waitFor({state:'detached'});
 await chip.locator('button').last().click();await chip.waitFor({state:'detached'});
 await panel.locator('.bt-inbox').click();await chip.waitFor();
 await panel.locator('.bt-reset').click();await chip.waitFor({state:'detached'});
 await mark(false);
 for(const type of ['tags','performers','studios','rating100','duration','resolution','path']){
   await panel.locator('.bt-criterion-'+type).click();
   await page.locator('.modal.show [data-type='+type+'] .collapse.show').waitFor();
   await page.keyboard.press('Escape');await page.locator('.modal.show').waitFor({state:'detached'});
 }
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();await cards(24);
 console.log('PASS native filters in the panel');
 const filters=()=>panel.locator('.bt-open-filters').click();
 // Shortcuts saved by older versions can hold storage, video and group criteria that have no editor any more.
 const legacy=async(name,draft)=>{
   await page.evaluate(([name,draft])=>{
     const key='betterTag.presets',list=JSON.parse(localStorage.getItem(key)||'[]');
     localStorage.setItem(key,JSON.stringify([...list,{name,draft,date:null,sort:'filesize',direction:'DESC'}]));
     localStorage.setItem('betterTag.tab','"storage"');
   },[name,draft]);
   await page.reload();await panel.getByText(name,{exact:true}).click();
 };
 assert.equal(await panel.locator('.bt-tabs button').count(),3);
 for(const id of ['tags','collections']){
   await panel.locator('.bt-open-'+id).click();
   assert.equal(await panel.getByPlaceholder('Minimum').count(),0);
 }
 await filters();
 await panel.locator('select').first().selectOption('0');
 await panel.locator('input').first().fill('0.035');
 await panel.getByPlaceholder('Maximum').fill('0.24');
 await panel.locator('[type=submit]').click();
 await panel.locator('.bt-status').filter({hasText:/\d+ scenes/}).waitFor();
 await panel.getByText('↓ Size').click();
 const sum=s=>s.files.reduce((v,f)=>v+Number(f.size),0);
 const expected=rows.filter(s=>sum(s)>=35000&&sum(s)<=240000).sort((x,y)=>sum(y)-sum(x)||x.id-y.id);
 const ids=async()=>page.locator('.scene-card').evaluateAll(cards=>cards.map(c=>c.querySelector('a[href*="/scenes/"]').pathname.split('/').pop()));
 const check=async list=>{
   const target=list.map(s=>s.id);
   for(let i=0;i<30;i++){if(JSON.stringify(await ids())===JSON.stringify(target))return;await wait(150);}
   assert.deepEqual(await ids(),target);
 };
 await check(expected.slice(0,24));
 assert.match(await panel.innerText(),/1 unknown excluded/);
 for(const n of [2,3]){
   await page.locator('.pagination').first().getByText(String(n),{exact:true}).click();
   await check(expected.slice((n-1)*24,n*24));
 }
 console.log('DESC all pages OK',expected.length);
 await panel.getByText('↑ Size').click();
 const asc=expected.slice().sort((x,y)=>sum(x)-sum(y)||x.id-y.id);
 await check(asc.slice(0,24));
 assert(asc.slice(0,24).some(s=>s.files.length===2));
 await panel.locator('select').last().selectOption('7');
 const recent=asc.filter(s=>Number(s.id)%2);
 await check(recent.slice(0,24));
 await panel.getByText('Newest added first').click();
 const order=await gql('{findScenes(filter:{sort:"created_at",direction:DESC,per_page:-1}){scenes{id}}}');
 order.findScenes.scenes=order.findScenes.scenes.filter(s=>!hidden.some(x=>x.id===s.id));
 const ordered=order.findScenes.scenes.filter(s=>recent.some(r=>r.id===s.id));
 await check(ordered.slice(0,24));
 await panel.locator('select').last().selectOption('');
 await check(order.findScenes.scenes.filter(s=>expected.some(r=>r.id===s.id)).slice(0,24));
 assert((await ids()).every(id=>Number(id)%2));
 await panel.getByText('FR',{exact:true}).click();
 await panel.getByText('↓ Taille').click();
 await check(expected.slice(0,24));
 await panel.locator('input').first().fill('0,3');
 await panel.locator('[type=submit]').click();
 await panel.locator('[role=alert]').waitFor();
 await check(expected.slice(0,24));
 await panel.getByText('Effacer').click();
 await panel.locator('[role=status]').waitFor({state:'detached'});
 await panel.getByText('Ajoutées récemment').click();
 await check(order.findScenes.scenes.slice(0,24));
 await page.goto(url+'/scenes?perPage=24&q=Red');
 await cards(22);
 await panel.locator('select').first().selectOption('0');
 await panel.locator('input').first().fill('0,035');
 await panel.getByPlaceholder('Maximum').fill('0,24');
 await panel.locator('[type=submit]').click();
 await panel.getByText('↓ Taille').click();
 const red=expected.filter(s=>s.files[0].basename.startsWith('Red'));
 await check(red);
 await page.locator('.bt-added').first().waitFor();
 assert.match(await page.locator('.bt-added').first().innerText(),/Ajout/);
 await panel.getByText('Actualiser').click();
 await wait(500);
 await check(red);
 await panel.locator('select').last().selectOption('calendar');
 const dates=panel.locator('input[type=date]');
 await dates.first().fill('2020-01-02');await dates.last().fill('2020-01-01');
 await panel.getByText('Valider les dates').click();
 await panel.locator('[role=alert]').waitFor();
 await dates.first().fill('2020-01-01');
 await panel.getByText('Valider les dates').click();
 await check(red.filter(s=>Number(s.id)%2===0));
 await panel.getByText('30 jours',{exact:true}).click();
 await check(red.filter(s=>Number(s.id)%2));
 await panel.getByPlaceholder('Nom du raccourci').fill('Focus');
 await panel.getByText('☆ Enregistrer').click();
 await panel.getByText('≥ 20 Go').click();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await panel.getByText('Focus',{exact:true}).click();
 await check(red.filter(s=>Number(s.id)%2));
 await panel.getByText('▾ Better Filter').click();
 assert.equal(await panel.getByText('Appliquer',{exact:true}).isVisible(),false);
 const preview=(await gql('mutation($i:GenerateMetadataInput!){metadataGenerate(input:$i)}',
   {i:{sprites:true,sceneIDs:[(await ids())[0]]}})).metadataGenerate;
 for(let i=0;i<120;i++){
   await wait(250);
   const job=(await gql('{findJob(input:{id:"'+preview+'"}){status}}')).findJob;
   if(!job||job.status==='FINISHED')break;
   assert.notEqual(job.status,'FAILED');
 }
 await page.locator('.scene-card a[href*="/scenes/"]').first().click();
 await page.waitForURL(/scenes\/\d+/);
 // Navigation test only. Stash may defer media loading until Play.
 await page.locator('.vjs-play-control').first().waitFor({state:'attached',timeout:15000});
 await wait(2000);
 await page.goBack();await panel.waitFor();
 await panel.getByText('▸ Better Filter').click();
 await check(red.filter(s=>Number(s.id)%2));
 assert.equal(await panel.locator('select').last().inputValue(),'30');
 assert.equal(await panel.getByPlaceholder('Minimum').inputValue(),'0,035');
 page.once('dialog',d=>d.accept());await panel.getByLabel('Supprimer Focus').click();
 assert.equal(await panel.getByText('Focus',{exact:true}).count(),0);
 console.log('PASS calendar, shortcuts, dates, collapse, navigation');
 await panel.locator('select').last().selectOption('30');
 await check(red.filter(s=>Number(s.id)%2));
 await panel.locator('input').first().fill('900');
 await panel.getByPlaceholder('Maximum').fill('');
 await panel.locator('[type=submit]').click();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await check([]);
 await panel.getByText('Effacer').click();
 await check(rows.filter(s=>s.files[0]?.basename.startsWith('Red') && Number(s.id)%2).sort((x,y)=>sum(y)-sum(x)));
 console.log('PASS native search + date + size, refresh, empty results');
 await panel.getByText('Aujourd’hui',{exact:true}).click();
 await wait(450);
 await page.evaluate(()=>{
   const RealDate=Date;
   window.Date=class extends RealDate {
     constructor(...args){super(...(args.length?args:[RealDate.now()+86400000]));}
   };
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await check([]);
 await panel.getByText('Réinitialiser').click();
 await cards(22);
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 console.log('PASS day rollover, reset with native query and narrow toolbar');
 const analysis={minuteMin:'',minuteMax:'',rateMin:'',rateMax:'',target:'5',unseen:true,gains:false,group:null};
 await legacy('Unplayed North',{min:'',max:'',unit:1,storage:{...analysis,group:{type:'studio',id:studio.id,name:'North'}}});
 await check([{id:find('Red6.mp4')}]);
 await panel.locator('.bt-chips').getByText('Stockage ×').click();
 await check(rows.filter(r=>r.files[0]?.basename.startsWith('Red')).sort((x,y)=>sum(y)-sum(x)));
 await legacy('Light files',{min:'',max:'',unit:1,storage:{...analysis,minuteMin:'2',rateMax:'0,8',target:'0,001'}});
 const sample=(await gql('{findScenes(filter:{q:"Red",per_page:-1}){scenes{id files{bit_rate duration size}}}}')).findScenes.scenes;
 const subset=sample.filter(s=>s.id!==find('Red3.mp4')&&sum(s)*60/s.files[0].duration>=2e6&&s.files[0].bit_rate<=8e5).sort((a,b)=>sum(b)-sum(a));
 assert(subset.length>0&&subset.length<21);
 await check(subset);
 await page.locator('.bt-card-metrics').first().waitFor();
 assert.match(await page.locator('.bt-card-metrics').first().innerText(),/Gain/);
 await panel.getByText('Réinitialiser').click();
 await gql('mutation($i:PerformerUpdateInput!){performerUpdate(input:$i){id}}',{i:{id:person.id,birthdate:'1990-06-15'}});
 await gql('mutation($i:SceneUpdateInput!){sceneUpdate(input:$i){id}}',{i:{id:find('Red3.mp4'),date:'2020-06-14'}});
 await gql('mutation($i:SceneUpdateInput!){sceneUpdate(input:$i){id}}',{i:{id:find('Red6.mp4'),date:'2020-06-15'}});
 await panel.locator('[data-age=min]').fill('30');await panel.locator('.bt-apply-age').click();
 await check([{id:find('Red6.mp4')}]);
 assert.match(await panel.locator('.bt-open-filters').innerText(),/•/);
 console.log('PASS performer age row');
 console.log('PASS older shortcuts with storage criteria');
 await panel.getByText('Réinitialiser').click();await wait(300);
 await page.goto(url+'/scenes?perPage=24');await cards(24);
 await panel.locator('.bt-open-tags').click();
 const tags=panel.locator('.bt-tags');
 const pick=async(i,text)=>{
   const slot=tags.locator('.bt-slot').nth(i);
   await slot.locator('input[type=search]').fill(text);
   await slot.getByRole('option').first().click();
 };
 await pick(0,'Sylvan');await pick(1,'Lake');await pick(2,'Sunset');
 assert.match(await tags.innerText(),/Forest/);
 const rank=()=>tags.locator('.bt-rank').click();
 const score=(s,kids=false)=>{
   const t=assigned.find(x=>x.id===s.id).tag_ids;
   return (t.includes(a)||kids&&t.includes(child)?60:0)+(t.includes(b)?30:0)+(t.includes(c)?10:0);
 };
 const ranked=(kids=false,dir=-1)=>rows.slice().sort((x,y)=>score(y,kids)-score(x,kids)||
   (!x.files.length?1:!y.files.length?-1:dir*(sum(x)-sum(y)))||x.id-y.id);
 const role=(i,v)=>tags.locator('.bt-mode').nth(i).selectOption(v);
 await role(0,'and');await role(1,'or');await role(2,'except');
 await rank();
 const matches=assigned.filter(x=>x.tag_ids.includes(a)&&x.tag_ids.includes(b)&&!x.tag_ids.includes(c)&&rows.find(s=>s.id===x.id).files.length);
 const ranking=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('betterTag.size')).ranking);
 await legacy('Logic07',{min:'',max:'',unit:1,ranking,
   video:[{op:'and',field:'orientation',cmp:'min',value:'wide'},{op:'or',field:'video_codec',cmp:'min',value:'h264'},{op:'except',field:'orientation',cmp:'min',value:'tall'}],
   logic:{op:'and',children:[{op:'or',children:[{field:'tag',cmp:'min',value:a},{field:'size',cmp:'min',value:'5'}]}]}});
 await panel.locator('.bt-status').filter({hasText:new RegExp('(^|\\D)'+matches.length+' scènes')}).waitFor();
 await page.waitForFunction(n=>document.querySelectorAll('.scene-card').length===n,matches.length);
 assert.deepEqual((await ids()).sort(),matches.map(x=>x.id).sort());
 assert.match(await panel.locator('.bt-chips').innerText(),/Groupes ×[\s\S]*Vidéo \(3\) ×/);
 assert.equal(await panel.locator('.bt-open-filters[aria-pressed=true]').count(),1);
 console.log('PASS older shortcuts with video rules and nested groups');
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 await page.screenshot({path:p.resolve('advanced070.png')});
 await panel.getByText('Réinitialiser').click();
 await panel.getByText('Logic07',{exact:true}).click();
 await panel.locator('.bt-status').filter({hasText:new RegExp('(^|\\D)'+matches.length+' scènes')}).waitFor();
 await page.waitForFunction(n=>document.querySelectorAll('.scene-card').length===n,matches.length);
 assert.deepEqual((await ids()).sort(),matches.map(x=>x.id).sort());
 await panel.getByText('Réinitialiser').click();
 await panel.locator('.bt-open-tags').click();
 for(let i=3;i<10;i++)await tags.locator('.bt-add-tag').click();
 assert.equal(await tags.locator('.bt-mode').count(),10);
 for(let i=10;i>3;i--)await tags.getByLabel('Retirer la ligne '+i,{exact:true}).click();
 await pick(0,'Sylvan');await pick(1,'Lake');await pick(2,'Sunset');
 await tags.locator('.bt-mode').last().selectOption('penalty');
 await rank();await page.locator('.bt-score').first().waitFor();
 await role(2,'prefer');
 console.log('PASS tag logic, 10 slots, mobile, preset and penalty');
 await rank();
 await check(ranked().slice(0,24));
 assert.deepEqual(await page.locator('.bt-score').allTextContents(),ranked().slice(0,24).map(s=>score(s)+' %'));
 await page.locator('.pagination').first().getByText('2',{exact:true}).click();
 await check(ranked().slice(24,48));
 await tags.getByLabel('Classement',{exact:true}).selectOption('ASC');
 await tags.getByText('Inclure les sous-tags').click();
 await tags.locator('.bt-threshold').fill('60');await rank();
 const sub=ranked(true,1).filter(s=>score(s,true)>=60);
 await check(sub.slice(0,24));
 await check(sub.slice(0,24));
 await panel.locator('.bt-open-tags').click();
 await tags.getByText('Exiger tous les tags').click();await rank();
 await check(sub.filter(s=>score(s,true)===100));
 await tags.getByText('Exiger tous les tags').click();
 await tags.locator('.bt-weight').first().fill('10');
 await tags.locator('.bt-weight').last().fill('60');
 await tags.locator('.bt-threshold').fill('100');await rank();
 await check(sub.filter(s=>score(s,true)===100));
 await tags.locator('.bt-threshold').fill('60');await rank();
 const swapped=rows.filter(r=>assigned.find(x=>x.id===r.id).tag_ids.includes(c));
 await page.waitForFunction(n=>document.querySelectorAll('.scene-card').length===n,swapped.length);
 assert.deepEqual((await ids()).sort(),swapped.map(r=>r.id).sort());
 await filters();
 await panel.getByPlaceholder('Nom du raccourci').fill('ForestMix');
 await panel.getByText('☆ Enregistrer').click();
 await panel.getByText('Réinitialiser').click();await wait(500);
 await panel.getByText('ForestMix',{exact:true}).click();
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,swapped.length);
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 console.log('PASS weighted tags, alias, child, all, cutoff, two pages, size tie, combined storage, saved weights and mobile');
 await page.screenshot({path:p.resolve('tags040.png')});
 await filters();
 await panel.getByText('↓ Taille',{exact:true}).click();
 await check(swapped.slice().sort((x,y)=>(!x.files.length?1:!y.files.length?-1:sum(y)-sum(x))||x.id-y.id));
 await panel.locator('.bt-open-tags').click();
 await tags.locator('.bt-chosen').last().click();
 await pick(2,'Forest');
 await rank();
 await panel.locator('[role=alert]').waitFor();
 await tags.getByText('Retirer la pondération').click();
 await page.locator('.bt-score').first().waitFor({state:'detached'});
 assert.equal(await panel.locator('.bt-reset').count(),0);
 console.log('PASS size-only mode, duplicate rejection and clear');
 await page.goto(url+'/scenes?perPage=24&q=Red');await cards(22);
 await panel.locator('.bt-open-collections').click();
 const collections=panel.locator('.bt-collections');
 const recipe=id=>collections.locator('[data-recipe="'+id+'"]').click();
 const title=collections.locator('.bt-collection-name');
 await title.fill('Red library');await collections.locator('.bt-create').click();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)22 scènes/}).waitFor();
 await recipe('month');await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await recipe('bare');await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await recipe('large');await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await recipe('save');await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 if(coexist) {
   await recipe('multi');await check([{id:find('Red3.mp4')}]);
   await recipe('french');await check([{id:find('Red6.mp4')}]);
 }
 await recipe('week');
 await panel.locator('.bt-status').filter({hasText:new RegExp('(^|\\D)'+rows.filter(r=>Number(r.id)%2).length+' scènes')}).waitFor();
 await collections.locator('.bt-custom').click();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)22 scènes/}).waitFor();
 await collections.locator('select').selectOption('1');
 await gql('mutation{sceneCreate(input:{title:"Red newcomer"}){id}}');
 await page.evaluate(()=>{
   const now=Date.now.bind(Date);
   Date.now=()=>now()+65000;
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await panel.locator('.bt-status').filter({hasText:/(^|\D)23 scènes/}).waitFor();
 await page.goto(url+'/plugins/better-tag?view=collections');
 await page.getByText(/\+1 nouveauté/).click();
 await page.reload();
 await page.locator('.bt-launch').click();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)23 scènes/}).waitFor();
 await title.fill('Red updated');await collections.locator('.bt-update').click();
 await collections.getByText('Red updated',{exact:true}).waitFor();
 await page.reload();await collections.locator('.bt-custom').waitFor();
 await panel.locator('.bt-status').filter({hasText:/(^|\D)23 scènes/}).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 await page.screenshot({path:p.resolve('collections050.png')});
 page.once('dialog',d=>d.accept());
 await collections.getByLabel('Supprimer Red updated').click();
 await collections.locator('.bt-custom').waitFor({state:'detached'});
 assert.equal((await read()).length,coexist?69:67);
 await filters();
 await panel.getByText('ForestMix',{exact:true}).click();
 await panel.locator('.bt-open-collections').click();
 const redMix=swapped.filter(r=>r.files[0]?.basename.startsWith('Red'));
 assert(redMix.length>0);
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,redMix.length);
 await title.fill('Saved score');await collections.locator('.bt-create').click();
 await collections.locator('.bt-custom').waitFor();
 await recipe('bare');await panel.locator('.bt-status').filter({hasText:/(^|\D)0 scènes/}).waitFor();
 await collections.locator('.bt-custom').click();
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,redMix.length);
 await panel.locator('.bt-open-collections').click();
 assert.deepEqual((await ids()).sort(),redMix.map(r=>r.id).sort());
 await collections.locator('.bt-leave').click();
 await collections.locator('.bt-leave').waitFor({state:'detached'});
 console.log('PASS smart collection restores search and score together');
 console.log('PASS all recipes, native search, automatic inclusion of a new scene, update, reload, exit, remove and mobile');
 await collections.locator('.bt-grid-link').click();
 const grid=page.locator('.bt-library');
 await grid.locator('article').waitFor({timeout:8000});
 await grid.getByText(/Dernier résultat/).waitFor({timeout:5000});
 await grid.getByText('Modifier',{exact:true}).click();
 await grid.getByLabel('Dossier').fill('Demo');
 await grid.getByText('Enregistrer',{exact:true}).click();
 await grid.getByText('Dupliquer',{exact:true}).click();
 assert.equal(await grid.locator('article').count(),2);
 page.once('dialog',d=>d.accept());
 await grid.getByText('Restaurer la version précédente').click();
 await grid.locator('article').waitFor();
 const download=page.waitForEvent('download');
 await grid.getByText('Exporter JSON').click();
 const exported=await (await download).path();
 page.once('dialog',d=>d.accept());
 await grid.locator('input[type=file]').setInputFiles(exported);
 await grid.locator('article').nth(1).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await grid.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 await page.screenshot({path:p.resolve('grid060.png')});
 await grid.locator('.bt-sync-enable').click();
 await grid.getByText('À jour',{exact:true}).waitFor({timeout:8000});
 await grid.locator('.bt-sync-reveal').click();
 const code=await grid.locator('.bt-code').inputValue();
 const encrypted=JSON.stringify((await gql('{configuration{plugins(include:["BetterTag"])}}')).configuration.plugins);
 assert(!encrypted.includes(code)&&!encrypted.includes('Saved score'));
 const peer=await browser.newPage();watch(peer);
 await peer.goto(url+'/plugins/better-tag?view=collections');
 await wait(1000);await peer.keyboard.press('Escape');await wait(300);
 if(await peer.locator('.modal.show').count())await peer.locator('.modal.show button').last().click();
 await peer.locator('.bt-code').fill('0'.repeat(64));
 await peer.locator('.bt-sync-join').click();
 await peer.getByText('Unknown pairing code').waitFor({timeout:5000});
 assert.equal(await peer.locator('article').count(),0);
 await peer.locator('.bt-code').fill(code);
 await peer.locator('.bt-sync-join').click();
 await peer.locator('.bt-library article').nth(1).waitFor({timeout:8000});
 await peer.getByText('Duplicate',{exact:true}).first().click();
 await peer.getByText('Up to date',{exact:true}).waitFor({timeout:8000});
 await grid.locator('.bt-sync-now').click();
 await grid.locator('article').nth(2).waitFor({timeout:8000});
 await peer.locator('article').first().getByLabel('Favorite').click();
 await peer.getByText('Up to date',{exact:true}).waitFor({timeout:8000});
 await grid.locator('article').last().getByLabel('Favori').click();
 await grid.locator('.bt-sync-pull').waitFor({timeout:8000});
 page.once('dialog',d=>d.accept());
 await grid.locator('.bt-sync-pull').click();
 await grid.locator('article').first().locator('[aria-pressed=true]').waitFor({timeout:8000});
 assert.equal(await grid.locator('article').last().locator('[aria-pressed=true]').count(),0);
 console.log('PASS wrong code, encrypted payload and conflict resolution');
 await peer.close();
 console.log('PASS encrypted pairing and bidirectional collection sync');
 await grid.locator('.bt-launch').first().click({timeout:5000});
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,redMix.length,{timeout:8000});
 assert.deepEqual((await ids()).sort(),redMix.map(r=>r.id).sort());
 console.log('PASS collection grid, metrics, folder, duplicate, undo and launch');
 const menu=page.locator('.navbar a[href="/plugins/better-tag"]');
 assert.equal(await menu.count(),1);
 assert.equal(await page.locator('.navbar a[href="/tags"]').count(),0);
 await menu.click();
 await page.locator('.bt-library [data-bt-tags]').click();
 await page.locator('.bt-library-links [data-bt-tags][aria-current="page"]').waitFor();
 await page.locator('.tag-card').first().waitFor();
 assert.equal(await page.locator('.navbar a.active[href="/plugins/better-tag"]').count(),1);
 await page.locator('.bt-library-links a[href="/scenes"]').click();
 await page.locator('.bt-tags').waitFor();
 console.log('PASS single menu entry, native tag management and tag weights');
 const playable=rows.find(r=>r.files.length&&assigned.find(x=>x.id===r.id).tag_ids.includes(a));
 await page.goto(url+'/scenes/'+playable.id);
 const linked=page.locator('.scene-player-container .bt-video-tags a').filter({hasText:'Forest'}).first();
 await linked.waitFor({timeout:10000});
 await linked.click();
 await page.locator('.bt-size').waitFor();
 await page.locator('.scene-card .bt-video-tags a').filter({hasText:'Forest'}).first().waitFor();
 assert.equal(new URL(page.url()).pathname,'/scenes');
 assert((await ids()).every(id=>assigned.find(x=>x.id===id).tag_ids.includes(a)));
 console.log('PASS player tag opens filtered native scene list');
 await page.goto(url+'/scenes?perPage=24');await panel.waitFor();
 await filters();
 const sized=rows.filter(r=>r.files.length).length,status=panel.locator('.bt-status'),reload=()=>panel.getByText('Actualiser',{exact:true}).click();
 const settled=n=>status.filter({hasText:new RegExp('(^|\\D)'+n+' scènes')}).waitFor();
 await panel.locator('select').first().selectOption('0');
 await panel.getByPlaceholder('Minimum').fill('0,001');await panel.locator('[type=submit]').click();
 await settled(sized);
 // Only the plugin's own list query asks for withTags.
 const intercept=async(change,run)=>{
   let calls=0;
   const handler=async route=>{
     if(!route.request().postData()?.includes('withTags'))return route.fallback();
     calls++;
     await change(route,calls);
   };
   await page.route('**/graphql',handler);await run();await page.unroute('**/graphql',handler);
   return calls;
 };
 await intercept(route=>route.fulfill({json:{errors:[{message:'simulated'}]}}),async()=>{
   await reload();await status.filter({hasText:'Échec du chargement'}).waitFor();
 });
 await reload();await settled(sized);
 await page.locator('.scene-card').first().waitFor();
 // A scene listed twice means that the library moved between two pages.
 const calls=await intercept(async(route,n)=>{
   if(n>1)return route.continue();
   const response=await route.fetch(),json=await response.json(),{scenes}=json.data.findScenes;
   scenes[1]=scenes[0];
   await route.fulfill({response,json});
 },async()=>{
   // The old count stays on screen until the new load reports progress.
   const again=page.waitForResponse(async r=>r.request().postData()?.includes('withTags')&&
     new Set((await r.json()).data.findScenes.scenes.map(x=>x.id)).size===rows.length+1);
   await reload();await again;await settled(sized);
 });
 assert.equal(calls,2);
 console.log('PASS failed load, refresh and one silent retry when the library changes');
 const gone=await tag('Vanishing');
 await gql('mutation($i:SceneUpdateInput!){sceneUpdate(input:$i){id}}',{i:{id:playable.id,tag_ids:[gone]}});
 await panel.locator('.bt-reset').click();
 await page.reload();await panel.locator('.bt-open-tags').click();
 await pick(0,'Vanishing');await role(0,'and');await rank();await settled(1);
 await panel.locator('.bt-open-collections').click();
 await title.fill('Lost tag');await collections.locator('.bt-create').click();
 await collections.getByText('Lost tag',{exact:true}).waitFor();
 await collections.locator('.bt-leave').click();
 await gql('mutation($id:ID!){tagDestroy(input:{id:$id})}',{id:gone});
 await page.reload();
 await collections.getByText('Lost tag',{exact:true}).click();
 await status.filter({hasText:'Tag indisponible'}).waitFor();
 assert.equal(await page.locator('.scene-card').count(),0);
 console.log('PASS collection on a deleted tag says so and lists nothing');
 console.log('PASS size, merge, unknown, pages, created_at, language, clear');
 assert.deepEqual(errors,[]);
})().catch(async e=>{console.error(e.stack.slice(0,700));process.exitCode=1}).finally(async()=>{
 if(page)await page.screenshot({path:p.resolve('test.png')}).catch(()=>{});
 await browser?.close();
 if(server?.pid&&server.exitCode===null&&server.kill())await new Promise(r=>server.once('exit',r));
 // A failed run keeps its folder for diagnosis.
 fs.closeSync(log);
 if(!process.exitCode&&process.env.BT_KEEP!=='1')try{fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:200});}catch(e){console.log('Kept',root,e.code);}
});
