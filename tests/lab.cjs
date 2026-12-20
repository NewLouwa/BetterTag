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
 // Only the freshly created fixture database is edited. Simulate older additions
 // with newer modification dates to detect accidental sorting by updated_at.
 const db=new (require('node:sqlite').DatabaseSync)(dir('test.sqlite'));
 db.exec("UPDATE scenes SET created_at=CASE WHEN id%2=0 THEN '2020-01-01T00:00:00Z' ELSE created_at END, updated_at=CASE WHEN id%2=0 THEN '2030-01-01T00:00:00Z' ELSE updated_at END");
 db.close();
 browser=await chromium.launch({channel:'msedge',headless:true});
 page=await browser.newPage({viewport:{width:1450,height:900}});
 page.setDefaultTimeout(4500);
 page.on('pageerror',e=>console.log('JS',e.message.slice(0,180)));
 page.on('console',e=>{if(e.type()==='error')console.log(e.text().slice(0,160))});
 page.on('request',r=>{const b=r.postDataJSON?.bind(r);if(r.url().endsWith('graphql')&&r.method()==='POST'&&/FindScenes|BetterTagSizes/.test(r.postData()))console.log(b().operationName,JSON.stringify(b().variables).slice(0,150))});
 await page.goto(url+'/scenes?perPage=24');await wait(1200);
 await page.keyboard.press('Escape');await wait(300);if(await page.locator('.modal.show').count())await page.locator('.modal.show button').last().click();
 console.log(await page.evaluate(()=>[Object.keys(PluginApi.libraries.Apollo).filter(k=>['ApolloClient','Observable','gql','ApolloLink'].includes(k)),document.body.innerText.slice(0,230)]));
 const panel=page.locator('.bt-size');
 await panel.waitFor();
 await panel.locator('select').first().selectOption('0');
 await panel.locator('input').first().fill('0.035');
 await panel.locator('input').last().fill('0.24');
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
 await panel.locator('input').last().fill('0,24');
 await panel.locator('[type=submit]').click();
 await panel.getByText('↓ Taille').click();
 const red=expected.filter(s=>s.files[0].basename.startsWith('Red'));
 await check(red);
 await panel.getByText('Actualiser').click();
 await wait(500);
 await check(red);
 await panel.locator('select').last().selectOption('30');
 await check(red.filter(s=>Number(s.id)%2));
 await panel.locator('input').first().fill('900');
 await panel.locator('input').last().fill('');
 await panel.locator('[type=submit]').click();
 await panel.getByText(/· 0 scènes/).waitFor();
 await check([]);
 await panel.getByText('Effacer').click();
 await check(rows.filter(s=>s.files[0]?.basename.startsWith('Red') && Number(s.id)%2).sort((x,y)=>sum(y)-sum(x)));
 console.log('PASS native search + date + size, refresh, empty results');
 console.log('PASS size, merge, unknown, pages, created_at, language, clear');
})().catch(async e=>{console.error(e.stack.slice(0,700));process.exitCode=1}).finally(async()=>{
 if(page)await page.screenshot({path:p.resolve('test.png')}).catch(()=>{});
 await browser?.close();server.kill();
});
