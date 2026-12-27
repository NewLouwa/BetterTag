// Better Filter management. No network activity until a view is opened.
(function(){
  'use strict';
  const unique=xs=>Array.from(new Set(xs));
  const norm=s=>s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').normalize('NFC');
  // Vowel signs and voicing marks carry meaning, emoji selectors do not.
  const plain=s=>norm(s).replace(/[^\p{L}\p{Mn}\p{Mc}\p{N}]|[\ufe00-\ufe0f]/gu,'');
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const counts=['scene','scene_marker','image','gallery','performer','studio','group'];
  const unused=t=>counts.every(k=>t[k+'_count']===0);
  const bare=t=>unused(t)&&!linked(t);
  const linked=t=>t.parents.length>0||t.children.length>0;
  const sorted=a=>unique(a).sort();
  const ids=arr=>sorted(arr.map(x=>x.id));
  function duplicatePairs(tags){
    const buckets=new Map(),result=new Map();
    const dictionary={francais:'french',anglais:'english',allemand:'german',espagnol:'spanish',italien:'italian',japonais:'japanese',exterieur:'outdoor','4kuhd':'4k',pointofview:'pov'};
    function group(tag,key,score,reason){
      if(!key)return;
      const members=buckets.get(key)||[];
      for(const other of members){
        if(other.tag.id===tag.id)continue;
        const pair=sorted([tag.id,other.tag.id]).join('-');
        const confidence=Math.min(score,other.score);
        if((result.get(pair)?.score||0)>=confidence)continue;
        result.set(pair,{a:other.tag,b:tag,key:pair,score:confidence,reason:score<=other.score?reason:other.reason});
      }
      members.push({tag,score,reason});buckets.set(key,members);
    }
    for(const t of tags){
      const n=plain(t.name);
      group(t,n,98,'spelling');
      if(n.length>4&&n.endsWith('s')&&!n.endsWith('ss'))group(t,n.slice(0,-1),84,'plural');
      if(Object.hasOwn(dictionary,n))group(t,dictionary[n],80,'variant');
      for(const alias of t.aliases)group(t,plain(alias),94,'alias');
    }
    return [...result.values()].sort((a,b)=>b.score-a.score);
  }
  function ancestors(map,id){
    const visited=new Set(),queue=[id];
    while(queue.length){
      const current=queue.pop();
      for(const p of map.get(current)?.parents||[])if(!visited.has(p.id)){visited.add(p.id);queue.push(p.id);}
    }
    return visited;
  }
  function treeFlags(tags){
    const map=new Map(tags.map(t=>[t.id,t])),all=new Map(tags.map(t=>[t.id,ancestors(map,t.id)]));
    return {all,cycle:t=>all.get(t.id).has(t.id),redundant:t=>t.parents.some(p=>t.parents.some(q=>q.id!==p.id&&all.get(q.id)?.has(p.id)))};
  }
  function sceneTags(before,action,from,to){
    if(action==='add')return sorted(before.concat(to));
    if(action==='remove')return before.filter(id=>![].concat(from).includes(id));
    if(action==='replace')return sorted(before.map(id=>id===from?to:id));
    throw Error('invalid');
  }
  function aggregate(rows,id){
    const studios=new Set(),people=new Set(),files=new Map(),other=new Map(),months={},quality={};
    let played=0,missing=0,seconds=0,bytes=0;
    for(const s of rows){
      if(s.studio)studios.add(s.studio.id);
      for(const p of s.performers)people.add(p.id);
      if(s.play_count>0)played++;
      const m=s.created_at.slice(0,7);months[m]=(months[m]||0)+1;
      for(const tag of s.tags)if(tag.id!==id)other.set(tag.name,(other.get(tag.name)||0)+1);
      for(const f of s.files)files.set(f.id,f);
    }
    for(const f of files.values()){
      if(f.size==null)missing++;else bytes+=Number(f.size);
      seconds+=f.duration||0;
      const px=Math.min(f.height,f.width);
      const k=!px?'?':px>=2160?'4K+':px>=1080?'1080p':px>=720?'720p':'SD';
      quality[k]=(quality[k]||0)+1;
    }
    return {count:rows.length,studios:studios.size,people:people.size,played,bytes,missing,seconds,quality,months,
      related:[...other].sort((a,b)=>b[1]-a[1]).slice(0,12)};
  }
  // Spreadsheets split on ; in some languages, which can start a new cell inside a quoted value.
  function csvCell(value){
    return '"'+String(value??'').replace(/(^|[;\t\r\n])([\s"]*)(?=[=+@-])/g,"$1$2'").replaceAll('"','""')+'"';
  }
  // Finds a tag other than the given one that has this name or alias.
  function nameIndex(tags){
    const owners=new Map();
    for(const x of tags)for(const s of [x.name,...x.aliases]){
      const k=norm(s);
      if(owners.has(k))owners.get(k).add(x.id);else owners.set(k,new Set([x.id]));
    }
    return (name,id)=>[...owners.get(norm(name))||[]].find(x=>x!==id);
  }
  // Edited values as readable text, also for history entries that only hold ids.
  function readable(values){
    return Object.entries(values).map(([k,v])=>k==='favorite'?(v?'★':'☆'):
      (Array.isArray(v)?v.map(x=>k.endsWith('_ids')?'#'+x:x).join(', '):v)||'—').join(' · ');
  }
  // Ids of the changes that later operations restored, unless that restore was itself restored. The newest operation comes first.
  function undone(list,op){
    const newer=list.slice(0,list.findIndex(x=>x.key===op.key)),found=new Set();
    for(const x of newer)if(x.of&&x.of===op.key){
      const back=undone(newer,x);
      for(const c of x.changes)if(c.applied&&!back.has(c.id))found.add(c.id);
    }
    return found;
  }
  // Names of the collections and shortcuts that use a tag.
  function tagRefs(items,id){
    return items.filter(x=>{
      const used=n=>n?.field==='tag'&&n.value===id||n?.children?.some(used);
      if(used(x.draft?.logic))return true;
      if(x.draft?.ranking?.slots?.some(slot=>slot.id===id))return true;
      function visit(v,inside=false){
        if(!v||typeof v!=='object')return inside&&String(v)===id;
        return Object.entries(v).some(([k,o])=>!['label','depth','modifier'].includes(k)&&visit(o,inside||/tags?$/i.test(k)));
      }
      return visit(x.native);
    }).map(x=>x.name);
  }
  if(typeof window==='undefined'){module.exports={norm,csvCell,readable,undone,nameIndex,tagRefs,duplicatePairs,ancestors,treeFlags,sceneTags,aggregate,bare};return;}
  window.BetterTagManager=function({R,h,read,write,request,librarySize,reset,base='',
    french=()=>localStorage.getItem('betterTag.lang')==='fr',directory,
    list:stored=key=>{const v=read(localStorage,key,[]);return Array.isArray(v)?v.filter(x=>x!=null):[];}}){
    const basic='id name aliases parents{id} children{id} favorite description updated_at created_at image_path';
    const fields=basic+' '+counts.map(k=>k+'_count(depth:0)').join(' ');
    const sceneFields='id title tags{id} updated_at';
    const metadata=' sort_name ignore_auto_tag stash_ids{endpoint stash_id} custom_fields';
    const byName=rows=>[...rows].sort((a,b)=>a.name.localeCompare(b.name));
    const pick=(o,keys)=>Object.fromEntries(keys.map(k=>[k,o[k]]));
    const state=t=>({name:t.name,aliases:sorted(t.aliases),parent_ids:ids(t.parents),favorite:t.favorite,description:t.description||''});
    const snapshot=t=>({...state(t),updated_at:t.updated_at,children:ids(t.children),uses:counts.map(k=>t[k+'_count'])});
    const sceneState=s=>({tag_ids:ids(s.tags)});
    async function getTags(wanted=fields,progress=()=>{}){
      const rows=[],seen=new Set();
      for(let page=1;;page++){
        const r=(await request('query BTManage($filter:FindFilterType!){findTags(filter:$filter){count tags{'+wanted+'}}}',
          {filter:{page,per_page:500,sort:'id',direction:'ASC'}})).findTags;
        if(!r.tags.length&&rows.length<r.count)throw Error('stale');
        for(const tag of r.tags){if(seen.has(tag.id))throw Error('stale');seen.add(tag.id);rows.push(tag);}
        if(progress(rows.length,r.count)===false)throw Error('stop');
        if(rows.length>=r.count)return byName(rows);
      }
    }
    async function tagById(id){
      const tag=(await request('query BTTag($id:ID!){findTag(id:$id){'+fields+metadata+'}}',{id})).findTag;
      if(!tag)throw Error('stale');return tag;
    }
    async function scenesFor(id,stats=false){
      const all=[];
      for(let page=1;;page++){
        const r=(await request('query BTStats($filter:FindFilterType!,$criteria:SceneFilterType!){findScenes(filter:$filter,scene_filter:$criteria){count scenes{id '+
          (stats?'created_at play_count studio{id} performers{id} tags{id name} files{id size width height duration}':'')+'}}}',
          {filter:{page,per_page:300,sort:'id',direction:'ASC'},criteria:{tags:{value:[id],modifier:'INCLUDES',depth:0}}})).findScenes;
        all.push(...r.scenes);if(all.length===r.count)break;
        if(!r.scenes.length||all.length>r.count)throw Error('stale');
      }
      if(ids(all).length!==all.length)throw Error('stale');
      return all;
    }
    const branchCount=async id=>(await request('query BTBranch($criteria:SceneFilterType!){findScenes(filter:{per_page:1},scene_filter:$criteria){count}}',
      {criteria:{tags:{value:[id],modifier:'INCLUDES',depth:-1}}})).findScenes.count;
    async function sceneBatch(list){
      const all=[];
      for(let i=0;i<list.length;i+=100){
        const part=list.slice(i,i+100);
        const rows=(await request('query BTSelection($ids:[ID!]!){findScenes(ids:$ids,filter:{per_page:-1}){scenes{'+sceneFields+'}}}',{ids:part})).findScenes.scenes;
        if(!same(ids(rows),sorted(part)))throw Error('stale');all.push(...rows);
      }
      return all;
    }
    // Current scenes by id. Stash refuses a whole batch when one scene is gone, so those batches are read one by one.
    async function scenesNow(list){
      const all=[];
      for(let i=0;i<list.length;i+=100){
        const part=list.slice(i,i+100);
        try{all.push(...await sceneBatch(part));}
        catch{for(const id of part)all.push((await request('query BTScene($id:ID!){findScene(id:$id){'+sceneFields+'}}',{id})).findScene);}
      }
      return all.filter(Boolean);
    }
    const refs=id=>tagRefs([...stored('collections'),...stored('presets')],id);
    function download(name,data,csv=false){
      const url=URL.createObjectURL(new Blob([csv?data:JSON.stringify(data,null,2)],{type:csv?'text/csv;charset=utf-8':'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='BetterTag-'+name+(csv?'.csv':'.json');a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
    }
    function exportTags(list){
      const rows=list.map(t=>[t.id,t.name,t.description,t.aliases.join(' | '),ids(t.parents).join('|'),t.favorite,...counts.map(k=>t[k+'_count'])]);
      download('tags','\uFEFF'+[['id','name','description','aliases','parents','favorite',...counts],...rows].map(r=>r.map(csvCell).join(',')).join('\r\n'),true);
    }
    const btn=(label,onClick,cls='',disabled=false,props)=>h('button',{...props,type:'button',className:'btn btn-sm btn-secondary '+cls,onClick,disabled},label);
    const row=(...parts)=>h('div',{className:'btm-row'},...parts);
    const select=(value,fn,options,label,cls='')=>h('select',{className:'form-control form-control-sm btn-secondary '+cls,'aria-label':label,value,onChange:e=>fn(e.target.value)},
      ...options.map(([k,v])=>h('option',{key:k,value:k},v)));
    const textBox=(value,fn,label,cls='')=>h('input',{className:'form-control form-control-sm text-input '+cls,value,placeholder:label,'aria-label':label,onChange:e=>fn(e.target.value)});
    const panel=(...parts)=>h('div',{className:'btm-box'},...parts);
    const options=(tags,label)=>[['',label],...tags.map(t=>[t.id,t.name])];
    const empty=(text,list)=>!list.length&&h('small',null,text);
    const counter=(value,name)=>h('div',{className:'btm-metric'},h('strong',null,value),h('small',null,name));
    const brief=names=>names.slice(0,5).join(', ')+(names.length>5?' +'+(names.length-5):'');
    const unsafe=names=>Object.assign(Error('unsafe'),{names});
    const side=(text,data)=>text??readable(data);
    const listed=(values,name)=>{const v=values.tag_ids||values.parent_ids;return v&&(v.map(name).join(', ')||'—');};
    const kindName=(t,kind)=>({tag:t('Tags','Étiquettes'),scene:t('Scenes','Scènes'),merge:t('Merge','Fusion'),delete:t('Deletion','Suppression')})[kind]||kind;
    const change=(item,before,after)=>({id:item.id,label:item.name||item.title||'#'+item.id,before,after,stamp:item.updated_at});
    function readHistory(){return stored('operations').filter(x=>Array.isArray(x.changes));}
    // Drops the oldest entries when the storage is full and tells how many.
    function journal(op){
      const prior=readHistory().filter(x=>x.key!==op.key),most=Math.min(20,prior.length+1);
      for(let n=most;n>0;n--)if(write(localStorage,'operations',[op,...prior].slice(0,n)))return most-n;
      throw Error('quota');
    }
    // Entries grow while an operation runs. Tries the final size, then puts the history back.
    function room(op){
      const key='betterTag.operations',old=localStorage.getItem(key);
      try{return journal({...op,changes:op.changes.map(c=>({...c,applied:true,done:'0'.repeat(35)}))});}
      finally{if(old===null)localStorage.removeItem(key);else localStorage.setItem(key,old);}
    }
    async function applyOne(kind,c){
      const scene=kind==='scene';
      const now=scene?(await sceneBatch([c.id]))[0]:await tagById(c.id);
      if(now.updated_at!==c.stamp||!same(pick(scene?sceneState(now):state(now),Object.keys(c.before)),c.before))throw Error('stale');
      if(kind==='delete'||kind==='merge'){
        if(!same(snapshot(now),c.guard)||refs(c.id).length)throw Error('stale');
        if(kind==='delete'){
          if(!bare(now))throw Error('unsafe');
          if(!(await request('mutation BTDelete($id:ID!){tagDestroy(input:{id:$id})}',{id:c.id})).tagDestroy)throw Error();
        }else{
          const sources=[now];
          for(const extra of c.extra||[]){
            const fresh=await tagById(extra.id);
            if(!same(snapshot(fresh),snapshot(extra))||fresh.parents.length||fresh.children.length||refs(extra.id).length)throw Error('stale');
            sources.push(fresh);
          }
          const dst=await tagById(c.target);
          if(!same(snapshot(dst),c.destGuard)||now.parents.length||now.children.length)throw Error('stale');
          const merged=await request('mutation BTMerge($input:TagsMergeInput!){tagsMerge(input:$input){id}}',
            {input:{source:sources.map(x=>x.id),destination:dst.id,values:{id:dst.id,favorite:dst.favorite||sources.some(x=>x.favorite),description:dst.description||sources.find(x=>x.description)?.description||''}}});
          if(merged.tagsMerge?.id!==dst.id)throw Error();
        }
        return;
      }
      const input={id:c.id,...c.after};
      const updated=scene?(await request('mutation BTScene($input:SceneUpdateInput!){sceneUpdate(input:$input){'+sceneFields+'}}',{input})).sceneUpdate:
        (await request('mutation BTEdit($input:TagUpdateInput!){tagUpdate(input:$input){'+basic+'}}',{input})).tagUpdate;
      if(!updated||!same(pick(scene?sceneState(updated):state(updated),Object.keys(c.after)),c.after))throw Error('stale');
      c.done=updated.updated_at;
      return updated;
    }
    function useActions(t,onFinish){
      const [plan,preview]=R.useState(null),[notice,say]=R.useState(''),[working,lock]=R.useState(false);
      const stop=R.useRef(false),running=R.useRef(false),failed=R.useRef(false);
      const opener=R.useRef(),box=R.useRef(),note=R.useRef();
      R.useEffect(()=>()=>{stop.current=true;},[]);
      // Disabled controls lose the focus. The preview takes it, then the control that opened the preview gets it back.
      R.useEffect(()=>{
        if(plan){box.current.focus();return;}
        if(working)return;
        const el=opener.current;
        if(document.activeElement===document.body){
          if(el?.isConnected&&!el.disabled)el.focus({preventScroll:failed.current});else note.current?.focus();
        }
        if(failed.current)note.current?.scrollIntoView({block:'nearest'});
      },[plan,working]);
      function remember(){
        const el=document.activeElement;
        failed.current=false;
        if(!el?.closest('.btm-report'))opener.current=el===document.body?null:el;
      }
      function message(e){return (({
        stale:t('Changed since preview. Reload and review.','Données modifiées. Recharge et vérifie.'),
        unsafe:t('Blocked by links, hierarchy or local saved rules.','Opération bloquée par des liens, la hiérarchie ou des règles enregistrées.'),
        invalid:t('Check the selection, values and possible duplicates.','Vérifie la sélection, les valeurs et les doublons.'),
        taken:t('Name already used:','Nom déjà utilisé :'),
        missing:t('Choose a tag or enter a value first.','Choisis d’abord une étiquette ou une valeur.'),
        format:t('Include {name} so that each tag gets its own value.','Ajoute {name} pour que chaque étiquette ait sa propre valeur.'),
        edited:t('Changed again since, nothing to restore:','Modifiées depuis, rien à restaurer :'),
        quota:t('Browser storage is full, history cannot be saved. Select fewer tags or free some space.','Stockage du navigateur plein, l’historique ne peut pas être enregistré. Sélectionne moins d’étiquettes ou libère de la place.'),
        stop:t('Stopped','Arrêt demandé')
      })[e.message]||t('Stash request failed. Refresh to check the current state.','Échec de la requête Stash. Actualise pour vérifier l’état actuel.'))+(e.names?' '+brief(e.names):'');}
      async function run(fn){
        if(running.current)return;
        remember();running.current=true;stop.current=false;lock(true);say('');
        try{await fn();}catch(e){failed.current=true;say(message(e));}finally{running.current=false;lock(false);}
      }
      function propose(kind,changes,total=changes.length,detail='',of){
        if(!running.current)remember();
        const edits=changes.filter(c=>kind==='merge'||kind==='delete'||!same(c.before,c.after));
        if(!edits.length){failed.current=true;say(t('No changes needed','Aucune modification nécessaire'));preview(null);return;}
        preview({kind,changes:edits,total,detail,of});
      }
      // Compares the edited values, not the dates: undoing a later edit also changes the date.
      function restore(op,name){run(async()=>{
        const scene=op.kind==='scene',back=undone(readHistory(),op),rows=op.changes.filter(c=>c.done&&!back.has(c.id));
        const now=new Map((scene?await scenesNow(rows.map(c=>c.id)):await getTags(basic)).map(x=>[x.id,x]));
        const changes=[],skipped=[];
        for(const c of rows){
          const item=now.get(c.id);
          if(!item||!same(pick(scene?sceneState(item):state(item),Object.keys(c.after)),c.after)){skipped.push(c.label);continue;}
          changes.push({...c,before:c.after,after:c.before,from:c.to??listed(c.after,name),to:c.from??listed(c.before,name),
            summary:null,stamp:item.updated_at,done:null,applied:false});
        }
        if(!changes.length)throw Object.assign(Error('edited'),{names:skipped});
        propose(op.kind,changes,rows.length,t('Restore previous values','Restaurer les valeurs précédentes')+
          (skipped.length?t('. Skipped, changed since: ','. Ignorées, modifiées depuis : ')+brief(skipped):''),op.key);
      });}
      const irreversible=['delete','merge'].includes(plan?.kind);
      function commit(){
        if(!plan||running.current)return;
        const op={...plan,key:Date.now()+'-'+Math.random(),at:Date.now(),changes:plan.changes.map(c=>({...c}))};
        let lost;
        try{lost=room(op);}catch(e){return run(()=>{throw e;});}
        if(!confirm((!lost?'':(lost===1?t('Browser storage is full: the oldest history entry will be removed.','Stockage du navigateur plein : la plus ancienne entrée de l’historique sera supprimée.'):
          t('Browser storage is full: the '+lost+' oldest history entries will be removed.','Stockage du navigateur plein : les '+lost+' plus anciennes entrées de l’historique seront supprimées.'))+
          t(' Cancel to export the history first.',' Annule pour exporter d’abord l’historique.')+'\n\n')+
          (irreversible?t('Permanent operation. Have you backed up Stash? Continue?','Opération définitive. As-tu sauvegardé Stash ? Continuer ?'):
          t('Apply these changes to Stash?','Appliquer ces modifications à Stash ?'))))return;
        run(async()=>{
          journal(op);
          if(irreversible)download('backup-'+op.at,op);
          preview(null);
          let n=0,error='';
          const rows=[];
          // Leaving the page keeps the undo data of the edits since the last regular save.
          const keep=()=>{try{journal(op);}catch{}},leaving=['pagehide','visibilitychange'];
          leaving.forEach(x=>window.addEventListener(x,keep));
          try{
            for(const c of op.changes){
              if(stop.current)break;
              rows.push(await applyOne(op.kind,c));n++;
              c.applied=true;
              say(n+' / '+op.changes.length);
              if(n%10===0){journal(op);await new Promise(r=>setTimeout(r,30));}
            }
          }catch(e){error=message(e);}
          try{journal(op);}catch(e){error=error||message(e);}
          leaving.forEach(x=>window.removeEventListener(x,keep));
          reset();
          failed.current=!!error||stop.current;
          say(n+' / '+op.changes.length+' '+t('applied','appliquées')+' '+(stop.current?message(Error('stop')):error));
          // Hierarchy edits also change other tags, and a failure means the list is out of date.
          onFinish(op.kind==='tag'&&!error&&!op.changes.some(c=>c.after.parent_ids)&&rows);
        });
      }
      const report=h('div',{className:'btm-report'},
        notice&&h('p',{role:'status',ref:note,tabIndex:-1},notice),
        working&&btn(t('Stop after current item','Arrêter après cet élément'),()=>stop.current=true),
        plan&&h('div',{className:'btm-box',ref:box,tabIndex:-1,role:'group','aria-label':t('Preview','Aperçu')},h('strong',null,t('Preview','Aperçu')+' · '+plan.changes.length+' / '+plan.total+' · '+kindName(t,plan.kind)),
          plan.detail&&h('p',null,plan.detail),
          irreversible&&h('p',{className:'text-warning'},t('Permanent. JSON metadata cannot restore IDs, images or links. Back up Stash first.',
            'Définitif. Le JSON ne restaure ni les identifiants, ni les images, ni les liens. Sauvegarde Stash avant de continuer.')),
          h('div',{className:'btm-scroll'},...plan.changes.map(c=>h('p',{key:c.id},h('b',null,c.label),' · ',
            c.summary||side(c.from,c.before)+' → '+side(c.to,c.after)))),
          row(btn(t('Apply changes','Appliquer les modifications'),commit,'btm-commit btn-primary',working),
            btn(t('Cancel','Annuler'),()=>preview(null),'btm-cancel',working))));
      return {run,propose,report,working,restore,say,plan,preview};
    }
    function SceneEditor({selected,t}){
      const [tags,load]=R.useState(null),[mode,choose]=R.useState('add'),[from,source]=R.useState(''),[to,target]=R.useState('');
      const [done,finish]=R.useState(false),[added,more]=R.useState([]),[another,next]=R.useState('');
      const a=useActions(t,()=>finish(true));
      const list=sorted([...selected].map(String));
      const extra=another?[...added,another]:added;
      const choice=JSON.stringify([list,mode,from,to,extra]),current=R.useRef();
      current.current=choice;
      R.useEffect(()=>{a.preview(null);},[choice]);
      const editor=R.useRef(),opener=R.useRef(),closed=R.useRef(false);
      R.useEffect(()=>{
        editor.current?.querySelector('select')?.focus();
        if(closed.current){closed.current=false;opener.current?.focus();}
      },[tags]);
      const after=done&&row(btn(t('Reload scenes','Recharger les scènes'),()=>location.reload()),
        h('small',null,t('To undo: Better Filter → History','Pour annuler : Better Filter → Historique')));
      if(!tags&&!a.working)return h(R.Fragment,null,row(btn(t('Edit tags','Modifier les étiquettes')+' ('+list.length+')',()=>a.run(async()=>load(byName(await (directory?directory():getTags('id name aliases'))))),'btm-scenes',false,{ref:opener}),a.report),after);
      function prepare(){a.run(async()=>{
        if(mode!=='add'&&!from||mode!=='remove'&&!to)throw Error('missing');
        if(!list.length||mode==='replace'&&from===to)throw Error('invalid');
        const rows=await sceneBatch(list);
        if(current.current!==choice)return;
        const names=new Map(tags.map(x=>[x.id,x.name]));
        const render=values=>values.map(id=>names.get(id)||id).join(', ')||'—';
        const changes=rows.map(s=>{
          const before=ids(s.tags),after=sceneTags(before,mode,mode==='remove'?[from,...extra]:from,mode==='add'?[to,...extra]:to);
          return {...change(s,{tag_ids:before},{tag_ids:after}),from:render(before),to:render(after)};
        });
        a.propose('scene',changes,rows.length);
      });}
      return h('section',{className:'btm btm-scenes-editor',ref:editor},
        tags&&row(h('strong',null,t('Selected scenes','Scènes sélectionnées')+' · '+list.length),
          select(mode,v=>{choose(v);more([]);next('');source('');target('');},[['add',t('Add','Ajouter')],['remove',t('Remove','Retirer')],['replace',t('Replace','Remplacer')]],'Action','btm-action'),
          mode!=='add'&&select(from,source,options(tags,t('Current tag','Étiquette actuelle')),'Source','btm-source'),
          mode!=='remove'&&select(to,target,options(tags,t('New tag','Nouvelle étiquette')),'Destination','btm-target'),
          mode!=='replace'&&(from||to)&&select(another,next,
            options(tags.filter(x=>x.id!==(from||to)&&!added.includes(x.id)),t('+ Another tag','+ Autre étiquette')),t('Additional tags','Étiquettes supplémentaires'),'btm-extra'),
          another&&btn('+',()=>{more(extra);next('');editor.current.querySelector('.btm-extra').focus();},'btm-more',false,{'aria-label':t('Add another tag','Ajouter une autre étiquette')}),
          ...added.map(id=>h('button',{type:'button',key:id,className:'btn btn-secondary btn-sm',onClick:()=>more(added.filter(x=>x!==id))},tags.find(x=>x.id===id)?.name+' ×')),
          btn(t('Preview','Aperçu'),prepare,'btm-preview',a.working),btn(t('Close','Fermer'),()=>{closed.current=true;load(null);a.preview(null);},'btm-close',a.working)),
        a.report,after);
    }
    function Manager({t,items,view,go}){
      const [tags,setTags]=R.useState([]),[progress,tick]=R.useState(()=>t('Loading…','Chargement…')),[refresh,reload]=R.useState(0);
      const [summary,overview]=R.useState(null),[query,search]=R.useState(''),[issue,filter]=R.useState('all');
      const [limit,more]=R.useState(40),[rare,threshold]=R.useState(()=>read(localStorage,'rare',3));
      const [selection,mark]=R.useState([]),[action,choose]=R.useState('favorite'),[value,enter]=R.useState('');
      const [subject,focus]=R.useState(''),[stats,measure]=R.useState(null),[comparison,compare]=R.useState(null);
      const [ignored,ignore]=R.useState(()=>stored('ignored')),[skipped,skip]=R.useState([]);
      const [countMap,branch]=R.useState({}),[error,fail]=R.useState(false);
      const [collapsed,fold]=R.useState([]);
      const [sort,order]=R.useState(()=>read(localStorage,'tagSort','name'));
      const [target,dest]=R.useState(''),[drag,dragging]=R.useState('');
      const actions=useActions(t,rows=>{
        mark([]);compare(null);measure(null);
        if(!rows){branch({});return reload(x=>x+1);}
        const edited=new Map(rows.map(x=>[x.id,x]));
        setTags(old=>byName(old.map(x=>({...x,...edited.get(x.id)}))));
      });
      const {run,propose,report,working,plan}=actions;
      const fr=french();
      const names={overview:t('Overview','Vue d’ensemble'),tags:t('Tags','Étiquettes'),clean:t('Cleanup','Nettoyage'),
        duplicates:t('Duplicates','Doublons'),tree:t('Hierarchy','Hiérarchie'),stats:t('Statistics','Statistiques'),history:t('History','Historique')};
      R.useEffect(()=>{
        let live=true;fail(false);tick(t('Loading…','Chargement…'));
        (async()=>{
          const result=await getTags(fields,(n,total)=>{if(live)tick(n+' / '+total);return live;});
          if(!live)return;
          setTags(result);tick('');
          const d=await request('query BTOverview{all:findScenes(filter:{per_page:1}){count} empty:findScenes(filter:{per_page:1},scene_filter:{is_missing:"tags"}){count}}');
          if(live)overview({all:d.all.count,empty:d.empty.count});
        })().catch(()=>{if(live){fail(true);tick('');}});
        return ()=>{live=false;};
      },[refresh]);
      R.useEffect(()=>{more(40);},[issue,query,view]);
      const compared=R.useRef(),wanted=R.useRef(''),root=R.useRef(),asked=R.useRef(),dropped=R.useRef(),toStats=R.useRef(false);
      R.useEffect(()=>{compared.current?.focus();},[comparison]);
      const focusOn=el=>(el?.isConnected?el:root.current.querySelector('input.text-input'))?.focus();
      // The pair that was under the keyboard is gone: go on with the one that took its place.
      R.useEffect(()=>{
        if(!dropped.current)return;
        const {cls,at}=dropped.current,buttons=root.current.querySelectorAll('.'+cls);
        dropped.current=null;focusOn(buttons[Math.min(at,buttons.length-1)]);
      },[skipped,ignored]);
      R.useEffect(()=>{
        if(view==='stats'&&toStats.current){toStats.current=false;root.current.querySelector('.btm-subject')?.focus();}
      },[view]);
      const map=R.useMemo(()=>new Map(tags.map(x=>[x.id,x])),[tags]);
      const graph=R.useMemo(()=>treeFlags(tags),[tags]);
      const pairs=R.useMemo(()=>duplicatePairs(tags),[tags]);
      const conflicts=R.useMemo(()=>new Set(pairs.filter(p=>p.reason==='alias').flatMap(p=>[p.a.id,p.b.id])),[pairs]);
      const issues={
        all:[t('All tags','Toutes'),()=>true],favorite:[t('Favorites','Favoris'),x=>x.favorite],
        unused:[t('Unused','Inutilisées'),unused],rare:[t('Fewer scenes than ','Moins de scènes que ')+rare,x=>x.scene_count<rare],
        image:[t('No image','Sans image'),x=>!x.image_path||x.image_path.includes('default=true')],
        description:[t('No description','Sans description'),x=>!x.description?.trim()],aliases:[t('No aliases','Sans alias'),x=>!x.aliases.length],
        orphan:[t('No parent','Sans parent'),x=>!x.parents.length],alias:[t('Alias conflicts','Conflits d’alias'),x=>conflicts.has(x.id)],
        odd:[t('Suspicious names','Noms suspects'),x=>x.name.trim()!==x.name||/\s{2,}|https?:|www\.|[<>\u0000-\u001f]/i.test(x.name)],
        number:[t('Numeric names','Noms numériques'),x=>/^\d+$/.test(x.name)],long:[t('Long names (>60)','Noms longs (>60)'),x=>x.name.length>60],
        cycle:[t('Cycles','Cycles'),graph.cycle],redundant:[t('Redundant parents','Parents redondants'),graph.redundant]
      };
      const modes=[['favorite',t('Favorite','Favori')],['unfavorite',t('Unfavorite','Retirer des favoris')],['rename',t('Rename','Renommer')],
        ['alias',t('Add alias','Ajouter un alias')],['description','Description'],['parent',t('Add parent','Ajouter un parent')],
        ['detach',t('Remove parent','Retirer un parent')],['merge',t('Merge selected','Fusionner la sélection')],['delete',t('Delete unused','Supprimer les inutilisées')]];
      const found=x=>[x.name,...x.aliases].some(s=>norm(s).includes(norm(query)));
      const filtered=tags.filter(x=>found(x)&&issues[issue][1](x));
      if(sort==='count')filtered.sort((a,b)=>b.scene_count-a.scene_count);
      if(sort==='new')filtered.sort((a,b)=>b.created_at.localeCompare(a.created_at));
      const nothing=list=>empty(t('No results','Aucun résultat'),list);
      const tagName=id=>map.get(id)?.name||'#'+id;
      function pickView(name,filterKey='all'){
        if(working||plan)return;
        go(name);filter(filterKey);search('');mark([]);compare(null);enter('');dest('');actions.say('');
      }
      function showStats(x){
        if(plan||working&&!wanted.current)return;
        pickView('stats');focus(x.id);measure(null);wanted.current=x.id;
        // A tag chosen while another one loads takes its place.
        run(async()=>{
          try{for(let id;id!==wanted.current;){
            id=wanted.current;
            const data=aggregate(await scenesFor(id,true),id);
            if(id===wanted.current)measure(data);
          }}finally{wanted.current='';}
        });
      }
      const sceneCount=n=>n+' '+(n===1?t('scene','scène'):t('scenes','scènes'));
      const scenesLink=x=>h('a',{className:'btn btn-sm btn-secondary btm-open',
        onClick:e=>{if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.button===0){write(sessionStorage,'size',null);write(sessionStorage,'period',null);}},
        href:base+window.PluginApi.utils.NavUtils.makeTagScenesUrl(x),'aria-label':sceneCount(x.scene_count)+' · '+x.name},sceneCount(x.scene_count));
      function tagRow(x,checkbox=false){
        return h('div',{className:'btm-line',key:x.id},
          checkbox&&h('input',{type:'checkbox','aria-label':x.name,checked:selection.includes(x.id),onChange:e=>mark(e.target.checked?[...selection,x.id]:selection.filter(id=>id!==x.id))}),
          btn(x.favorite?'★':'☆',()=>prepare([x.id],x.favorite?'unfavorite':'favorite'),'btm-star',working,{'aria-label':t('Favorite ','Favori ')+x.name,'aria-pressed':x.favorite}),
          h('a',{className:'btm-name',href:base+'/tags/'+x.id},x.name),
          x.aliases.length>0&&h('small',null,x.aliases.join(' · ')),
          scenesLink(x),btn(t('Stats','Stats'),()=>{toStats.current=true;showStats(x);},'btm-stats',working,{'aria-label':'Stats '+x.name}));
      }
      function prepare(list,mode,param=value){
        run(async()=>{
          if(!list.length)throw Error('invalid');
          if(mode==='merge'){
            if(list.length<2)throw Error('invalid');
            if(!list.includes(param))throw Error('missing');
            const destination=await tagById(param),sources=[];
            const links={},all=new Set();
            const blocked=list.filter(id=>id!==param&&(linked(map.get(id))||refs(id).length)).map(tagName);
            if(blocked.length)throw unsafe(blocked);
            for(const id of list){
              const tag=id===param?destination:await tagById(id);
              if(!same(snapshot(tag),snapshot(map.get(id))))throw Error('stale');
              if(id!==param)sources.push(tag);
              links[id]=ids(await scenesFor(id));
              links[id].forEach(scene=>all.add(scene));
            }
            const [first,...extra]=sources;
            return propose('merge',[{...change(first,{},{}),extra,target:param,guard:snapshot(first),destGuard:snapshot(destination),
              summary:sources.map(x=>x.name).join(' + ')+' → '+destination.name,backup:{sources,destination,links}}],
              1,sceneCount(all.size)+t(' after merging. Destination image and custom fields take priority.',
                ' après fusion. Image et champs personnalisés de la cible prioritaires.'));
          }
          if(['parent','detach','rename','alias'].includes(mode)&&!param.trim())throw Error('missing');
          if(['rename','alias'].includes(mode)&&list.length>1&&!param.includes('{name}'))throw Error('format');
          const changes=[],refused=[],clashes=new Set(),names=new Map(),taken=nameIndex(['rename','alias'].includes(mode)?tags:[]);
          for(const id of list){
            const x=map.get(id);
            if(!x)throw Error('stale');
            const before=state(x),v=param.trim();
            // Two selected tags that get the same name are both listed. A name taken as an alias comes with its tag.
            const free=(name,own)=>{
              if(!name)throw Error('invalid');
              const k=norm(name),owner=taken(name,own);
              if(names.has(k))clashes.add(names.get(k)).add(name);
              else if(owner)clashes.add(norm(tagName(owner))===k?tagName(owner):name+' ('+tagName(owner)+')');
              else names.set(k,name);
            };
            let patch;
            if(mode==='delete'){
              if(!bare(x)||refs(id).length){refused.push(x.name);continue;}
              const tag=await tagById(id);
              if(!same(snapshot(tag),snapshot(x)))throw Error('stale');
              changes.push({...change(x,{},{}),guard:snapshot(x),backup:tag,summary:t('Delete permanently','Supprimer définitivement')});
              continue;
            }
            if(mode==='favorite'||mode==='unfavorite')patch={favorite:mode==='favorite'};
            else if(mode==='parent'||mode==='detach'){
              if(!map.has(v)||mode==='parent'&&(v===id||graph.all.get(v).has(id)))throw unsafe([x.name]);
              patch={parent_ids:mode==='parent'?sorted([...before.parent_ids,v]):before.parent_ids.filter(p=>p!==v)};
            }else if(mode==='rename'){
              const name=v.split('{name}').join(x.name).trim();
              free(name,id);patch={name};
            }else if(mode==='alias'){
              const alias=v.split('{name}').join(x.name).trim();
              free(alias);patch={aliases:sorted([...before.aliases,alias])};
            }else if(mode==='description')patch={description:v};
            else throw Error('invalid');
            const old=pick(before,Object.keys(patch));
            changes.push({...change(x,old,patch),from:listed(old,tagName),to:listed(patch,tagName)});
          }
          if(clashes.size)throw Object.assign(Error('taken'),{names:[...clashes]});
          if(refused.length&&!changes.length)throw unsafe(refused);
          propose(mode==='delete'?'delete':'tag',changes,list.length,refused.length?
            t('Skipped, still linked or used by a saved rule: ','Ignorées, encore liées ou utilisées par une règle enregistrée : ')+brief(refused):modes.find(m=>m[0]===mode)[1]);
        });
      }
      function inspect(a,b,opener){
        if(!a||!b||a.id===b.id)return;
        if(opener)asked.current=opener;
        run(async()=>{
          const left=await tagById(a.id),right=await tagById(b.id);
          const one=ids(await scenesFor(a.id)),two=ids(await scenesFor(b.id));
          const union=unique([...one,...two]).length;
          compare({left,right,one,two,union,common:one.length+two.length-union,refs:refs(a.id)});
        });
      }
      function merge(){
        const {left,right,one,two}=comparison;
        if(left.parents.length||left.children.length||refs(left.id).length)return actions.say(t('Resolve links first','Résous les liens avant la fusion'));
        propose('merge',[{...change(left,{},{}),target:right.id,guard:snapshot(left),destGuard:snapshot(right),
          summary:left.name+' → '+right.name,backup:{left,right,one,two}}],1,
          t('The source disappears. Stash transfers names and aliases. The destination keeps its image and custom fields.',
            'La source disparaît. Stash transfère les noms et alias. La cible conserve son image et ses champs personnalisés.'));
      }
      function comparisonBox(){
        if(!comparison)return null;
        const {left,right,union,common,refs:links}=comparison;
        const blocked=left.parents.length||left.children.length||links.length;
        const labels={scene:t('Scenes','Scènes'),scene_marker:t('Markers','Marqueurs'),image:'Images',gallery:t('Galleries','Galeries'),performer:'Performers',studio:'Studios',group:t('Groups','Groupes')};
        const related=list=>ids(list).map(tagName).join(', ')||'—';
        return h('div',{className:'btm-box',ref:compared,tabIndex:-1,role:'group','aria-label':t('Compare','Comparer')},h('h5',{'aria-level':3},left.name+' → '+right.name),
          ...[left,right].map(x=>h('p',{key:x.id},[x.name,...x.aliases].join(' · '),
            h('br'),counts.map(k=>labels[k]+' '+x[k+'_count']).join(' · '),h('br'),
            t('Parents: ','Parents : ')+related(x.parents)+' · '+t('Children: ','Enfants : ')+related(x.children))),
          h('p',null,common+(common===1?t(' shared scene · ',' scène commune · '):t(' shared scenes · ',' scènes communes · '))+union+t(' after merge',' après fusion')),
          !!blocked&&h('p',{className:'text-warning'},t('Detach source hierarchy or update local rules first. ','Détache la hiérarchie source ou corrige les règles locales. ')+links.join(', ')),
          row(btn(t('Reverse','Inverser'),()=>inspect(right,left),'',working),
            btn(t('Review merge','Préparer la fusion'),merge,'btm-merge',!!blocked||working),
            btn(t('Close','Fermer'),()=>{compare(null);focusOn(asked.current);},'btm-close')));
      }
      function table(){
        const chosen=tags.filter(x=>selection.includes(x.id));
        const list=chosen.length?chosen:filtered;
        return panel(row(textBox(query,v=>{search(v);mark([]);compare(null);},t('Name or alias','Nom ou alias'),'btm-search'),
          select(issue,v=>{filter(v);mark([]);},Object.entries(issues).map(([k,[label,fn]])=>[k,label+' ('+tags.filter(fn).length+')']),t('Filter','Filtre'),'btm-filter'),
          issue==='rare'&&h('input',{type:'number',min:1,value:rare,className:'form-control form-control-sm text-input','aria-label':t('Fewer scenes than','Moins de scènes que'),onChange:e=>{const n=Math.max(1,Number(e.target.value));threshold(n);write(localStorage,'rare',n);}}),
          select(sort,v=>{order(v);write(localStorage,'tagSort',v);},[['name','A–Z'],['count',t('Most used','Plus utilisées')],['new',t('Newest','Récentes')]],t('Sort','Tri')),
          btn(t('Select results','Sélectionner les résultats'),()=>mark(filtered.map(x=>x.id))),
          btn(t('Clear','Effacer'),()=>mark([])),btn('CSV',()=>exportTags(list)),btn('JSON',()=>download('tags',list))),
          row(h('strong',null,selection.length+' / '+filtered.length),
            select(action,v=>{choose(v);enter('');},modes,'Action','btm-action'),
            action==='merge'?select(value,enter,options(chosen,t('Keep tag','Étiquette à garder')),'Destination','btm-param'):
            ['parent','detach'].includes(action)?select(value,enter,options(tags,'Parent'),'Parent','btm-param'):
              ['alias','rename','description'].includes(action)&&textBox(value,enter,action==='description'?'Description':t('Value or prefix {name}','Valeur ou préfixe {name}'),'btm-param'),
            btn(t('Preview','Aperçu'),()=>prepare(selection,action),'btm-preview',!selection.length||working),
            chosen.length===2&&btn(t('Compare / merge','Comparer / fusionner'),e=>inspect(...chosen,e.currentTarget),'btm-compare',working),
            h('a',{href:base+'/tags/new',className:'btn btn-sm btn-secondary'},t('New tag','Nouvelle étiquette'))),
          action==='delete'&&h('small',null,t('Only unattached tags without hierarchy or local references.','Uniquement sans association, hiérarchie ou référence locale.')),
          comparisonBox(),nothing(filtered),...filtered.slice(0,limit).map(x=>tagRow(x,true)),loadMore(filtered));
      }
      function loadMore(list){
        return list.length>limit&&btn(t('Show more','Afficher plus')+' ('+(list.length-limit)+')',()=>more(limit+40));
      }
      function duplicates(){
        const reasons={spelling:t('Case, accents or punctuation','Casse, accents ou ponctuation'),plural:t('Possible plural','Pluriel possible'),
          alias:t('Alias overlap','Alias commun'),variant:t('Known variant or translation','Variante ou traduction connue')};
        const list=pairs.filter(p=>!ignored.includes(p.key)&&!skipped.includes(p.key)&&(found(p.a)||found(p.b)));
        const drop=(cls,at,fn)=>{dropped.current={cls,at};fn();};
        return panel(row(textBox(query,search,t('Search','Chercher')),h('strong',null,list.length+' '+(list.length===1?t('possible pair','paire possible'):t('possible pairs','paires possibles'))),
          btn(t('Reset ignored','Réafficher les paires ignorées'),()=>{skip([]);ignore([]);write(localStorage,'ignored',[]);})),
          h('small',null,t('Heuristic scores, not probabilities. Only merge after reviewing the pair.','Scores indicatifs. Vérifie chaque paire avant de fusionner.')),
          comparisonBox(),nothing(list),...list.slice(0,limit).map((p,at)=>{
            const button=(label,fn,cls,disabled)=>btn(label,fn,cls,disabled,{'aria-label':label+' '+p.a.name+t(' and ',' et ')+p.b.name});
            return h('div',{key:p.key,className:'btm-line'},
              h('strong',null,p.score+' / 100'),h('span',null,p.a.name+' ↔ '+p.b.name),h('small',null,reasons[p.reason]),
              button(t('Compare','Comparer'),e=>inspect(p.a,p.b,e.currentTarget),'btm-compare',working),
              button(t('Ignore','Ignorer'),()=>drop('btm-ignore',at,()=>skip([...skipped,p.key])),'btm-ignore'),
              button(t('Hide permanently','Ne plus proposer'),()=>drop('btm-hide',at,()=>{const next=unique([...stored('ignored'),p.key]);write(localStorage,'ignored',next);ignore(next);}),'btm-hide'));
          }),loadMore(list));
      }
      function tree(){
        const visible=[],visited=new Set();
        function walk(x,level){
          if(!x||visited.has(x.id))return;
          visited.add(x.id);visible.push({x,level});
          if(!collapsed.includes(x.id))for(const child of x.children)walk(map.get(child.id),level+1);
        }
        if(query)tags.filter(found).forEach(x=>{visited.add(x.id);visible.push({x,level:0});});
        else{
          tags.filter(x=>!x.parents.length).forEach(x=>walk(x,0));
          tags.filter(graph.cycle).forEach(x=>walk(x,0));
        }
        return panel(row(textBox(query,search,t('Search hierarchy','Chercher dans l’arbre')),
          select(target,dest,options(tags,t('Parent for selection','Parent de la sélection')),'Parent'),
          btn(t('Add parent','Ajouter un parent'),()=>prepare(selection,'parent',target),'',!selection.length||!target),
          btn(t('Remove parent','Retirer un parent'),()=>prepare(selection,'detach',target),'',!selection.length||!target)),
          h('small',null,t('Drop onto a parent to add a link. Other parents are preserved. Each tag appears once. Click Σ to count the branch.',
            'Dépose sur un parent pour ajouter un lien. Les autres parents sont conservés. Chaque étiquette apparaît une fois. Clique sur Σ pour compter la branche.')),
          nothing(visible),...visible.slice(0,limit).map(({x,level})=>h('div',{key:x.id,className:'btm-line',draggable:true,
            style:{paddingLeft:Math.min(level,6)+'rem'},onDragStart:e=>{dragging(x.id);e.dataTransfer.setData('text/plain',x.id);},
            onDragEnd:()=>dragging(''),onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();if(drag)prepare([drag],'parent',x.id);dragging('');}},
            h('input',{type:'checkbox',checked:selection.includes(x.id),'aria-label':x.name,onChange:e=>mark(e.target.checked?[...selection,x.id]:selection.filter(id=>id!==x.id))}),
            x.children.length?btn(collapsed.includes(x.id)?'▸':'▾',()=>fold(collapsed.includes(x.id)?collapsed.filter(id=>id!==x.id):[...collapsed,x.id]),'',false,
              {'aria-label':t('Children of ','Enfants de ')+x.name,'aria-expanded':!collapsed.includes(x.id)}):'·',
            h('strong',{className:'btm-name'},x.name),x.parents.length>0&&h('small',null,ids(x.parents).map(tagName).join(', ')),
            (graph.cycle(x)||graph.redundant(x))&&h('span',{className:'text-warning'},graph.cycle(x)?issues.cycle[0]:issues.redundant[0]),
            scenesLink(x),btn('Σ '+(countMap[x.id]??'…'),()=>run(async()=>branch({...countMap,[x.id]:await branchCount(x.id)})),'',working,
              {'aria-label':t('Count branch ','Compter la branche ')+x.name+(x.id in countMap?' : '+countMap[x.id]:'')}))),loadMore(visible));
      }
      function statistics(){
        const x=map.get(subject);
        return panel(row(select(subject,v=>v&&showStats(map.get(v)),options(tags,t('Choose a tag','Choisir une étiquette')),t('Statistics','Statistiques'),'btm-subject'),
          x&&scenesLink(x),x&&btn(t('Refresh','Actualiser'),()=>showStats(x),'',working)),
          x&&h('p',null,[x.name,...x.aliases].join(' · ')),
          stats&&h(R.Fragment,null,h('div',{className:'btm-numbers'},
            counter(stats.count,t('Scenes','Scènes')),counter(librarySize(stats.bytes,fr)+(stats.missing?' + ?':''),t('Known size','Taille connue')),
            counter((stats.seconds/3600).toLocaleString(fr?'fr':'en',{minimumFractionDigits:2,maximumFractionDigits:2})+' h',t('Duration','Durée')),counter(stats.studios,'Studios'),counter(stats.people,'Performers'),
            counter(stats.count?Math.round(stats.played*100/stats.count)+' %':'—',t('Played','Regardées'))),
            ...[[t('Files by resolution','Fichiers par résolution'),Object.entries(stats.quality)],
              [t('Frequently paired tags','Étiquettes associées'),stats.related],
              [t('Scenes added by month','Ajouts par mois'),Object.entries(stats.months).sort().reverse()]].map(([label,rows])=>
                h('section',{key:label},h('h5',{'aria-level':3},label),...rows.map(([key,n])=>h('div',{key,className:'btm-bar'},
                  h('span',null,key),h('progress',{'aria-hidden':true,value:n,max:Math.max(1,...rows.map(r=>r[1]))}),n))))));
      }
      function history(){
        const list=readHistory();
        return panel(row(h('strong',null,t('Last 20 operations on this browser','20 dernières opérations sur ce navigateur')),btn('JSON',()=>download('history',list))),
          empty(t('No operation yet','Aucune opération pour le moment'),list),...list.map(op=>{
            const back=undone(list,op),done=op.changes.filter(c=>c.done),date=new Date(op.at).toLocaleString(fr?'fr':'en');
            // Merges and deletions carry a long warning instead of the name of the edit.
            const detail=['tag','scene'].includes(op.kind)&&typeof op.detail==='string'&&op.detail;
            const restorable=done.some(c=>!back.has(c.id));
            return h('div',{className:'btm-line',key:op.key},h('span',null,date+' · '+kindName(t,op.kind)+' · '+
              op.changes.filter(x=>x.applied).length+' / '+op.changes.length+(detail?' · '+detail:'')),
              btn('JSON',()=>download('backup-'+op.at,op),'',false,{'aria-label':'JSON '+date}),
              restorable?btn(t('Review restore','Préparer la restauration'),()=>actions.restore(op,tagName),'btm-restore',working,
                {'aria-label':t('Review restore ','Préparer la restauration ')+date}):
              h('small',null,done.length?t('Restored','Restaurée'):t('No automatic restore','Sans restauration automatique')));
          }));
      }
      function dashboard(){
        const newest=[...tags].sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,6);
        const top=[...tags].sort((a,b)=>b.scene_count-a.scene_count).slice(0,6);
        return h(R.Fragment,null,
          h('div',{className:'btm-numbers'},
            counter(tags.length,names.tags),counter(tags.filter(unused).length,issues.unused[0]),counter(pairs.length,t('Possible duplicates','Doublons possibles')),
            counter(summary?summary.all-summary.empty:'…',t('Tagged scenes','Scènes étiquetées')),
            counter(summary?.empty??'…',t('Without tags','Sans étiquette')),
            counter(summary?.all?((summary.all-summary.empty)*100/summary.all).toLocaleString(fr?'fr':'en',{maximumFractionDigits:1})+' %':'—',t('Coverage','Couverture'))),
          panel(h('h5',{'aria-level':3},t('Review','À vérifier')),row(...['alias','cycle','redundant','odd','orphan'].map(k=>
            h('button',{type:'button',key:k,className:'btn btn-secondary btn-sm',onClick:()=>pickView('clean',k)},issues[k][0]+' · '+tags.filter(issues[k][1]).length)))),
          h('div',{className:'btm-columns'},panel(h('h5',{'aria-level':3},t('Most used','Plus utilisées')),...top.map(x=>tagRow(x))),
            panel(h('h5',{'aria-level':3},t('Recently added','Ajoutées récemment')),...newest.map(x=>tagRow(x)))),
          panel(h('h5',{'aria-level':3},t('Favorites','Favoris')),
            !tags.some(x=>x.favorite)&&!items.some(x=>x.star)&&h('small',null,t('Use a star to pin tags or collections here.','Utilise une étoile pour épingler des étiquettes ou des collections ici.')),
            ...tags.filter(x=>x.favorite).slice(0,10).map(x=>tagRow(x)),
            row(...items.filter(x=>x.star).map(x=>h('button',{type:'button',className:'btn btn-sm btn-secondary',key:x.id,
              onClick:()=>{if(write(sessionStorage,'pending',x.id))location.assign(base+'/scenes');}},x.name)))));
      }
      return h('section',{className:'btm',ref:root},
        row(...Object.entries(names).map(([key,label])=>h('button',{key,type:'button',className:'btn btn-sm btm-'+key+' '+(view===key?'btn-primary':'btn-secondary'),
          'aria-pressed':view===key,disabled:working||!!plan,onClick:()=>pickView(key,key==='clean'?'unused':'all')},label)),
          btn(t('Refresh','Actualiser'),()=>{measure(null);compare(null);mark([]);reload(n=>n+1);},'',working||!!plan)),
        error&&h('p',{role:'alert'},tags.length?t('Some counts unavailable. Refresh to retry.','Certains compteurs sont indisponibles. Actualise pour réessayer.'):
          t('Tags could not be loaded. Refresh to retry.','Impossible de charger les étiquettes. Actualise pour réessayer.')),
        report,progress?h('p',{role:'status'},progress):(!error||tags.length>0||view==='history')&&h('fieldset',{disabled:working&&view!=='stats'||!!plan},
          ({overview:dashboard,tags:table,clean:table,duplicates,tree,stats:statistics,history}[view]||dashboard)()));
    }
    return {Manager,SceneEditor};
  };
})();
