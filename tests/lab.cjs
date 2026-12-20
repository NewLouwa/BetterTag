const fs=require('fs'),p=require('path'),cp=require('child_process'),{chromium}=require('playwright-core'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(p.resolve('lab-')), dir=n=>p.join(root,n);
console.log(root);
const ffmpeg_path=require.resolve('@ffmpeg-installer/win32-x64/ffmpeg.exe'),ffprobe_path=require.resolve('@ffprobe-installer/win32-x64/ffprobe.exe');
const config={ffmpeg_path,ffprobe_path,stash:[{path:dir('media')}],database:dir('test.sqlite'),plugins_path:dir('plugins'),plugins:{},host:'127.0.0.1'};
for(const k of ['generated','cache','metadata','blobs_path','downloads','backup_directory_path'])fs.mkdirSync(config[k]=dir(k));
fs.mkdirSync(dir('media'));
fs.cpSync(p.resolve(__dirname,'../BetterTag'),dir('plugins/BetterTag'),{recursive:true});
const coexist=process.env.BT_TEST_UI;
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
const port=35000+Math.floor(Math.random()*20000),url='http://127.0.0.1:'+port,wait=t=>new Promise(r=>setTimeout(r,t));
const log=fs.openSync(dir('stash.log'),'w');
const server=cp.spawn(process.env.STASH_EXE,['--config',dir('config.yml'),'--host','127.0.0.1','--port',String(port),'--nobrowser'],{cwd:root,windowsHide:true,stdio:['ignore',log,log]});
async function gql(query,variables={}){
 const r=await fetch(url+'/graphql',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
 const a=await r.json();if(a.errors)throw Error(JSON.stringify(a.errors));return a.data;
}
let browser,page;
(async()=>{
 for(let i=0;i<80;i++){if(server.exitCode!==null)throw Error('exit '+server.exitCode);try{await fetch(url);break}catch{await wait(200)}}
 const {configuration:{general:g},plugins,version}=await gql('{configuration{general{stashes{path}}}plugins{id enabled version} version{version}}');
 console.log(g,plugins,version);assert.deepEqual(g.stashes.map(s=>s.path),[dir('media')]);
 const job=(await gql('mutation($i:ScanMetadataInput!){metadataScan(input:$i)}',{i:{paths:[dir('media')],scanGenerateCovers:false,scanGeneratePreviews:false,scanGeneratePhashes:false,scanGenerateSprites:false}})).metadataScan;
 for(let i=0;i<600;i++){await wait(200);const j=(await gql('{findJob(input:{id:"'+job+'"}){status}}')).findJob;if(!j||j.status==='FINISHED')break;}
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
 browser=await chromium.launch({channel:'msedge',headless:true});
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
 const errors=[];
 page.on('pageerror',e=>{
   // Reproduced on the same 0.32.1 lab with Better Tag entirely absent.
   // Keep the diagnostic visible and fail on any other exception.
   if(e.message==="Cannot read properties of null (reading 'querySelector')" &&
      e.stack.includes('/assets/ScenePlayer-B-PCsrqw.js:19:113998')){
     console.warn('Native ScenePlayer navigation warning',e.message);
     return;
   }
   errors.push(e.message);console.log('JS',e.stack.slice(0,700));
 });
 page.on('response',r=>{if(r.status()>=400)console.log('HTTP',r.status(),new URL(r.url()).pathname);});
 page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,160))});
 page.on('request',r=>{const b=r.postDataJSON?.bind(r);if(r.url().endsWith('graphql')&&r.method()==='POST'&&/FindScenes|BetterTagSizes/.test(r.postData()))console.log(b().operationName,JSON.stringify(b().variables).slice(0,150))});
 await page.goto(url+'/scenes?perPage=24');await wait(1200);
 await page.keyboard.press('Escape');await wait(300);if(await page.locator('.modal.show').count())await page.locator('.modal.show button').last().click();
 console.log(await page.evaluate(()=>[Object.keys(PluginApi.libraries.Apollo).filter(k=>['ApolloClient','Observable','gql','ApolloLink'].includes(k)),document.body.innerText.slice(0,230)]));
 const panel=page.locator('.bt-size');
 await panel.waitFor();
 await panel.locator('select').first().selectOption('0');
 await panel.locator('input').first().fill('0.035');
 await panel.getByPlaceholder('Maximum').fill('0.24');
 await panel.locator('[type=submit]').click();await wait(800);
 await panel.getByText('↓ Size').click();await wait(800);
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
 await wait(700);
 assert.equal(await panel.locator('[role=status]').count(),0);
 await panel.getByText('Ajoutées récemment').click();
 await check(order.findScenes.scenes.slice(0,24));
 await page.goto(url+'/scenes?perPage=24&q=Red');
 await wait(1200);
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
 await panel.getByText(/· 0 scènes/).waitFor();
 await panel.getByText('Focus',{exact:true}).click();
 await check(red.filter(s=>Number(s.id)%2));
 await panel.getByText('▾ Better Tag').click();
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
 await panel.getByText('▸ Better Tag').click();
 await check(red.filter(s=>Number(s.id)%2));
 assert.equal(await panel.locator('select').last().inputValue(),'30');
 assert.equal(await panel.getByPlaceholder('Minimum').inputValue(),'0,035');
 await panel.getByLabel('Supprimer Focus').click();
 assert.equal(await panel.getByText('Focus',{exact:true}).count(),0);
 console.log('PASS calendar, shortcuts, dates, collapse, navigation');
 await panel.locator('select').last().selectOption('30');
 await check(red.filter(s=>Number(s.id)%2));
 await panel.locator('input').first().fill('900');
 await panel.getByPlaceholder('Maximum').fill('');
 await panel.locator('[type=submit]').click();
 await panel.getByText(/· 0 scènes/).waitFor();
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
 await wait(600);
 assert.equal((await ids()).length,22);
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 console.log('PASS day rollover, reset with native query and narrow toolbar');
 await panel.locator('.bt-open-storage').click();
 await panel.locator('.bt-metrics').waitFor();
 const storage=panel.locator('.bt-storage');
 const metric=async i=>storage.locator('.bt-metric').nth(i).innerText();
 assert.match(await metric(0),/22 scènes/);
 assert.match(await metric(2),/21 scènes/);
 await storage.getByText('Gain positif uniquement').click();
 await check([]);
 await storage.getByText('Gain positif uniquement').click();
 await storage.getByText('North',{exact:true}).waitFor();
 await storage.getByText('North',{exact:true}).click();
 await check(['Red6.mp4','Red3.mp4'].map(n=>({id:find(n)})));
 await storage.getByText('Interprète',{exact:true}).click();
 await storage.getByText('Mint',{exact:true}).waitFor();
 await storage.getByText('Jamais regardées',{exact:true}).first().click();
 await check([{id:find('Red6.mp4')}]);
 await storage.getByText('North ×').click();
 const unplayed=rows.filter(r=>r.files[0]?.basename.startsWith('Red')&&r.id!==find('Red3.mp4')).sort((a,b)=>sum(b)-sum(a));
 await check(unplayed);
 const target=storage.locator('[data-field=target]');
 await target.fill('0');await storage.locator('.bt-calculate').click();
 await panel.locator('[role=alert]').waitFor();
 await target.fill('0,001');
 await storage.locator('[data-field=minuteMin]').fill('2');
 await storage.locator('[data-field=rateMax]').fill('0,8');
 await storage.locator('.bt-calculate').click();
 const sample=(await gql('{findScenes(filter:{q:"Red",per_page:-1}){scenes{id files{bit_rate duration size}}}}')).findScenes.scenes;
 const subset=sample.filter(s=>s.id!==find('Red3.mp4')&&sum(s)*60/s.files[0].duration>=2e6&&s.files[0].bit_rate<=8e5).sort((a,b)=>sum(b)-sum(a));
 assert(subset.length>0&&subset.length<21);
 await check(subset);
 assert((await metric(3)).includes(subset.length+' fichiers'));
 await page.locator('.bt-card-metrics').first().waitFor();
 assert.match(await page.locator('.bt-card-metrics').first().innerText(),/Gain/);
 await storage.getByText('Jamais regardées ≥ 5 Go').click();
 await panel.getByText(/· 0 scènes/).waitFor();
 await check([]);
 await panel.getByText('Effacer',{exact:true}).click();
 await check(subset);
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 console.log('PASS storage filters, studio and performer, watch history, target, mobile');
 await panel.getByText('Réinitialiser').click();await wait(300);
 await page.goto(url+'/scenes?perPage=24');await wait(900);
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
 await rank();
 await check(ranked().slice(0,24));
 assert.deepEqual(await page.locator('.bt-score').allTextContents(),ranked().slice(0,24).map(s=>score(s)+' %'));
 await page.locator('.pagination').first().getByText('2',{exact:true}).click();
 await check(ranked().slice(24,48));
 await tags.locator('select').selectOption('ASC');
 await tags.getByText('Inclure les sous-tags').click();
 await tags.locator('.bt-threshold').fill('60');await rank();
 const sub=ranked(true,1).filter(s=>score(s,true)>=60);
 await check(sub.slice(0,24));
 await panel.locator('.bt-open-storage').click();
 await panel.locator('.bt-metrics').waitFor();
 assert((await metric(0)).includes(sub.length+' scènes'));
 await check(sub.slice(0,24));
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
 await panel.getByText('↓ Taille',{exact:true}).click();
 await check(swapped.slice().sort((x,y)=>(!x.files.length?1:!y.files.length?-1:sum(y)-sum(x))||x.id-y.id));
 await tags.locator('.bt-chosen').last().click();
 await pick(2,'Forest');
 await rank();
 await panel.locator('[role=alert]').waitFor();
 await tags.getByText('Retirer la pondération').click();
 await page.locator('.bt-score').first().waitFor({state:'detached'});
 await panel.locator('.bt-metrics').waitFor();
 console.log('PASS size-only mode, duplicate rejection and clear without losing storage');
 await panel.getByText('Réinitialiser').click();
 await page.goto(url+'/scenes?perPage=24&q=Red');await wait(1200);
 await panel.locator('.bt-open-collections').click();
 const collections=panel.locator('.bt-collections');
 const recipe=id=>collections.locator('[data-recipe="'+id+'"]').click();
 const title=collections.locator('.bt-collection-name');
 await title.fill('Red library');await collections.locator('.bt-create').click();
 await panel.getByText(/· 22 scènes/).waitFor();
 await recipe('month');await panel.getByText(/· 0 scènes/).waitFor();
 await recipe('bare');await panel.getByText(/· 0 scènes/).waitFor();
 await recipe('large');await panel.getByText(/· 0 scènes/).waitFor();
 await recipe('save');await panel.getByText(/· 0 scènes/).waitFor();
 if(coexist) {
   await recipe('multi');await check([{id:find('Red3.mp4')}]);
   await recipe('french');await check([{id:find('Red6.mp4')}]);
 }
 await recipe('week');
 await panel.getByText(new RegExp('· '+rows.filter(r=>Number(r.id)%2).length+' scènes')).waitFor();
 await collections.locator('.bt-custom').click();
 await panel.getByText(/· 22 scènes/).waitFor();
 await collections.locator('select').selectOption('1');
 await gql('mutation{sceneCreate(input:{title:"Red newcomer"}){id}}');
 await page.evaluate(()=>{
   const now=Date.now.bind(Date);
   Date.now=()=>now()+65000;
   document.dispatchEvent(new Event('visibilitychange'));
 });
 await panel.getByText(/· 23 scènes/).waitFor();
 await title.fill('Red updated');await collections.locator('.bt-update').click();
 await collections.getByText('Red updated',{exact:true}).waitFor();
 await page.reload();await collections.locator('.bt-custom').waitFor();
 await panel.getByText(/· 23 scènes/).waitFor();
 await page.setViewportSize({width:390,height:844});
 assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.setViewportSize({width:1450,height:900});
 await page.screenshot({path:p.resolve('collections050.png')});
 page.once('dialog',d=>d.accept());
 await collections.getByLabel('Supprimer Red updated').click();
 await collections.locator('.bt-custom').waitFor({state:'detached'});
 assert.equal((await read()).length,coexist?69:67);
 await panel.getByText('ForestMix',{exact:true}).click();
 await panel.locator('.bt-metrics').waitFor();
 const redMix=swapped.filter(r=>r.files[0]?.basename.startsWith('Red'));
 assert(redMix.length>0);
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,redMix.length);
 await title.fill('Storage + score');await collections.locator('.bt-create').click();
 await collections.locator('.bt-custom').waitFor();
 await recipe('bare');await panel.getByText(/· 0 scènes/).waitFor();
 await collections.locator('.bt-custom').click();
 await page.waitForFunction(n=>document.querySelectorAll('.bt-score').length===n,redMix.length);
 await panel.locator('.bt-metrics').waitFor();
 assert.deepEqual((await ids()).sort(),redMix.map(r=>r.id).sort());
 await collections.locator('.bt-leave').click();
 await collections.locator('.bt-leave').waitFor({state:'detached'});
 console.log('PASS smart collection restores search, score and storage together');
 console.log('PASS all recipes, native search, automatic inclusion of a new scene, update, reload, exit, remove and mobile');
 console.log('PASS size, merge, unknown, pages, created_at, language, clear');
 assert.deepEqual(errors,[]);
})().catch(async e=>{console.error(e.stack.slice(0,700));process.exitCode=1}).finally(async()=>{
 if(page)await page.screenshot({path:p.resolve('test.png')}).catch(()=>{});
 await browser?.close();server.kill();
});
