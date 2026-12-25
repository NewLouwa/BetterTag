(() => {
  'use strict';
  const units = [1000000,1000000000,1048576,1073741824];
  function bounds({min,max,unit}) {
    function parse(raw, lower) {
      const value = raw.trim().replace(',', '.');
      if (!value) return null;
      if (!/^\d{1,16}(\.\d{1,16})?$/.test(value)) throw Error('number');
      const [whole, fraction=''] = value.split('.');
      const divisor = 10n ** BigInt(fraction.length);
      const n = BigInt(whole+fraction)*BigInt(units[unit]);
      return (n + (lower ? divisor-1n : 0n))/divisor;
    }
    const lo=parse(min,true), hi=parse(max,false);
    if (lo!=null && hi!=null && lo>hi) throw Error('range');
    return lo==null && hi==null ? null : {lo,hi};
  }
  function size(files) {
    if (!files?.length) return null;
    let bytes=0n;
    const seen=new Set();
    for (const file of files) {
      if (file?.id==null || !/^\d+$/.test(String(file.size)) ||
          (typeof file.size==='number' && !Number.isSafeInteger(file.size))) return null;
      if (!seen.has(file.id)) bytes+=BigInt(file.size);
      seen.add(file.id);
    }
    return bytes;
  }
  const defaults={minuteMin:'',minuteMax:'',rateMin:'',rateMax:'',target:'5',unseen:false,gains:false,group:null};
  function estimatedSaving(f,target) {
    if(!(f.duration>0)||size([f])==null) return 0;
    return Math.max(0,Number(f.size)-Math.ceil(f.duration*target*1e6/8));
  }
  const modes={prefer:['Prefer','Préférer'],and:['AND · required','ET · requis'],or:['OR · group A','OU · groupe A'],or2:['OR · group B','OU · groupe B'],except:['EXCEPT','SAUF'],penalty:['Penalty','Pénalité']};
  const positiveTag=s=>!['penalty','except'].includes(s.mode);
  function weights(spec) {
    if(!spec) return null;
    const slots=spec.slots.filter(s=>s.id);
    if(!slots.length) return null;
    if(spec.slots.length>10||slots.some(s=>!Object.hasOwn(modes,s.mode??'prefer')))throw Error('mode');
    if(slots.length>10||new Set(slots.map(s=>s.id)).size!==slots.length) throw Error('duplicate');
    const integer=n=>/^\d{1,3}$/.test(String(n))&&Number(n)<=100;
    if(!integer(spec.threshold)||slots.some(s=>!integer(s.weight))) throw Error('percent');
    const positive=slots.filter(positiveTag);
    const total=positive.length?positive.reduce((n,s)=>n+Number(s.weight),0):100;
    if(!total) throw Error('zero');
    return {...spec,slots,total};
  }
  function makeScorer(spec,tags) {
    const children=new Map(tags.map(t=>[t.id,[]]));
    if(spec.descendants) for(const t of tags) {
      for(const p of t.parents||[]) children.get(p.id)?.push(t.id);
    }
    const rules=spec.slots.map(slot=>{
      if(!children.has(slot.id)) throw Error('missingTag');
      const ids=new Set([slot.id]);
      for(const id of ids) for(const child of children.get(id)||[]) ids.add(child);
      return {ids,mode:slot.mode||'prefer',weight:Number(slot.weight)};
    });
    const baseline=rules.some(positiveTag)?0:100;
    const needA=rules.some(r=>r.mode==='or'),needB=rules.some(r=>r.mode==='or2');
    return ids=>{
      let points=baseline,hitA=false,hitB=false;
      for(const rule of rules) {
        const hit=ids.some(id=>rule.ids.has(id));
        if(rule.mode==='except'){if(hit)return null;continue;}
        if(rule.mode==='penalty'){if(hit)points-=rule.weight;continue;}
        if(!hit&&(spec.all||rule.mode==='and'))return null;
        if(hit){
          points+=rule.weight;
          if(rule.mode==='or')hitA=true;
          if(rule.mode==='or2')hitB=true;
        }
      }
      points=Math.max(0,points);
      if((needA&&!hitA)||(needB&&!hitB)||points*100<Number(spec.threshold)*spec.total) return null;
      return points*100/spec.total;
    };
  }
  function initialTags() {
    return {slots:[60,30,10].map(n=>({id:'',name:'',weight:String(n)})),
      threshold:'0',all:false,descendants:false,order:'DESC'};
  }
  function tagText(value) {
    return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  }
  function smartMatch(row,smart,tracks) {
    if(!smart) return true;
    if(smart.untagged&&row.tagIds?.length!==0) return false;
    if(smart.uhd&&!row.dimensions?.some(f=>Math.max(f.width,f.height)>=3840&&Math.min(f.width,f.height)>=2160)) return false;
    const info=tracks?.items?.[row.id];
    if(smart.multi&&!(info?.audio?.length>=2)) return false;
    const french=code=>/^(fr|fra|fre)([-_]|$)/i.test(code||'');
    if(smart.french&&!row.captions?.some(c=>french(c.language_code))&&!info?.subs?.some(french)) return false;
    return true;
  }
  function monthStart(now=new Date()) {
    return since(now.getDate(),now);
  }
  function due(now,last,minutes,visible,selected) {
    return visible&&!selected&&now-last>=minutes*60000;
  }
  function recipes(t) {
    const recipe=(id,name,values={},date=null,flags={},sort='filesize')=>({
      id,name,draft:{min:'',max:'',unit:1,...values},date,flags,sort,direction:'DESC',native:{},query:''
    });
    return [
      recipe('week',t('Added in the last 7 days','Ajouts des 7 derniers jours'),{},{days:7},{},'created_at'),
      recipe('large',t('Unplayed over 10 GB','Jamais regardées > 10 Go'),{min:'10',exclusive:true,storage:{...defaults,unseen:true}}),
      recipe('month',t('4K+ added this month','4K et plus ce mois-ci'),{},{month:true},{uhd:true},'created_at'),
      recipe('bare',t('Untagged over 2 GB','Sans tags > 2 Go'),{min:'2',exclusive:true},null,{untagged:true}),
      recipe('multi',t('Multiple audio tracks','Plusieurs pistes audio'),{},null,{multi:true}),
      recipe('french',t('French subtitles','Sous-titres français'),{},null,{french:true}),
      recipe('save',t('Potential savings at 5 Mb/s','Gain potentiel à 5 Mb/s'),{storage:{...defaults,gains:true}})
    ];
  }
  const videoFields={
    orientation:['Orientation','Orientation'],ratio:['Aspect ratio','Format d’image'],
    video_codec:['Video codec','Codec vidéo'],audio_codec:['Audio codec','Codec audio'],
    extension:['Extension','Extension'],frame_rate:['FPS','Images/s'],width:['Width (px)','Largeur (px)'],
    height:['Height (px)','Hauteur (px)'],duration:['Duration (min)','Durée (min)'],bit_rate:['Bitrate (Mb/s)','Débit (Mb/s)']
  };
  const orientations={wide:['Landscape','Paysage'],tall:['Portrait','Portrait'],square:['Square','Carré']};
  const operators={and:['AND','ET'],or:['OR','OU'],except:['EXCEPT','SAUF']};
  const numericField=key=>['frame_rate','width','height','duration','bit_rate'].includes(key);
  function codec(value) {
    const key=String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    return ({h264:'avc',avc1:'avc',x264:'avc',h265:'hevc',x265:'hevc',hev1:'hevc',hvc1:'hevc',av01:'av1',vp09:'vp9'})[key]||key;
  }
  function videoRules(spec) {
    if(spec==null)return null;
    if(!Array.isArray(spec)||spec.length>20)throw Error('video');
    if(!spec.length)return null;
    const groups={and:[],or:[],except:[]};
    for(const {op,field,value,cmp} of spec){
      if(!Object.hasOwn(groups,op)||!Object.hasOwn(videoFields,field)||typeof value!=='string')throw Error('video');
      const text=value.trim().toLowerCase().replace(',','.');
      const positive=s=>/^\d{1,9}(\.\d{1,6})?$/.test(s)&&Number(s)>0;
      let match;
      if(numericField(field)){
        if(!positive(text)||!['min','max','eq'].includes(cmp))throw Error('video');
        const n=Number(text)*(field==='duration'?60:field==='bit_rate'?1e6:1);
        match=f=>f[field]>0&&(cmp==='min'?f[field]>=n:cmp==='max'?f[field]<=n:Math.abs(f[field]-n)<(field==='frame_rate'?0.005:0.000001));
      }else if(field==='orientation'){
        if(!Object.hasOwn(orientations,text))throw Error('video');
        match=f=>f.width>0&&f.height>0&&(f.width===f.height?'square':f.width>f.height?'wide':'tall')===text;
      }else if(field==='ratio'){
        const parts=text.split(':');
        if(parts.length>2||!parts.every(positive))throw Error('video');
        const ratio=Number(parts[0])/Number(parts[1]||1);
        match=f=>f.width>0&&f.height>0&&Math.abs(f.width/f.height/ratio-1)<=0.01000001;
      }else if(field==='extension'){
        const suffix=text.replace(/^\./,'');
        if(!/^[a-z0-9]{1,16}$/.test(suffix))throw Error('video');
        match=f=>f.basename?.toLowerCase().endsWith('.'+suffix);
      }else{
        const name=codec(text);
        if(!name)throw Error('video');
        match=f=>codec(f[field])===name;
      }
      groups[op].push(match);
    }
    return files=>{
      const list=files||[];
      if(groups.except.some(test=>list.some(test)))return false;
      if(!groups.and.length&&!groups.or.length)return true;
      return list.some(file=>groups.and.every(test=>test(file))&&(!groups.or.length||groups.or.some(test=>test(file))));
    };
  }
  const logicFields={size:['Size (GB)','Taille (Go)'],tag:['Tag','Étiquette'],studio:['Studio','Studio'],
    performer:['Performer','Artiste'],watched:['Playback','Lecture'],...videoFields};
  function compileLogic(root) {
    if(root==null)return null;
    const refs=new Set();
    let nodes=0;
    function build(node,key,depth,enabled=true){
      if(!node||typeof node!=='object'||++nodes>80||depth>6||
          (node.off!=null&&typeof node.off!=='boolean'))throw Error('logic');
      const live=enabled&&!node.off;
      if(Array.isArray(node.children)){
        if(depth===6||!Object.hasOwn(operators,node.op))throw Error('logic');
        const tests=node.children.map((n,i)=>build(n,key+'.'+i,depth+1,live)).filter(Boolean);
        if(!tests.length)return null;
        if(node.op==='and'){
          const positive=new Set(),negative=new Set();
          let lo=null,hi=null;
          for(const child of node.children){
            if(child.off)continue;
            const signature=n=>JSON.stringify([n.field,n.value,n.field==='size'||numericField(n.field)?n.cmp:null]);
            if(child.op==='except')for(const n of child.children)if(!n.off&&!n.children)negative.add(signature(n));
            if(child.children)continue;
            positive.add(signature(child));
            if(child.field==='size'){
              const b=sizeRule(child);
              if(b.lo!=null&&(lo==null||lo<b.lo))lo=b.lo;
              if(b.hi!=null&&(hi==null||hi>b.hi))hi=b.hi;
            }
          }
          if((lo!=null&&hi!=null&&lo>hi)||[...positive].some(k=>negative.has(k))||
            ['yes','no'].every(value=>positive.has(JSON.stringify(['watched',value,null]))))throw Error('conflict');
        }
        return (r,counts)=>{
          let hits=0;
          for(const test of tests){
            const ok=test(r,counts);
            if(ok)hits++;
            if(!counts&&(node.op==='and'?!ok:ok))break;
          }
          const pass=node.op==='and'?hits===tests.length:node.op==='or'?hits>0:hits===0;
          if(counts)counts[key]=(counts[key]||0)+Number(pass);
          return pass;
        };
      }
      const {field,value}=node;
      if(!depth||node.op!=null||node.children!=null||!Object.hasOwn(logicFields,field)||typeof value!=='string'||value.length>160)throw Error('logic');
      if(!live)return null;
      const text=value.trim().toLowerCase();
      if(!text)throw Error('logic');
      if(field==='tag'){refs.add(value);return r=>r.tagIds?.includes(value);}
      if(field==='studio')return r=>r.studio?.name?.toLowerCase()===text;
      if(field==='performer')return r=>r.performers?.some(p=>p.name.toLowerCase()===text);
      if(field==='watched'){
        if(!['yes','no'].includes(value))throw Error('logic');
        return r=>r.unseen===(value==='no');
      }
      if(field==='size'){
        const {lo,hi}=sizeRule(node);
        return r=>r.bytes!=null&&(lo==null||r.bytes>=lo)&&(hi==null||r.bytes<=hi);
      }
      const match=videoRules([{...node,op:'and'}]);
      return r=>match(r.dimensions);
    }
    function sizeRule({value,cmp}){
      if(!['min','max','eq'].includes(cmp))throw Error('logic');
      return bounds({unit:1,min:cmp==='max'?'':value,max:cmp==='min'?'':value});
    }
    const match=build(root,'g',0);
    return match?{match,refs}:null;
  }
  // Partial Stash dates (YYYY or YYYY-MM) start on the first day, as in Stash.
  function ageAt(birthdate,date) {
    const parse=s=>/^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(s||'')?.slice(1).map(n=>Number(n||1));
    const born=parse(birthdate),then=parse(date);
    if(!born||!then) return null;
    const before=then[1]<born[1]||(then[1]===born[1]&&then[2]<born[2]);
    return then[0]-born[0]-Number(before);
  }
  function sceneAges(scene) {
    const date=scene.production_date||scene.date;
    return (scene.performers||[]).map(p=>ageAt(p.birthdate,date)).filter(n=>n!=null);
  }
  const adult=18;
  function ageRange(spec) {
    const parse=raw=>{
      const text=String(raw??'').trim();
      if(!text) return null;
      if(!/^\d{1,3}$/.test(text)||Number(text)<adult) throw Error('age');
      return Number(text);
    };
    const lo=parse(spec?.min),hi=parse(spec?.max);
    if(lo==null&&hi==null) return null;
    if(lo!=null&&hi!=null&&lo>hi) throw Error('range');
    return {lo:lo??adult,hi};
  }
  function storageOptions(draft) {
    const age=ageRange(draft.age);
    const tags=weights(draft.ranking);
    const smart=draft.smart;
    const video=videoRules(draft.video);
    const logic=compileLogic(draft.logic);
    const range=tags||smart||video||logic||age?{lo:null,hi:null,...bounds(draft),tags,smart,video,logic,age}:bounds(draft);
    if(draft.exclusive&&range?.lo!=null) {
      range.lo+=1n;
      if(range.hi!=null&&range.lo>range.hi) throw Error('range');
    }
    if (!draft.storage) return range;
    const raw=draft.storage;
    function decimal(key) {
      const str=raw[key].trim().replace(',','.');
      if (!str) return null;
      if (!/^\d{1,12}(\.\d{1,9})?$/.test(str)) throw Error('number');
      return Number(str);
    }
    const options={...raw};
    for(const field of ['minute','rate']) {
      const lo=decimal(field+'Min'),hi=decimal(field+'Max');
      if(lo!=null && hi!=null && lo>hi) throw Error('range');
      options[field]=[lo,hi];
    }
    options.target=decimal('target');
    if(!(options.target>0)) throw Error('target');
    return {...(range||{lo:null,hi:null}),options};
  }
  function measurements(scene) {
    const files=[...new Map((scene.files||[]).map(f=>[f.id,f])).values()];
    const seconds=files.reduce((n,f)=>n+f.duration,0);
    const valid=files.length>0&&files.every(f=>Number.isFinite(f.duration)&&f.duration>0);
    const bytes=size(files);
    const minute=valid&&bytes!=null?Number(bytes)*60/seconds/1e6:null;
    const rate=valid&&files.every(f=>f.bit_rate>0)?
      files.reduce((n,f)=>n+f.bit_rate*f.duration,0)/seconds/1e6:null;
    const unseen=scene.play_count===0 && !(scene.play_duration>0) && !(scene.resume_time>0);
    return {id:scene.id,files,bytes,minute,rate,unseen,studio:scene.studio,performers:scene.performers||[]};
  }
  function storageMatch(row,o) {
    const within=(value,[lo,hi])=>(lo==null&&hi==null)||
      (value!=null&&(lo==null||value>=lo)&&(hi==null||value<=hi));
    const g=o.group;
    return (!o.unseen||row.unseen)&&(!o.gains||row.files.some(f=>estimatedSaving(f,o.target)>0))&&
      within(row.minute,o.minute)&&within(row.rate,o.rate)&&
      (!g||(g.type==='studio'? (row.studio?.id||'none')===g.id:
        g.id==='none'?!row.performers.length:row.performers.some(p=>p.id===g.id)));
  }
  // A shared file counts once overall and once per associated group.
  function summarize(rows,target) {
    const studios=new Map(),people=new Map(),files=new Map(),unplayed=new Set();
    let unseen=0,known=0,sceneSum=0,missing=0,saving=0,eligible=0;
    function group(map,item,row) {
      const id=item?.id||'none';
      if(!map.has(id)) map.set(id,{id,name:item?.name,count:0,bytes:0,seen:new Set()});
      const entry=map.get(id);
      entry.count++;
      for(const file of row.files) if(!entry.seen.has(file.id)&&size([file])!=null) {
        entry.bytes+=Number(file.size);entry.seen.add(file.id);
      }
    }
    for(const row of rows) {
      if(row.unseen) unseen++;
      if(row.bytes!=null){sceneSum+=Number(row.bytes);known++;}
      group(studios,row.studio,row);
      if(!row.performers.length) group(people,null,row);
      for(const p of row.performers) group(people,p,row);
      for(const f of row.files) {
        if(size([f])==null) continue;
        files.set(f.id,f);
        if(row.unseen) unplayed.add(f.id);
      }
    }
    let total=0,unseenBytes=0;
    for(const f of files.values()) {
      const bytes=Number(f.size);
      total+=bytes;
      if(unplayed.has(f.id)) unseenBytes+=bytes;
      if(!(f.duration>0)){missing++;continue;}
      const diff=estimatedSaving(f,target);
      if(diff>0){eligible++;saving+=diff;}
    }
    const rank=map=>[...map.values()].map(({seen,...item})=>item).sort((a,b)=>b.bytes-a.bytes||b.count-a.count);
    return {count:rows.length,total,average:known?sceneSum/known:null,unknown:rows.length-known,
      unseen,unseenBytes,saving,eligible,missing,target,studios:rank(studios),people:rank(people)};
  }
  function select(rows,{lo,hi,options,tags,smart,video,logic,age},filter,catalog=[],tracks=null,counts=null) {
    if(logic?.refs.size){
      const ids=new Set(catalog.map(t=>t.id));
      for(const id of logic.refs)if(!ids.has(id))throw Error('missingTag');
    }
    const score=tags&&makeScorer(tags,catalog);
    const scores=new Map();
    const result=rows.filter(r=>{
      if(video&&!video(r.dimensions))return false;
      if(!smartMatch(r,smart,tracks)) return false;
      if(age&&!r.ages?.some(n=>n>=age.lo&&(age.hi==null||n<=age.hi))) return false;
      if(score) {
        const value=score(r.tagIds);
        if(value==null) return false;
        scores.set(r.id,value);
      }
      return ((lo==null&&hi==null&&(options||tags||smart||video||logic||age))||
      (r.bytes!=null&&(lo==null||r.bytes>=lo)&&(hi==null||r.bytes<=hi)))&&(!options||storageMatch(r,options))&&
        (!logic||logic.match(r,counts));
    });
    if (filter.sort==='filesize') {
      const sign=filter.direction==='DESC' ? -1 : 1;
      result.sort((a,b)=>{
        if(score&&tags.order!=='native') {
          const difference=scores.get(b.id)-scores.get(a.id);
          if(difference) return difference;
        }
        if(a.bytes===b.bytes) return Number(a.id)-Number(b.id);
        if(a.bytes==null||b.bytes==null) return a.bytes==null?1:-1;
        return a.bytes>b.bytes?sign:-sign;
      });
    }
    const per=filter.per_page??25, start=((filter.page||1)-1)*per;
    const page=per<0?result:result.slice(start,start+per);
    const cards=options||score?Object.fromEntries(page.map(r=>[r.id,{
      score:scores.get(r.id),minute:r.minute,rate:r.rate,
      saving:options?r.files.reduce((sum,f)=>sum+estimatedSaving(f,options.target),0):null}])):null;
    return {...(smart?.id?.startsWith('custom-')?{members:result.map(x=>Number(x.id)),partial:result.some(x=>x.bytes==null)}:{}),cards,count:result.length,filesize:Number(result.reduce((sum,r)=>sum+(r.bytes??0n),0n)),
      ids:page.map(r=>Number(r.id)),
      stats:options?summarize(result,options.target):null,
      unknown:rows.filter(r=>r.bytes==null&&(lo!=null||hi!=null)).length};
  }
  async function collect(read,progress) {
    const rows=[], seen=new Set();
    let count;
    for (let page=1;;page++) {
      const batch=await read(page);
      count??=batch.count;
      if (batch.count!==count || (!batch.scenes.length && rows.length<count)) throw Error('changed');
      for (const scene of batch.scenes) {
        if (seen.has(scene.id)) throw Error('changed');
        seen.add(scene.id);
        const row='play_count' in scene?measurements(scene):{id:scene.id,bytes:size(scene.files)};
        if('production_date' in scene) row.ages=sceneAges(scene);
        if(scene.captions) row.captions=scene.captions;
        if(scene.files?.[0]?.width!==undefined) row.dimensions=scene.files;
        if(scene.tags) row.tagIds=scene.tags.map(t=>t.id);
        rows.push(row);
      }
      progress(rows.length,count);
      if (rows.length===count) return rows;
      if (rows.length>count) throw Error('changed');
    }
  }
  function since(days,now=new Date()) {
    const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()-days+1,12);
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  }
  function dateInput(spec) {
    if(spec.fixed) {
      const [modifier,value,value2]=spec.fixed;
      return {modifier,value,value2:value2||undefined};
    }
    if(spec.month) return {modifier:'GREATER_THAN',value:monthStart()};
    if(spec.days) return {modifier:'GREATER_THAN',value:since(spec.days)};
    // Stash compares ISO timestamps against date strings. Midnight of the
    // following date is an exclusive upper bound for stored timestamps.
    const next=new Date(spec.to+'T12:00:00');
    next.setDate(next.getDate()+1);
    return {modifier:'BETWEEN',value:spec.from,value2:since(1,next)};
  }
  function read(storage,key,fallback) {
    try {return JSON.parse(storage.getItem('betterTag.'+key))??fallback;} catch {return fallback;}
  }
  function write(storage,key,value) {
    try {storage.setItem('betterTag.'+key,JSON.stringify(value));return true;} catch {return false;}
  }
  function restoredSize() {
    const draft=read(sessionStorage,'size',null);
    try {const range=draft&&storageOptions(draft);return range?{draft,range}:null;} catch {return null;}
  }
  function librarySize(bytes,fr) {
    const unit=bytes>=1e12?4:bytes>=1e9?3:bytes>=1e6?2:bytes>=1000?1:0;
    const label=(fr?['o','ko','Mo','Go','To']:['B','kB','MB','GB','TB'])[unit];
    return (bytes/1000**unit).toLocaleString(fr?'fr':'en',{maximumFractionDigits:2})+' '+label;
  }
  if (typeof window==='undefined') {
    module.exports={ageAt,sceneAges,videoRules,librarySize,bounds,size,select,collect,since,dateInput,measurements,summarize,storageOptions,defaults,weights,makeScorer,initialTags,tagText,smartMatch,monthStart,due,recipes};
    return;
  }
  const api=window.PluginApi, R=api.React, h=R.createElement, A=api.libraries.Apollo;
  // Giffy recognizes the native operation name when excluding silent WebM.
  const directoryQuery=A.gql`query BetterTagDirectory($filter:FindFilterType){
    findTags(filter:$filter){count tags{id name aliases parents{id}}}
  }`;
  let directory=null;
  function tagDirectory(client,force=false) {
    if(!force&&directory&&Date.now()-directory.time<60000) return directory.promise;
    const promise=(async()=>{
      const tags=[],seen=new Set();
      for(let page=1;;page++) {
        const {data}=await client.query({query:directoryQuery,fetchPolicy:'no-cache',
          variables:{filter:{sort:'id',direction:'ASC',per_page:500,page}}});
        const batch=data.findTags;
        for(const tag of batch.tags) {
          if(seen.has(tag.id)) throw Error('changed');
          tags.push(tag);seen.add(tag.id);
        }
        if(tags.length===batch.count) return tags;
        if(!batch.tags.length||tags.length>batch.count) throw Error('changed');
      }
    })();
    directory={promise,time:Date.now()};
    promise.catch(()=>{if(directory?.promise===promise) directory=null;});
    return promise;
  }
  // production_date requires Stash 0.32, so only the age filter requests it.
  const minimal=age=>A.gql(`query FindScenes($filter:FindFilterType,$scene_filter:SceneFilterType,$withTags:Boolean!,$dims:Boolean!,$subs:Boolean!,$technical:Boolean!){
    findScenes(filter:$filter,scene_filter:$scene_filter){count scenes{id files{id size duration @include(if:$technical) bit_rate @include(if:$technical) width @include(if:$dims) height @include(if:$dims)
        basename @include(if:$technical) video_codec @include(if:$technical) audio_codec @include(if:$technical) frame_rate @include(if:$technical)}
      captions @include(if:$subs){language_code} tags @include(if:$withTags){id}${age?' date production_date performers{id birthdate}':''}}}
  }`);
  const detailed=age=>A.gql(`query FindScenes($filter:FindFilterType,$scene_filter:SceneFilterType,$withTags:Boolean!,$dims:Boolean!,$subs:Boolean!,$technical:Boolean!){
    findScenes(filter:$filter,scene_filter:$scene_filter){count scenes{
      id tags @include(if:$withTags){id} play_count play_duration resume_time files{id size duration bit_rate width @include(if:$dims) height @include(if:$dims)
        basename @include(if:$technical) video_codec @include(if:$technical) audio_codec @include(if:$technical) frame_rate @include(if:$technical)}
      captions @include(if:$subs){language_code}
      studio{id name} performers{id name${age?' birthdate':''}}${age?' date production_date':''}
    }}
  }`);
  // Only the list's FindScenes observer uses the private cache. All other
  // operations keep the host client, including mutations and configuration.
  function scopedClient(parent,range,cache,report,tracks) {
    const link=new A.ApolloLink(op=>new A.Observable(observer=>{
      const controller=new AbortController(), signal=controller.signal;
      const query=(document,variables)=>parent.query({query:document,variables,
        fetchPolicy:'no-cache',context:{queryDeduplication:false,fetchOptions:{signal}}});
      async function load() {
        const {filter,scene_filter}=op.variables;
        const base={...filter,per_page:500,page:1};
        if (filter.sort==='filesize') Object.assign(base,{sort:'id',direction:'ASC'});
        const withTags=!!(range.tags||range.smart?.untagged||range.logic?.refs.size);
        const technical=!!(range.video||range.logic),details=!!(range.options||range.logic);
        const dims=technical||!!range.smart?.uhd,subs=!!range.smart?.french;
        const catalog=range.tags||range.logic?.refs.size?await tagDirectory(parent):[];
        signal.throwIfAborted();
        const key=JSON.stringify([base,scene_filter,details,withTags,dims,subs,technical,!!range.age]);
        if (cache.key!==key || Date.now()-cache.time>60000) {
          const rows=await collect(async page=>{
            signal.throwIfAborted();
          return (await query((details?detailed:minimal)(!!range.age),{withTags,dims,subs,technical,scene_filter,filter:{...base,page}})).data.findScenes;
          },(n,total)=>{if(!signal.aborted) report({n,total});});
          signal.throwIfAborted();
          Object.assign(cache,{key,rows,time:Date.now()});
        }
        const {ids,count,filesize,unknown,stats,cards,members,partial}=select(cache.rows,range,filter,catalog,tracks);
        let scenes=[];
        if (ids.length) {
          const data=(await query(op.query,{scene_ids:ids})).data.findScenes;
          const byId=new Map(data.scenes.map(s=>[Number(s.id),s]));
          scenes=ids.map(id=>byId.get(id));
          if (scenes.some(s=>!s)) throw Error('changed');
        }
        signal.throwIfAborted();
        if(members) {
          const id=range.smart.id;
          if(!read(localStorage,'seen.'+id,null))write(localStorage,'seen.'+id,members);
          write(localStorage,'result.'+id,{ids:members,count,bytes:filesize,unknown:partial,at:Date.now()});
        }
        report({unknown,count,stats,cards,at:Date.now()});
        return {data:{findScenes:{__typename:'FindScenesResultType',count,filesize,duration:null,scenes}}};
      }
      load().catch(err=>{
        if (err.message!=='changed'||signal.aborted) throw err;
        cache.key=null;
        return load();
      }).then(result=>{
        if (!signal.aborted) {observer.next(result);observer.complete();}
      }).catch(err=>{
        if (!signal.aborted) {cache.key=null;report({failed:true,missingTag:err.message==='missingTag'});observer.error(err);}
      });
      return ()=>controller.abort();
    }));
    const isolated=new A.ApolloClient({link,cache:new A.InMemoryCache(),connectToDevTools:false});
    const client=Object.create(parent);
    client.watchQuery=options=>{
      const name=options.query.definitions.find(d=>d.kind==='OperationDefinition')?.name?.value;
      if (name!=='FindScenes'||!options.variables?.filter||options.variables.scene_ids)
        return parent.watchQuery(options);
      return isolated.watchQuery({...options,fetchPolicy:'no-cache',nextFetchPolicy:'no-cache'});
    };
    return client;
  }

  const empty={min:'',max:'',unit:1};
  function Storage({draft,set,submit,status,active,fr,t,button}) {
    const o=draft.storage,stats=status.stats;
    const [type,changeType]=R.useState('studio');
    const [search,searchFor]=R.useState('');
    const [limit,show]=R.useState(6);
    const edit=values=>set({...draft,storage:{...o,...values}});
    const apply=values=>submit({...draft,storage:{...o,...values}});
    const field=(id,title)=>h('label',{key:id},title,
      h('input',{className:'form-control form-control-sm',inputMode:'decimal',placeholder:'—',
        'data-field':id,value:o[id],onChange:e=>edit({[id]:e.target.value})}));
    const metric=(label,value,detail)=>h('div',{className:'bt-metric'},h('span',null,label),
      h('strong',null,value),h('small',null,detail));
    function format(n) {
      if(n==null) return '—';
      const i=n>=1e12?3:n>=1e9?2:n>=1e6?1:0;
      return (n/10**(3*i+3)).toLocaleString(fr?'fr':'en',{maximumFractionDigits:2})+' '+
        (fr?['ko','Mo','Go','To']:['kB','MB','GB','TB'])[i];
    }
    const missing=type==='studio'?t('No studio','Sans studio'):t('No performer','Sans interprète');
    const groups=(stats?(type==='studio'?stats.studios:stats.people):[])
      .filter(x=>(x.name||missing).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
    const changed=JSON.stringify(active?.draft)!==JSON.stringify(draft);
    return h('section',{className:'bt-storage','aria-label':t('Storage','Stockage')},
      h('div',{className:'bt-row'},
        h('strong',null,t('Size / minute (MB)','Poids / minute (Mo)')),
        field('minuteMin','Min'),field('minuteMax','Max'),
        h('strong',null,t('File bitrate (Mb/s)','Débit fichier (Mb/s)')),
        field('rateMin','Min'),field('rateMax','Max'),
        field('target',t('Target (Mb/s)','Cible (Mb/s)')),
        h('label',null,h('input',{type:'checkbox',checked:o.unseen,onChange:()=>apply({unseen:!o.unseen})}),
          t('Never played','Jamais regardées')),
        h('label',null,h('input',{type:'checkbox',checked:o.gains,onChange:()=>apply({gains:!o.gains})}),
          t('Positive savings only','Gain positif uniquement')),
        button(t('Large & unplayed ≥ 5 GB','Jamais regardées ≥ 5 Go'),
          ()=>submit({...draft,min:'5',max:'',exclusive:false,unit:1,storage:{...o,unseen:true}})),
        o.group&&button((o.group.name||missing)+' ×',()=>apply({group:null}),true),
        button(t('Calculate','Calculer'),()=>apply({}),true,'bt-calculate'),
        button(t('Clear metrics','Effacer les critères de stockage'),()=>submit({...draft,storage:defaults}))),
      h('small',null,t('Total bitrate including audio. Estimates only. No files are changed.',
        'Débit total, audio compris. Estimation uniquement. Aucun fichier modifié.')),
      changed&&h('strong',null,t(' · Calculate to update results',' · Cliquer sur Calculer pour actualiser')),
      stats&&h(R.Fragment,null,
        h('div',{className:'bt-metrics'},
          metric(t('Unique files','Fichiers distincts'),format(stats.total),stats.count+t(' scenes',' scènes')),
          metric(t('Mean per scene','Moyenne par scène'),format(stats.average),stats.unknown+t(' unknown sizes',' tailles inconnues')),
          metric(t('Never played','Jamais regardées'),format(stats.unseenBytes),stats.unseen+t(' scenes',' scènes')),
          metric(t('Estimated saving','Gain estimé'),format(stats.saving),
            stats.eligible+t(' files at ',' fichiers à ')+String(stats.target).replace('.',fr?',':'.')+' Mb/s')),
        stats.missing>0&&h('small',null,stats.missing+t(' files without duration omitted from savings.',' fichiers sans durée exclus du gain.')),
        h('div',{className:'bt-row'},
          h('strong',null,t('Space by','Espace par')),
          ...[['studio','Studio'],['performer',t('Performer','Interprète')]].map(([key,label])=>
            button(label,()=>{changeType(key);show(6);searchFor('');},type===key)),
          h('input',{type:'search',className:'form-control form-control-sm',placeholder:t('Find a name','Rechercher un nom'),
            value:search,onChange:e=>{searchFor(e.target.value);show(6);}}),
          h('small',null,t('Select a name to filter. Group totals may overlap.',
            'Cliquer sur un nom pour filtrer. Un même fichier peut figurer dans plusieurs groupes.'))),
        h('div',{className:'bt-groups'},groups.slice(0,limit).map(g=>
          h('button',{key:g.id,type:'button',className:'btn btn-secondary btn-sm',
            onClick:()=>apply({group:{type,id:g.id,name:g.name||missing}})},
            h('span',null,g.name||missing),h('small',null,g.count+' · '+format(g.bytes))))),
        groups.length>limit&&button(t('Show more','Afficher plus'),()=>show(limit+12))));
  }
  function TagSlot({slot,index,t,tags,update,share}) {
    const [query,search]=R.useState('');
    const [open,toggle]=R.useState(false);
    const [cursor,focus]=R.useState(0);
    const text=tagText(query);
    const found=R.useMemo(()=>{
      if(!text) return tags.slice(0,12);
      function priority(t) {
        if(t.terms[0]===text) return 0;
        if(t.terms.includes(text)) return 1;
        return t.terms.some(word=>word.startsWith(text))?2:3;
      }
      return tags.filter(tag=>tag.terms.some(word=>word.includes(text)))
        .sort((a,b)=>priority(a)-priority(b)).slice(0,12);
    },[text,tags]);
    R.useEffect(()=>{
      if(open) document.getElementById('bt-choice-'+index+'-'+cursor)?.scrollIntoView({block:'nearest'});
    },[cursor,index,open]);
    const selected=tags.find(tag=>tag.id===slot.id);
    function choose(tag) {
      update({id:tag?.id||'',name:tag?.name||''});
      search('');toggle(false);focus(0);
    }
    function key(e) {
      if(e.key==='Escape') {toggle(false);return;}
      if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Enter') {if(found[cursor]) choose(found[cursor]);return;}
      toggle(true);focus(Math.max(0,Math.min(found.length-1,cursor+(e.key==='ArrowDown'?1:-1))));
    }
    return h('div',{className:'bt-slot'},
      h('strong',null,index+1),
      h('div',{className:'bt-picker'},
        slot.id?h('button',{type:'button',className:'btn btn-secondary btn-sm bt-chosen',
          title:t('Remove tag','Retirer le tag'),onClick:()=>choose(null)},(selected?.name||slot.name)+' ×'):
        h('input',{className:'form-control form-control-sm',type:'search',autoComplete:'off',value:query,
          'aria-label':'Tag '+(index+1),placeholder:t('Tag or alias','Tag ou alias'),role:'combobox',
          'aria-expanded':open,'aria-controls':'bt-results-'+index,
          'aria-activedescendant':open&&found[cursor]?'bt-choice-'+index+'-'+cursor:undefined,
          onFocus:()=>toggle(true),onClick:()=>toggle(true),onBlur:()=>toggle(false),onKeyDown:key,
          onChange:e=>{search(e.target.value);focus(0);toggle(true);}}),
        open&&!slot.id&&h('div',{className:'bt-results',role:'listbox',id:'bt-results-'+index},
          !found.length&&h('small',null,t('No match','Aucun résultat')),
          ...found.map((tag,i)=>h('button',{key:tag.id,type:'button',role:'option','aria-selected':i===cursor,
            id:'bt-choice-'+index+'-'+i,tabIndex:-1,
            onMouseDown:e=>e.preventDefault(),onClick:()=>choose(tag)},tag.name,
            text&&!tagText(tag.name).includes(text)&&h('small',null,' · '+tag.aliases.find(a=>tagText(a).includes(text))))))),
      h('input',{className:'form-control form-control-sm bt-weight',type:'text',inputMode:'numeric',
        'aria-label':t('Weight ','Poids ')+(index+1),maxLength:3,disabled:slot.mode==='except',value:slot.weight,
        onChange:e=>update({weight:e.target.value})}),
      h('small',null,share+' %'));
  }
  function LogicEditor({draft,set,submit,t,button,filter,tracks,warn}){
    const client=A.useApolloClient(),run=R.useRef(null),drag=R.useRef(null);
    const [stats,show]=R.useState(null),[tags,list]=R.useState([]);
    const base=filter.makeFindFilter(),scene_filter=filter.makeFilter();
    const fingerprint=JSON.stringify([draft,base,scene_filter]);
    R.useEffect(()=>{show(null);return ()=>run.current?.abort();},[fingerprint,tracks]);
    const root=draft.logic||{op:'and',children:[]};
    const hasTags=JSON.stringify(root).includes('"field":"tag"');
    R.useEffect(()=>{
      let live=true;
      if(hasTags)tagDirectory(client).then(data=>{
        if(live)list([...data].sort((a,b)=>a.name.localeCompare(b.name)));
      }).catch(()=>{if(live)warn('missingTag');});
      return ()=>{live=false;};
    },[hasTags,client]);
    async function preview(){
      run.current?.abort();
      const controller=run.current=new AbortController(),signal=controller.signal;
      try{
        warn('');show({busy:true});
        const range=storageOptions(draft);
        if(!range?.logic)throw Error('logic');
        const catalog=range.tags||range.logic.refs.size?await tagDirectory(client):[];
        const rows=await collect(async page=>{
          signal.throwIfAborted();
          return (await client.query({query:detailed(!!range.age),fetchPolicy:'no-cache',
            context:{queryDeduplication:false,fetchOptions:{signal}},
            variables:{scene_filter,filter:{...base,sort:'id',direction:'ASC',page,per_page:500},
              withTags:true,dims:true,technical:true,subs:!!range.smart?.french}})).data.findScenes;
        },(n,total)=>{if(!signal.aborted)show({busy:true,n,total});});
        signal.throwIfAborted();
        const counts={};
        const {count}=select(rows,range,base,catalog,tracks,counts);
        show({count,counts});
      }catch(e){if(!signal.aborted){show(null);warn(['number','range','video','logic','conflict','missingTag'].includes(e.message)?e.message:'preview');}}
    }
    function change(next){
      const size=n=>1+(n.children||[]).reduce((s,c)=>s+size(c),0);
      if(size(next)>80){warn('limit');return;}
      warn('');set({...draft,logic:next});
    }
    function choice(options,value,onChange,label,cls){
      return h('select',{value,onChange:e=>onChange(e.target.value),'aria-label':label,className:'form-control form-control-sm '+cls},
        ...Object.entries(options).map(([v,name])=>h('option',{key:v,value:v},t(...name))));
    }
    function render(node,key,replace,siblings,index){
      const edit=patch=>replace({...node,...patch});
      const group=!!node.children;
      const move=from=>{
        const copy=siblings.items.slice();
        copy.splice(index,0,copy.splice(from,1)[0]);siblings.update(copy);
      };
      const controls=siblings&&h('div',{className:'bt-actions'},
        h('span',{draggable:true,onDragStart:e=>{drag.current={key:siblings.key,index};e.dataTransfer.setData('text/plain',key);},
          onDragEnd:()=>{drag.current=null;},title:t('Drag to reorder','Glisser pour déplacer')},'⠿'),
        index>0&&button('↑',()=>move(index-1)),
        index<siblings.items.length-1&&button('↓',()=>move(index+1)),
        button(node.off?t('Enable','Activer'):t('Pause','Suspendre'),()=>edit({off:!node.off})),
        button(t('Copy','Copier'),()=>{const items=siblings.items.slice();items.splice(index+1,0,structuredClone(node));siblings.update(items);}),
        button(t('Remove','Retirer'),()=>siblings.update(siblings.items.filter((_,i)=>i!==index))));
      const props={key,className:(group?'bt-group':'bt-leaf')+(node.off?' bt-paused':''),
        onDragOver:e=>{if(siblings&&drag.current?.key===siblings.key)e.preventDefault();},
        onDrop:e=>{if(siblings&&drag.current?.key===siblings.key){e.preventDefault();e.stopPropagation();move(drag.current.index);drag.current=null;}}};
      if(group){
        const items=node.children,update=children=>edit({children});
        return h('div',props,
          h('div',{className:'bt-row'},
            choice(operators,node.op,op=>edit({op}),t('Group ','Groupe ')+key,'bt-g-op'),
            stats?.counts&&h('strong',null,stats.counts[key]??(node.off?'—':0)),
            button(t('+ Rule','+ Règle'),()=>update([...items,{field:'size',cmp:'min',value:'5'}]),false,'bt-g-rule'),
            key.split('.').length<6&&button(t('+ Group','+ Groupe'),()=>update([...items,{op:'or',children:[]}]),false,'bt-g-add'),
            controls),
          ...items.map((child,i)=>render(child,key+'.'+i,next=>update(items.map((item,j)=>i===j?next:item)),{items,key,update},i)));
      }
      const {field,cmp,value}=node,label=t(...logicFields[field])+' '+key;
      const numeric=field==='size'||numericField(field);
      const opts=field==='orientation'?orientations:field==='watched'?{yes:['Played','Lue'],no:['Unplayed','Non lue']}:null;
      return h('div',props,
        choice(logicFields,field,f=>edit({field:f,value:f==='orientation'?'wide':f==='watched'?'yes':'',cmp:'min'}),t('Field ','Champ ')+key,'bt-g-field'),
        numeric&&choice({min:['≥','≥'],max:['≤','≤'],eq:['=','=']},cmp,v=>edit({cmp:v}),t('Compare ','Comparer ')+key,'bt-g-cmp'),
        field==='tag'?h('select',{className:'form-control form-control-sm bt-g-value',value,'aria-label':label,onChange:e=>edit({value:e.target.value})},
          h('option',{value:''},t('Choose tag','Choisir une étiquette')),
          value&&!tags.some(x=>x.id===value)&&h('option',{value},'#'+value),
          ...tags.map(x=>h('option',{key:x.id,value:x.id},x.name+(x.aliases?.length?' · '+x.aliases.join(', '):'')))):
        opts?choice(opts,value,v=>edit({value:v}),label,'bt-g-value'):
        h('input',{className:'form-control form-control-sm bt-g-value',value,'aria-label':label,maxLength:160,
          inputMode:numeric?'decimal':'text',placeholder:({ratio:'16:9',video_codec:'HEVC',extension:'mkv'})[field]||label,onChange:e=>edit({value:e.target.value})}),controls);
    }
    return h('div',{className:'bt-logic'},
      h('small',null,t('AND matches all, OR any, EXCEPT none. Empty and paused groups are ignored. Each rule checks the whole scene.',
        'ET exige tout, OU au moins un, SAUF aucun. Les groupes vides ou suspendus sont ignorés. Chaque règle porte sur la scène entière.')),
      render(root,'g',change),
      h('div',{className:'bt-row'},
        button(stats?.busy?t('Cancel','Annuler'):t('Preview counts','Prévisualiser'),()=>{if(stats?.busy){run.current.abort();show(null);}else preview();},false,'bt-g-preview'),
        h('strong',{role:'status',className:'bt-g-count'},stats?.busy?(stats.n||0)+' / '+(stats.total??'…'):stats?stats.count+t(' scenes',' scènes'):''),
        button(t('Apply groups','Appliquer les groupes'),()=>submit(draft),true,'bt-g-apply'),
        button(t('Clear groups','Effacer les groupes'),()=>submit({...draft,logic:null}),false,'bt-g-clear')));
  }
  function VideoEditor({draft,set,submit,t,button}) {
    const rows=draft.video||[];
    function change(video){set({...draft,video});}
    function add(op,field='orientation',value='wide'){
      change([...rows,{op,field,cmp:'min',value}]);
    }
    function selectField(options,value,edit,label,cls){
      return h('select',{className:'form-control form-control-sm '+cls,value,'aria-label':label,onChange:e=>edit(e.target.value)},
        ...Object.entries(options).map(([k,v])=>h('option',{key:k,value:k},t(...v))));
    }
    return h('section',{className:'bt-video'},
      h('div',{className:'bt-row'},h('strong',null,t('Video rules','Règles vidéo')),
        h('small',null,t('One file must match all AND rules and at least one OR if present. EXCEPT vetoes the whole scene.',
          'Un même fichier doit respecter tous les ET et au moins un OU si présent. Un SAUF sur un fichier exclut la scène.'))),
      ...rows.map(({op,field,cmp,value},i)=>{
        const edit=patch=>change(rows.map((r,j)=>j===i?{...r,...patch}:r));
        const label=t(...videoFields[field])+' '+(i+1);
        return h('div',{className:'bt-rule',key:i},
          selectField(operators,op,v=>edit({op:v}),t('Logic ','Logique ')+(i+1),'bt-op'),
          selectField(videoFields,field,v=>edit({field:v,value:v==='orientation'?'wide':'',cmp:'min'}),t('Field ','Champ ')+(i+1),'bt-field'),
          numericField(field)&&selectField({min:['≥','≥'],max:['≤','≤'],eq:['=','=']},cmp,v=>edit({cmp:v}),t('Comparison ','Comparaison ')+(i+1),'bt-cmp'),
          field==='orientation'?selectField(orientations,value,v=>edit({value:v}),label,'bt-value'):
          h('input',{className:'form-control form-control-sm bt-value',value,'aria-label':label,maxLength:40,
            inputMode:numericField(field)?'decimal':'text',placeholder:({ratio:'16:9 ±1%',extension:'mkv',video_codec:'HEVC',audio_codec:'AAC'})[field]||'0',
            onChange:e=>edit({value:e.target.value})}),
          h('button',{type:'button',className:'btn btn-sm btn-secondary','aria-label':t('Remove rule ','Retirer la règle ')+(i+1),
            onClick:()=>change(rows.filter((_,j)=>j!==i))},'×'));
      }),
      h('div',{className:'bt-row'},
        rows.length<20&&Object.entries(operators).map(([op,label])=>h('button',{key:op,className:'btn btn-sm btn-secondary bt-add-'+op,type:'button',onClick:()=>add(op)},'+ '+t(...label))),
        rows.length<20&&button('+ HEVC',()=>add('and','video_codec','HEVC')),
        rows.length<20&&button('+ 60 fps',()=>add('and','frame_rate','59.94')),
        rows.length<20&&button('+ 16:9',()=>add('and','ratio','16:9')),
        button(t('Apply rules','Appliquer les règles'),()=>submit(draft),true,'bt-apply-video'),
        button(t('Clear rules','Effacer les règles'),()=>submit({...draft,video:[]}))),
      h('small',null,t('Use 16:9 or 1.78 for ratios (±1%). FPS and bitrate use indexed values. For HDR use a verified tag.',
        'Ratio au format 16:9 ou 1,78 (±1 %). Fréquence et débit indexés. Pour le HDR, utilise un tag vérifié.')));
  }
  function TagEditor({draft,set,submit,active,t,fr,button}) {
    const client=A.useApolloClient();
    const [tags,loaded]=R.useState(null);
    const [retry,reload]=R.useState(0);
    R.useEffect(()=>{
      let live=true;
      tagDirectory(client,retry>0).then(data=>{
        if(live) loaded(data.map(x=>({...x,terms:[x.name,...(x.aliases||[])].map(tagText)}))
          .sort((a,b)=>a.name.localeCompare(b.name)));
      }).catch(()=>{if(live) loaded(false);});
      return ()=>{live=false;};
    },[client,retry]);
    const spec=draft.ranking;
    const edit=values=>set({...draft,ranking:{...spec,...values}});
    const total=spec.slots.filter(positiveTag).reduce((n,s)=>s.id?n+Number(s.weight):n,0);
    const changed=JSON.stringify(active?.draft?.ranking)!==JSON.stringify(spec);
    const selected=spec.slots.some(s=>s.id);
    const missing=tags&&spec.slots.some(s=>s.id&&!tags.some(x=>x.id===s.id));
    const option=(field,label)=>h('label',null,h('input',{type:'checkbox',checked:spec[field],
      onChange:()=>edit({[field]:!spec[field]})}),label);
    return h('section',{className:'bt-tags'},
      h('div',{className:'bt-row'},
        h('strong',null,t('Tag weights','Pondération des tags')),
        h('small',null,t('Up to ten tags. Each OR group needs a match. EXCEPT always wins. Penalties subtract weight.',
          'Dix tags maximum. Chaque groupe OU exige une correspondance. SAUF est prioritaire. Les pénalités soustraient du poids.')),
        tags===false&&button(t('Retry','Réessayer'),()=>reload(retry+1)),
        tags===null&&h('span',null,'…')),
      tags&&h('div',{className:'bt-slots'},spec.slots.map((slot,index)=>
        h('div',{key:index,className:'bt-tag-rule'},
          h('div',{className:'bt-mode-row'},
            h('select',{className:'form-control form-control-sm bt-mode','aria-label':t('Role ','Rôle ')+(index+1),value:slot.mode||'prefer',
              onChange:e=>edit({slots:spec.slots.map((s,i)=>i===index?{...s,mode:e.target.value}:s)})},
              ...Object.entries(modes).map(([mode,names])=>h('option',{key:mode,value:mode},t(...names)))),
            spec.slots.length>3&&h('button',{type:'button',className:'btn btn-sm btn-secondary','aria-label':t('Remove slot ','Retirer la ligne ')+(index+1),
              onClick:()=>edit({slots:spec.slots.filter((_,i)=>i!==index)})},'×')),
          h(TagSlot,{index,slot,t,tags,share:slot.id&&slot.mode!=='except'?
            ((slot.mode==='penalty'?-1:1)*100*Number(slot.weight)/(total||100)).toLocaleString(fr?'fr':'en',{maximumFractionDigits:2}):'—',
            update:patch=>edit({slots:spec.slots.map((s,i)=>index===i?{...s,...patch}:s)})})))),
      spec.slots.length<10&&button(t('+ Add tag','+ Ajouter un tag'),()=>edit({slots:[...spec.slots,{id:'',name:'',weight:'10',mode:'prefer'}]}),false,'bt-add-tag'),
      missing&&h('span',{role:'alert'},t('Remove the unavailable tag.','Retire le tag indisponible.')),
      h('div',{className:'bt-row'},
        h('label',null,t('Minimum score','Score minimum'),
          h('input',{type:'text',className:'form-control form-control-sm bt-threshold',inputMode:'numeric',
            value:spec.threshold,maxLength:3,onChange:e=>edit({threshold:e.target.value})}),'%'),
        option('all',t('Require all tags','Exiger tous les tags')),
        option('descendants',t('Include subtags','Inclure les sous-tags')),
        h('select',{className:'form-control form-control-sm','aria-label':t('Ranking','Classement'),
          value:spec.order,onChange:e=>edit({order:e.target.value})},
          h('option',{value:'DESC'},t('Relevance → size ↓','Pertinence → taille ↓')),
          h('option',{value:'ASC'},t('Relevance → size ↑','Pertinence → taille ↑')),
          h('option',{value:'native'},t('Keep Stash sort','Garder le tri Stash'))),
        h('button',{type:'button',disabled:!!missing||!selected||!tags,className:'btn btn-sm btn-primary bt-rank',
          onClick:()=>submit(draft)},t('Apply ranking','Appliquer le classement')),
        button(t('Clear weights','Retirer la pondération'),()=>submit({...draft,ranking:null})),
        selected&&changed&&h('small',null,t('Changes pending','Modifications à appliquer'))));
  }
  const route='/plugins/better-tag';
  const french=()=>localStorage.getItem('betterTag.lang')==='fr';
  function saveLibrary(next) {
    const old=read(localStorage,'collections',[]);
    if(!write(localStorage,'backup',old)) return false;
    return write(localStorage,'collections',next);
  }
  // Only encrypted collection definitions leave this browser. Pairing codes stay local.
  const to64=bytes=>btoa(Array.from(new Uint8Array(bytes),x=>String.fromCharCode(x)).join(''));
  const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function syncRequest(query,variables={}) {
    const response=await fetch('/graphql',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(20000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
    if(!response.ok) throw Error('network');
    const {data,errors}=await response.json();
    if(errors||!data) throw Error('network');
    return data;
  }
  async function vault() {
    const {configuration}=await syncRequest('query BetterTagVault { configuration { plugins(include:["BetterTag"]) } }');
    if(!configuration.plugins)throw Error('network');
    return configuration.plugins.BetterTag||configuration.plugins.bettertag||{};
  }
  const signatureOf=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  let busy=false;
  async function exchange(mode,code) {
    if(busy)return 'busy';
    busy=true;
    try{
      const initial=read(localStorage,'pair',null);
      const token=code||initial?.code;
      if(!token)return 'off';
      if(!/^[a-f0-9]{64}$/.test(token))throw Error('code');
      const raw=Uint8Array.from(token.match(/../g),x=>parseInt(x,16));
      const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
      const slot='v1'+await signatureOf(raw);
      const items=read(localStorage,'collections',[]);
      const local=JSON.stringify(items);
      const bytes=new TextEncoder().encode(local);
      const hash=await signatureOf(bytes);
      const cfg=await vault(),remote=cfg[slot];
      const unchanged=()=>JSON.stringify(read(localStorage,'collections',[]))===local&&
        JSON.stringify(read(localStorage,'pair',null))===JSON.stringify(initial);
      if(!unchanged())return 'changed';
      if(!remote&&mode!=='create')throw Error('code');
      const dirty=initial?.hash!==hash, newer=initial?.rev!==remote?.rev;
      if(mode==='auto'&&dirty&&newer)return 'conflict';
      if(mode==='join'||mode==='pull'||(mode==='auto'&&newer)){
        const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(remote.iv)},key,from64(remote.data));
        const library=JSON.parse(new TextDecoder().decode(decoded));
        if(!Array.isArray(library))throw Error();
        const digest=await signatureOf(decoded);
        if(!unchanged())return 'changed';
        if(!saveLibrary(library))throw Error();
        if(!write(localStorage,'pair',{code:token,rev:remote.rev,hash:digest}))throw Error();
        return 'received';
      }
      if(mode==='auto'&&!dirty)return 'ok';
      if(bytes.length>512000)throw Error('large');
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=to64(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes));
      const record={iv:to64(iv),data,rev:to64(crypto.getRandomValues(new Uint8Array(16)))};
      const latest=await vault();
      if(!unchanged())return 'changed';
      if(latest[slot]?.rev!==remote?.rev)return 'conflict';
      await syncRequest('mutation BetterTagSync($input:Map!){configurePlugin(plugin_id:"BetterTag",input:$input)}',{input:{...latest,[slot]:record}});
      if((await vault())[slot]?.rev!==record.rev)return 'conflict';
      if(JSON.stringify(read(localStorage,'pair',null))!==JSON.stringify(initial))return 'changed';
      if(!write(localStorage,'pair',{code:token,rev:record.rev,hash}))throw Error();
      return 'ok';
    }finally{busy=false;}
  }
  function Sync({t,items,onReceive,compact=false}) {
    const [status,show]=R.useState('');
    const [entry,type]=R.useState('');
    const [visible,reveal]=R.useState(false);
    const paired=read(localStorage,'pair',null);
    const available=!!window.crypto?.subtle;
    const run=async(mode='auto',code)=>{
      if(!available||busy)return;
      show('busy');
      try{
        const state=await exchange(mode,code);
        if(state==='received'||state==='changed')onReceive(read(localStorage,'collections',[]));
        show(state);type('');
      }catch(e){show(['large','code'].includes(e.message)?e.message:'failed');}
    };
    R.useEffect(()=>{
      if(!paired||!available)return;
      const refresh=()=>{if(!document.hidden)run();};
      const timer=setTimeout(refresh,550),poll=setInterval(refresh,60000);
      document.addEventListener('visibilitychange',refresh);
      return ()=>{clearTimeout(timer);clearInterval(poll);document.removeEventListener('visibilitychange',refresh);};
    },[items,paired?.code,available]);
    R.useEffect(()=>{
      const update=e=>{
        if(e.key==='betterTag.collections')onReceive(read(localStorage,'collections',[]));
        if(e.key==='betterTag.pair'){reveal(false);show('changed');}
      };
      window.addEventListener('storage',update);return ()=>window.removeEventListener('storage',update);
    },[]);
    const msg={
      busy:t('Syncing…','Synchronisation…'),ok:t('Up to date','À jour'),received:t('Received','Reçu'),
      changed:t('Local changes pending','Modifications en attente'),conflict:t('Conflict. Choose a version in Collections.','Conflit. Choisis une version dans Collections.'),
      code:t('Unknown pairing code','Code inconnu'),large:t('Library exceeds 512 KB','Bibliothèque supérieure à 512 ko'),
      failed:t('Sync failed. Local data retained.','Échec de la synchro. Données locales conservées.')
    }[status];
    const button=(label,action,cls)=>h('button',{type:'button',className:'btn btn-sm btn-secondary bt-sync-'+cls,disabled:status==='busy',onClick:action},label);
    if(compact)return paired?h('small',{className:'bt-sync-note'},t('Sync · ','Synchro · '),available?msg:'HTTPS'):null;
    return h('section',{className:'bt-sync'},
      h('strong',null,t('Device sync','Synchro entre appareils')),
      h('small',{'aria-live':'polite'},msg),
      !available?h('small',null,t('Use HTTPS or localhost to pair.','Utilise HTTPS ou localhost pour associer un appareil.')):
      paired?h(R.Fragment,null,
        button(t('Sync now','Synchroniser'),()=>run(),'now'),
        button(visible?t('Hide code','Masquer le code'):t('Show code','Afficher le code'),()=>reveal(!visible),'reveal'),
        visible&&h('input',{readOnly:true,className:'form-control bt-code',value:paired.code,onClick:e=>e.target.select(),'aria-label':t('Private pairing code','Code privé')}),
        status==='conflict'&&['pull','push'].map(mode=>h('span',{key:mode},button(mode==='pull'?t('Use server version','Garder le serveur'):t('Use this device','Garder cet appareil'),()=>{
          if(confirm(t('Overwrite the other version?','Remplacer l’autre version ?')))run(mode);
        },mode))),
        button(t('Disconnect','Déconnecter'),()=>{
          if(confirm(t('Keep a local copy and disconnect? Save the code first.','Garder une copie locale et déconnecter ? Conserve le code avant de continuer.'))){
            localStorage.removeItem('betterTag.pair');reveal(false);show('off');
          }
        },'disconnect')):
      h(R.Fragment,null,
        button(t('Enable sync','Activer la synchro'),()=>run('create',Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('')),'enable'),
        h('input',{className:'form-control bt-code',type:'password',autoComplete:'off',placeholder:t('Pairing code','Code d’association'),value:entry,onChange:e=>type(e.target.value.trim())}),
        button(t('Pair','Associer'),()=>{
          if(entry&&(!items.length||confirm(t('Replace local collections with the paired library?','Remplacer les collections locales par la bibliothèque associée ?'))))run('join',entry);
        },'join')),
      h('small',null,t('Only collections sync. Keep your code private.','Seules les collections sont synchronisées. Garde le code privé.')));
  }
  const {Manager,SceneEditor}=window.BetterTagManager({R,h,read,write,request:syncRequest,librarySize,reset:()=>{directory=null;}});
  function LibraryLinks({tags=false,collections=false}) {
    const fr=french();
    const link=(href,label,current=false,extra={})=>h('a',{href,
      className:'btn btn-sm '+(current?'btn-primary':'btn-secondary'),
      'aria-current':current?'page':undefined,...extra},label);
    return h('nav',{className:'bt-library-links d-flex flex-wrap align-items-center mb-3 mt-2',
      style:{gap:'.5rem'},'aria-label':'Better Tag'},
      tags&&h('strong',{className:'mr-2'},'Better Tag'),
      link(route,fr?'Gestion':'Management',!tags&&!collections),
        link(route+'?view=collections','Collections',collections),
      link('/tags',fr?'Gérer les étiquettes':'Manage tags',tags,{'data-bt-tags':true}),
      link('/scenes',fr?'Classer par tags':'Rank by tags',false,{onClick:e=>{
        if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.button===0)write(sessionStorage,'openWeights',true);
      }}));
  }
  api.patch.after('FilteredTagList',(...args)=>{
    const result=args.pop();
    return /^\/tags\/?$/.test(location.pathname)?h(R.Fragment,null,h(LibraryLinks,{tags:true}),result):result;
  });
  function Grid() {
    const t=(en,fr)=>french()?fr:en;
    const [view,go]=R.useState(()=>new URLSearchParams(location.search).get('view')==='collections'?'collections':'overview');
    const [items,setItems]=R.useState(()=>read(localStorage,'collections',[]));
    const [folder,filter]=R.useState('');
    const [error,warn]=R.useState('');
    const [editing,edit]=R.useState(null);
    const [,update]=R.useReducer(n=>n+1,0);
    const drag=R.useRef(null);
    const file=R.useRef(null);
    function save(next) {
      if(JSON.stringify(items)!==JSON.stringify(read(localStorage,'collections',[])))
        return warn(t('Collections changed in another tab. Reload first.','Collections modifiées dans un autre onglet. Recharge la page.'));
      if(!saveLibrary(next)) return warn(t('Storage full','Stockage saturé'));
      setItems(next);edit(null);warn('');
    }
    function replace(item){save(items.map(x=>x.id===item.id?item:x));}
    function move(id,index){
      const item=items.find(x=>x.id===id);
      if(!item||index<0||index>=items.length)return;
      const next=items.filter(x=>x!==item);next.splice(index,0,item);save(next);
    }
    function exportFile(){
      const link=document.createElement('a');
      link.href=URL.createObjectURL(new Blob([JSON.stringify({version:1,items},null,2)],{type:'application/json'}));
      link.download='BetterTag.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);
    }
    async function importFile(e){
      const f=e.target.files[0];e.target.value='';if(!f)return;
      try{
        if(f.size>2000000)throw Error();
        const data=JSON.parse(await f.text(),(key,value)=>{
          if(['__proto__','constructor','prototype'].includes(key))throw Error();
          return value;
        });
        if(data.version!==1||!Array.isArray(data.items)||!data.items.length||data.items.length>500)throw Error();
        const names=new Set(items.map(x=>x.name));
        const incoming=data.items.map((x,i)=>{
          if(typeof x.name!=='string'||!x.name.trim()||typeof x.query!=='string'||typeof x.sort!=='string'||
            !['ASC','DESC'].includes(x.direction)||!x.native||typeof x.native!=='object'||Array.isArray(x.native)||
            !x.draft||typeof x.draft!=='object'||!x.flags||typeof x.flags!=='object'||
            [x.description,x.folder].some(v=>v!=null&&typeof v!=='string'))throw Error();
          storageOptions(x.draft);
          let name=x.name,n=2;while(names.has(name))name=x.name+' ('+(n++)+')';names.add(name);
          return {...x,name,id:'custom-'+Date.now()+'-'+i};
        });
        if(confirm(t('Add collections from a trusted file? ','Ajouter les collections d’un fichier de confiance ? ')+incoming.length)){
          save([...items,...incoming]);filter('');
        }
      }catch{warn(t('Invalid collection file','Fichier de collections invalide'));}
    }
    const btn=(label,onClick,props={})=>h('button',{type:'button',className:'btn btn-secondary btn-sm',onClick,...props},label);
    function card(x){
      const key='result.'+x.id, data=read(localStorage,key,null),ids=data?.ids||[];
      const seen=new Set(read(localStorage,'seen.'+x.id,ids));
      const fresh=ids.filter(id=>!seen.has(id)).length;
      const cover=ids.includes(x.cover)?x.cover:ids[0];
      const index=items.indexOf(x);
      const title=t('Open','Ouvrir');
      return h('article',{key:x.id,draggable:!editing,onDragStart:e=>{drag.current=x.id;e.dataTransfer.setData('text/plain',x.id);},
        onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();move(drag.current,index);drag.current=null;},onDragEnd:()=>drag.current=null},
        cover&&h('img',{loading:'lazy',src:'/scene/'+cover+'/screenshot',alt:''}),
        h('div',{className:'bt-grid-body'},
          h('div',{className:'bt-row'},btn(x.star?'★':'☆',()=>replace({...x,star:!x.star}),{'aria-label':t('Favorite','Favori'),'aria-pressed':!!x.star}),h('strong',null,x.name)),
          x.folder&&h('small',null,x.folder),x.description&&h('div',null,x.description),
          data?h(R.Fragment,null,h('span',null,data.count+t(' scenes · ',' scènes · ')+librarySize(data.bytes,french())+(data.unknown?' + ?':'')),
            h('small',null,t('Last result ','Dernier résultat ')+new Date(data.at).toLocaleString()),
            fresh>0&&btn('+'+fresh+t(' new · Mark seen',(fresh===1?' nouveauté':' nouveautés')+' · Marquer comme vues'),()=>{
              if(write(localStorage,'seen.'+x.id,ids))update();else warn(t('Storage full','Stockage saturé'));
            })):h('small',null,t('Open to calculate','Ouvrir pour calculer')),
          h('div',{className:'bt-row'},
            btn(title,()=>{if(write(sessionStorage,'pending',x.id))location.assign('/scenes');else warn(t('Storage unavailable','Stockage indisponible'));},{className:'btn btn-primary btn-sm bt-launch'}),
            ids.length>0&&btn(t('Random scene','Scène aléatoire'),()=>location.assign('/scenes/'+ids[Math.floor(Math.random()*ids.length)])),
            btn(t('Edit','Modifier'),()=>edit(x)),
            btn(t('Duplicate','Dupliquer'),()=>{
              let name=x.name+' (2)',n=3;while(items.some(y=>y.name===name))name=x.name+' ('+(n++)+')';
              save([...items,{...x,id:'custom-'+Date.now(),name}]);
            }),
            btn('↑',()=>move(x.id,index-1),{disabled:index===0}),btn('↓',()=>move(x.id,index+1),{disabled:index===items.length-1})),
          editing?.id===x.id&&h('form',{onSubmit:e=>{
            e.preventDefault();const name=editing.name.trim();
            if(!name||items.some(y=>y.id!==x.id&&y.name===name))return warn(t('Choose a unique name','Choisis un nom unique'));
            replace({...editing,name});filter('');
          }},...[['name',t('Name','Nom')],['folder',t('Folder','Dossier')],['description','Description'],['cover',t('Cover scene ID','ID de la scène de couverture')]].map(([k,label])=>
            h('label',{key:k},label,h('input',{className:'form-control',maxLength:k==='description'?500:80,value:editing[k]??'',onChange:e=>edit({...editing,[k]:k==='cover'?Number(e.target.value)||'':e.target.value})}))),
            h('button',{className:'btn btn-primary btn-sm'},t('Save','Enregistrer')),btn(t('Cancel','Annuler'),()=>edit(null)))));
    }
    return h('main',{className:'container bt-library'},
      h('h2',null,'Better Tag'),h(LibraryLinks,{collections:view==='collections'}),
      view!=='collections'&&h(Manager,{t,items,view,go}),
      h('div',{hidden:view!=='collections'},
      h(Sync,{t,items,onReceive:next=>{setItems(next);edit(null);filter('');}}),
      h('p',null,t('Create collections in Scenes. Open one to refresh its results.','Crée tes collections dans Scènes. Ouvre une collection pour actualiser ses résultats.')),
      h('div',{className:'bt-row'},h('a',{className:'btn btn-primary btn-sm',href:'/scenes'},t('Scenes','Scènes')),
        h('select',{className:'form-control form-control-sm',value:folder,onChange:e=>filter(e.target.value)},
          h('option',{value:''},t('All folders','Tous les dossiers')),h('option',{value:'*'},t('Favorites','Favoris')),
          ...[...new Set(items.map(x=>x.folder).filter(Boolean))].map(v=>h('option',{key:v,value:'/'+v},v))),
        btn(t('Export JSON','Exporter JSON'),exportFile,{disabled:!items.length}),
        btn(t('Import JSON','Importer JSON'),()=>file.current.click()),
        h('input',{ref:file,type:'file',hidden:true,accept:'.json',onChange:importFile}),
        btn(t('Restore previous version','Restaurer la version précédente'),()=>{
          const prior=read(localStorage,'backup',null);
          if(prior&&confirm(t('Restore previous collections?','Restaurer les collections précédentes ?'))){save(prior);filter('');}
        },{disabled:!read(localStorage,'backup',null)})),
      error&&h('p',{role:'alert'},error),
      h('div',{className:'bt-grid'},...items.filter(x=>!folder||(folder==='*'?x.star:x.folder===folder.slice(1))).map(card))));
  }
  api.register.route(route,Grid);
  api.patch.before('MainNavBar.MenuItems',props=>{
    const {Bootstrap,ReactRouterDOM}=api.libraries;
    const icon=h('svg',{className:'svg-inline--fa nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0',width:'1em',height:'1em',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,'aria-hidden':true},
      h('path',{d:'M2 3h10l10 10-9 9L2 11Z',strokeLinejoin:'round'}),h('circle',{cx:7,cy:8,r:1.5}));
    const tile=h(Bootstrap.Nav.Link,{key:route,as:'div',eventKey:route,className:'col-4 col-sm-3 col-md-2 col-lg-auto'},
      h(ReactRouterDOM.NavLink,{to:route,exact:true,isActive:(match,loc)=>!!match||/^\/tags(?:\/|$)/.test(loc.pathname),activeClassName:'active',className:'btn minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center'},icon,h('span',null,'Better Tag')));
    // Stash wraps the native link in Nav.Link. Other plugins may wrap the list in fragments.
    let placed=false;
    function replace(node) {
      if(Array.isArray(node))return node.map(replace);
      if(!R.isValidElement(node))return node;
      if(node.props.eventKey==='/tags'){
        if(placed)return null;
        placed=true;
        return tile;
      }
      if(!node.props.children||typeof node.props.children==='function')return node;
      const next=replace(node.props.children);
      return next===node.props.children?node:R.cloneElement(node,{},next);
    }
    const children=replace(props.children);
    return [{...props,children:placed?children:h(R.Fragment,null,children,tile)}];
  });
  function Panel({toolbar,savedFilters,active,status,apply,tracks}) {
    const [draft,set]=R.useState(active?.draft||empty);
    const [fr,language]=R.useState(()=>localStorage.getItem('betterTag.lang')==='fr');
    const [error,warn]=R.useState('');
    const t=(en,frText)=>fr?frText:en;
    const {filter,setFilter,listSelect}=toolbar;
    function submit(value,refresh=false,skipPage=false) {
      let range;
      try {range=storageOptions(value);} catch(e) {warn(e.message);return;}
      warn(''); set(value);
      listSelect.onSelectNone();
      if (!skipPage&&range?.tags&&range.tags.order!=='native') {
        const next=filter.setSortBy('filesize');
        next.sortDirection=range.tags.order;
        setFilter(next);
      } else if (!skipPage && filter.currentPage!==1) setFilter(filter.changePage(1));
      apply(range?{draft:value,range}:null,refresh);
    }
    function sort(direction,field='filesize') {
      const next=filter.setSortBy(field);
      next.sortDirection=direction;
      if(active?.range.tags) {
        const value={...active.draft,ranking:{...active.draft.ranking,order:'native'}};
        submit(value,false,true);
      }
      setFilter(next);
    }
    const current=filter.criteriaFor('created_at')[0];
    const [rule,remember]=R.useState(()=>read(sessionStorage,'period',null));
    const [fold,foldBar]=R.useState(()=>read(localStorage,'fold',false));
    const [presets,save]=R.useState(()=>read(localStorage,'presets',[]));
    const [name,rename]=R.useState('');
    const [calendar,open]=R.useState(false);
    const [from,start]=R.useState(rule?.from||'');
    const [to,end]=R.useState(rule?.to||'');
    const signature=current?JSON.stringify([current.modifier,current.value.value,current.value.value2||'']):'';
    const matches=rule && signature===rule.signature;
    const period=matches&&rule.days;
    const monthly=matches&&rule.month;
    function updateDate(next,spec) {
      const criteria=[];
      if (spec) {
        const c=next.makeCriterion('created_at');
        const {modifier,value,value2}=dateInput(spec);
        c.modifier=modifier;
        c.value={value,value2};
        spec={...spec,signature:JSON.stringify([modifier,value,value2||''])};
        criteria.push(c);
      }
      write(sessionStorage,'period',spec);
      remember(spec);
      return next.replaceCriteria('created_at',criteria).changePage(1);
    }
    function added(spec) {
      warn('');open(false);
      listSelect.onSelectNone();
      setFilter(updateDate(filter,spec));
    }
    // Refresh only the relative criterion we created. Respect edits in Stash.
    R.useEffect(()=>{
      if (!period&&!monthly) return;
      function tick() {
        if (document.visibilityState==='visible' && current.value.value!==(monthly?monthStart():since(period)))
          added(monthly?{month:true}:{days:period});
      }
      tick();
      const timer=setInterval(tick,30000);
      document.addEventListener('visibilitychange',tick);
      return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[period,monthly,signature,filter]);
    const [library,setLibrary]=R.useState(()=>read(localStorage,'collections',[]));
    // Up to 0.9, groups, video rules and storage were tabs. Reopen them as sections of Filters.
    const sections=['video','logic','storage'];
    const [tab,selectTab]=R.useState(()=>{
      const saved=read(localStorage,'tab',active?.draft.smart?'collections':'filters');
      return ['tags','collections'].includes(saved)?saved:'filters';
    });
    const [section,openSection]=R.useState(()=>{
      const saved=read(localStorage,'section',read(localStorage,'tab',''));
      return sections.includes(saved)?saved:'';
    });
    function switchTab(id){write(localStorage,'tab',id);selectTab(id);}
    function toggleSection(id){
      const next=section===id?'':id;
      write(localStorage,'section',next);openSection(next);
      if(next==='storage'&&!draft.storage)submit({...draft,storage:defaults});
    }
    const [title,setTitle]=R.useState('');
    const [flags,choose]=R.useState(()=>active?.draft.smart||{});
    const [minutes,frequency]=R.useState(()=>read(localStorage,'interval',5));
    const smart=active?.draft.smart;
    const templates=recipes(t);
    const currentItem=[...templates,...library].find(x=>x.id===smart?.id);
    const collectionName=currentItem?.name||smart?.name;
    const isCustom=library.some(x=>x.id===smart?.id);
    const selected=listSelect.hasSelection||listSelect.selectedIds?.size>0;
    const refreshAt=R.useRef(Date.now());
    R.useEffect(()=>{
      if(!smart) return;
      if(status.at) refreshAt.current=status.at;
      function refresh() {
        const now=Date.now();
        if(status.count==null&&!status.failed) return;
        if(!due(now,refreshAt.current,minutes,document.visibilityState==='visible',selected)) return;
        refreshAt.current=now;
        apply({...active},true);
      }
      const timer=setInterval(refresh,10000);
      document.addEventListener('visibilitychange',refresh);
      return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
    },[active,status,minutes,selected]);
    function snapshot(value) {
      const rank=weights(value.ranking);
      const scored=rank&&rank.order!=='native';
      const date=matches?rule:current?{fixed:JSON.parse(signature)}:null;
      const {smart:ignored,...clean}=value;
      return {draft:clean,date,sort:scored?'filesize':filter.sortBy,
        direction:scored?rank.order:filter.sortDirection,query:filter.searchTerm||'',
        native:filter.makeSavedFilter(),flags:{}};
    }
    function loadCollection(item,exit=false) {
      try {
        const value={...item.draft,smart:exit?null:{...item.flags,id:item.id,name:item.name}};
        storageOptions(value);
        const next=filter.clone();
        next.configureFromSavedFilter({find_filter:{q:item.query,sort:item.sort,direction:item.direction},
          object_filter:item.native});
        // Never silently broaden a collection if Stash cannot restore a criterion.
        if(Object.keys(item.native).some(k=>!Object.hasOwn(next.makeSavedFilter(),k))) throw Error('criteria');
        if(!smart&&!exit) write(sessionStorage,'prior',snapshot(active?.draft||empty));
        setFilter(updateDate(next,item.date));
        choose(item.flags||{});setTitle('');open(false);
        submit(value,true,true);
      } catch(e) {warn(e.message==='criteria'?'criteria':'collection');}
    }
    R.useEffect(()=>{
      if(read(sessionStorage,'openWeights',false)){
        write(sessionStorage,'openWeights',false);
        foldBar(false);switchTab('tags');
      }
      const id=read(sessionStorage,'pending',null);
      if(!id)return;
      write(sessionStorage,'pending',null);
      const target=library.find(x=>x.id===id);
      if(target){foldBar(false);switchTab('collections');loadCollection(target);}
    },[]);
    function leave() {
      const prior=read(sessionStorage,'prior',null);
      if(prior) loadCollection(prior,true);
      else submit({...draft,smart:null});
    }
    function persist(next) {
      if(JSON.stringify(library)!==JSON.stringify(read(localStorage,'collections',[]))){warn('conflict');return false;}
      if(!saveLibrary(next)){warn('storage');return false;}
      setLibrary(next);warn('');return true;
    }
    function saveCollection(replace=false) {
      const label=title.trim()||(replace?collectionName:'');
      if(!label||[...templates,...library].some(p=>p.name===label&&(!replace||p.id!==smart.id)))
        return warn('collectionName');
      try {
        storageOptions(draft);
        const id=replace?smart.id:'custom-'+Date.now();
        const item={...(replace?currentItem:{}),...snapshot(draft),id,name:label,flags:{
          multi:!!flags.multi,french:!!flags.french,uhd:!!flags.uhd,untagged:!!flags.untagged
        }};
        if(persist([...library.filter(x=>x.id!==id),item])) loadCollection(item);
      } catch(e) {warn(e.message);}
    }
    function removeCollection(item) {
      if(!window.confirm(t('Delete this collection only? ','Supprimer uniquement cette collection ? ')+item.name)) return;
      if(persist(library.filter(x=>x.id!==item.id))){
        for(const key of ['seen.','result.'])localStorage.removeItem('betterTag.'+key+item.id);
        if(smart?.id===item.id)leave();
      }
    }
    function collectionUI() {
      const condition=(key,label)=>h('label',{key},h('input',{type:'checkbox',checked:!!flags[key],
        onChange:()=>choose({...flags,[key]:!flags[key]})}),label);
      const bpNeeded=smart?.multi||smart?.french;
      const partial=!tracks||tracks.unavailable||tracks.pending||tracks.errors;
      return h('section',{className:'bt-collections'},
        h('div',{className:'bt-row'},
          h('strong',null,t('Smart collections','Collections intelligentes')),
          h('a',{className:'btn btn-sm btn-primary bt-grid-link',href:route+'?view=collections'},t('Manage collections','Gérer les collections')),
          h('small',null,t('Opening a collection replaces the current filters. Exit restores them.',
            'Ouvrir une collection remplace les filtres actuels. Quitter les rétablit.')),
          h('label',null,t('Auto refresh','Actualisation'),
            h('select',{value:minutes,className:'form-control form-control-sm',onChange:e=>{
              const n=Number(e.target.value);frequency(n);write(localStorage,'interval',n);
            }},...[1,5,15,30].map(n=>h('option',{key:n,value:n},n+' min'))))),
        h('div',{className:'bt-recipes'},...templates.map(p=>h('button',{key:p.id,type:'button',
          'data-recipe':p.id,className:'btn btn-sm '+(smart?.id===p.id?'btn-primary':'btn-secondary'),
          onClick:()=>loadCollection(p)},p.name))),
        library.length>0&&h('div',{className:'bt-row'},...library.map(p=>h('span',{key:p.id,className:'btn-group'},
          button(p.name,()=>loadCollection(p),smart?.id===p.id,'bt-custom'),
          h('button',{type:'button',className:'btn btn-sm btn-secondary','aria-label':t('Delete ','Supprimer ')+p.name,
            onClick:()=>removeCollection(p)},'×')))),
        h('div',{className:'bt-row'},
          h('strong',null,t('Save current filters','Enregistrer les filtres actuels')),
          condition('uhd','4K+'),condition('untagged',t('No tags','Sans tags')),
          condition('multi',t('Multi-audio','Audio multiple')),condition('french',t('French subs','Sous-titres FR')),
          h('input',{className:'form-control form-control-sm bt-collection-name',placeholder:t('Collection name','Nom de la collection'),
            value:title,maxLength:55,onChange:e=>setTitle(e.target.value),onKeyDown:e=>{
              if(e.key==='Enter'){e.preventDefault();saveCollection();}
            }}),
          button(t('Create','Créer'),()=>saveCollection(),false,'bt-create'),
          isCustom&&button(t('Update collection','Mettre à jour la collection'),()=>saveCollection(true),false,'bt-update')),
        h('small',null,t('Includes Stash search, native criteria, Better Tag filters and the checked options. Changes require saving.',
          'La collection reprend la recherche, les critères Stash, les filtres Better Tag et les options cochées. Enregistrer pour conserver les modifications.')),
        smart&&h('div',{className:'bt-row'},
          button(t('Exit collection','Quitter la collection'),leave,false,'bt-leave'),
          h('small',null,selected?t('Refresh paused during selection','Actualisation suspendue pendant la sélection'):
            status.at?t('Last check ','Dernière vérification ')+new Date(status.at).toLocaleTimeString(fr?'fr':'en'):
            status.failed?t('Refresh failed','Échec de l’actualisation'):t('Refreshing…','Actualisation…'))),
        bpNeeded&&h('small',{className:'bt-index'},partial?
          t('BetterPlayer index missing or incomplete. Only known matches are shown.',
            'Index BetterPlayer absent ou incomplet. Seules les correspondances connues sont affichées.'):
          t('Embedded tracks from BetterPlayer’s indexed MKV files.','Pistes intégrées des MKV indexés par BetterPlayer.')));
    }
    function keep(items) {
      if(!write(localStorage,'presets',items)) return warn('storage');
      save(items);warn('');
    }
    function savePreset() {
      try {storageOptions(draft);} catch(e) {warn(e.message);return;}
      const label=name.trim();
      if(!label || presets.some(p=>p.name===label)) return warn('name');
      const date=matches ? rule : current ? {fixed:JSON.parse(signature)} : null;
      const rank=weights(draft.ranking);
      const sorted=rank&&rank.order!=='native';
      keep([...presets,{name:label,draft:{...draft,smart:null},date,sort:sorted?'filesize':filter.sortBy,direction:sorted?rank.order:filter.sortDirection}]);
      rename('');
    }
    function restore(p) {
      const next=filter.setSortBy(p.sort);
      next.sortDirection=p.direction;
      setFilter(updateDate(next,p.date));
      open(false);
      submit(p.draft,false,true);
    }
    function calendarApply() {
      if(!from || !to || from>to) return warn('dates');
      added({from,to});
    }
    function toggle() {write(localStorage,'fold',!fold);foldBar(!fold);}

    function button(label,action,selected=false,classes='') {
      return h('button',{type:'button',className:'btn btn-sm '+(selected?'btn-primary':'btn-secondary')+' '+classes,onClick:action},label);
    }
    const input=(key,title)=>h('input',{className:'form-control form-control-sm',inputMode:'decimal',
      value:draft[key],placeholder:title,'aria-label':title,maxLength:33,
      onChange:e=>set({...draft,[key]:e.target.value,exclusive:key==='min'?false:draft.exclusive})});
    function ageUI() {
      const field=(key,label)=>h('input',{className:'form-control form-control-sm',inputMode:'numeric',maxLength:3,
        value:draft.age?.[key]||'',placeholder:label,'aria-label':t('Performer age ','Âge du performer ')+label,'data-age':key,
        onChange:e=>set({...draft,age:{min:'',max:'',...draft.age,[key]:e.target.value}})});
      return h('span',{className:'bt-range',title:t('Age on the production date, or the release date if missing. Scenes without a date or a known birthdate are left out.',
        'Âge à la date de production, sinon à la date de sortie. Les scènes sans date ou sans date de naissance connue sont ignorées.')},
        field('min','Min'),field('max','Max'),
        button(t('Apply age','Appliquer l’âge'),()=>submit(draft),true,'bt-apply-age'));
    }
    const labels=fr?['Mo','Go','Mio','Gio']:['MB','GB','MiB','GiB'];
    const chips=[
      active?.range.logic&&[t('Groups','Groupes'),()=>submit({...active.draft,logic:null})],
      (active?.draft.min||active?.draft.max)&&[t('Size','Taille'),()=>submit({...active.draft,min:'',max:'',exclusive:false})],
      active?.draft.storage&&[t('Storage','Stockage'),()=>submit({...active.draft,storage:null})],
      active?.range.video&&[t('Video','Vidéo')+' ('+active.draft.video.length+')',()=>submit({...active.draft,video:[]})],
      active?.range.tags&&['Tags',()=>submit({...active.draft,ranking:null})],
      current&&[t('Added','Ajout'),()=>added(null)],
      active?.range.age&&[t('Performer age ','Âge ')+(active.range.age.hi==null?'≥ '+active.range.age.lo:
        active.range.age.lo+' – '+active.range.age.hi),()=>submit({...active.draft,age:null})],
      smart&&[collectionName,leave]
    ].filter(Boolean);
    const row=(label,...controls)=>h('div',{className:'bt-line',role:'group','aria-label':label},
      h('span',{className:'bt-line-label'},label),h('div',{className:'bt-line-body'},...controls));
    function filterUI() {
      const extras=[['video',t('Video file','Fichier vidéo'),active?.range.video],
        ['logic',t('AND / OR groups','Groupes ET / OU'),active?.range.logic],
        ['storage',t('Storage analysis','Analyse du stockage'),active?.draft.storage]];
      return h('div',{className:'bt-filters'},
        row(t('Size','Taille'),
          ...[[0,'','500'],[1,'5',''],[1,'10',''],[1,'20','']].map(([unit,min,max])=>
            button((min?'≥ ':'≤ ')+(min||max)+' '+labels[unit],()=>submit({...draft,unit,min,max,exclusive:false}),
              active?.draft.unit===unit&&active.draft.min===min&&active.draft.max===max)),
          h('span',{className:'bt-range',title:t('Sum of indexed video files, inclusive bounds','Somme des fichiers vidéo indexés, bornes incluses')},
            draft.exclusive&&h('span',null,'>'),input('min','Minimum'),input('max','Maximum'),
            h('select',{className:'form-control form-control-sm','aria-label':t('Unit','Unité'),value:draft.unit,
              onChange:e=>set({...draft,unit:Number(e.target.value),exclusive:false})},labels.map((l,i)=>h('option',{key:i,value:i},l))),
            h('button',{className:'btn btn-sm btn-primary',type:'submit'},t('Apply','Appliquer')),
            (draft.min||draft.max)&&button(t('Clear','Effacer'),()=>submit({...draft,min:'',max:'',exclusive:false})))),
        row(t('Added','Ajout'),
          ...[1,7,30].map(days=>button(days===1?t('Today','Aujourd’hui'):days+t(' days',' jours'),()=>added({days}),period===days)),
          h('select',{className:'form-control form-control-sm','aria-label':t('Added','Ajout'),
            value:calendar?'calendar':monthly?'month':period||(current?'custom':''),onChange:e=>{
              const v=e.target.value;
              if(v==='calendar') open(true);
              else added(v==='month'?{month:true}:v?{days:Number(v)}:null);
            }},
            h('option',{value:''},t('Added · Any time','Ajout · Toute période')),
            h('option',{value:'month'},t('Added this month','Ajoutées ce mois-ci')),
            current&&!period&&!monthly&&h('option',{value:'custom',disabled:true},matches&&rule.from?
              rule.from+' → '+rule.to:t('Custom date','Date personnalisée')),
            h('option',{value:'calendar'},t('Choose dates…','Choisir les dates…')),
            h('option',{value:1},t('Added today','Ajoutées aujourd’hui')),
            ...[7,30,90].map(n=>h('option',{key:n,value:n},t('Added · Last '+n+' days','Ajout · '+n+' derniers jours')))),
          calendar&&h('div',{className:'bt-row bt-calendar'},
            ...[[t('From','Du'),from,start],[t('Through','Au inclus'),to,end]].map(([label,val,change])=>
              h('label',{key:label},label,h('input',{type:'date',className:'form-control form-control-sm',value:val,
                min:'0001-01-01',max:'9999-12-30',onChange:e=>change(e.target.value)}))),
            button(t('Apply dates','Valider les dates'),calendarApply,true),
            button(t('Cancel','Annuler'),()=>{open(false);warn('');}))),
        row(t('Performer age','Âge du performer'),ageUI()),
        row(t('Sort by','Trier par'),
          ...['ASC','DESC'].map((d,i)=>button((i?'↓ ':'↑ ')+t('Size','Taille'),()=>sort(d),filter.sortBy==='filesize'&&filter.sortDirection===d)),
          button(t('Newest added first','Ajoutées récemment'),()=>sort('DESC','created_at'),filter.sortBy==='created_at'&&filter.sortDirection==='DESC')),
        row(t('More criteria','Plus de critères'),
          ...extras.map(([id,label,on])=>h('button',{key:id,type:'button','aria-expanded':section===id,
            className:'btn btn-sm btn-secondary bt-open-'+id,onClick:()=>toggleSection(id)},
            (section===id?'▾ ':'▸ ')+label+(on?' •':''))),
          savedFilters!==undefined&&h('button',{type:'button',className:'btn btn-sm btn-secondary bt-stash-filter',
            title:t('Open the full Stash filter window','Ouvrir la fenêtre de filtres complète de Stash'),onClick:()=>toolbar.showEditFilter()},
            t('All Stash criteria…','Tous les critères Stash…')+(filter.count()?' ('+filter.count()+')':''))),
        section&&h('div',{className:'bt-section'},
          section==='logic'&&h(LogicEditor,{draft,set,submit,t,button,filter,tracks,warn}),
          section==='video'&&h(VideoEditor,{draft,set,submit,t,button}),
          section==='storage'&&(draft.storage?h(Storage,{draft,set,submit,status,active,fr,t,button}):
            button(t('Analyze storage','Analyser le stockage'),()=>submit({...draft,storage:defaults})))),
        row(t('Shortcuts','Raccourcis'),
          savedFilters&&h('span',{className:'bt-stash-saved',style:{'--bt-label':JSON.stringify(t('Stash filters','Filtres Stash'))}},savedFilters),
          ...presets.map(p=>h('span',{key:p.name,className:'btn-group'},
            button(p.name,()=>restore(p)),h('button',{type:'button',className:'btn btn-sm btn-secondary',
              'aria-label':t('Delete ','Supprimer ')+p.name,onClick:()=>keep(presets.filter(x=>x!==p))},'×'))),
          h('div',{className:'bt-save'},
            h('input',{className:'form-control form-control-sm',value:name,maxLength:40,
              placeholder:t('Shortcut name','Nom du raccourci'),'aria-label':t('Shortcut name','Nom du raccourci'),
              onChange:e=>rename(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();savePreset();}}}),
            button(t('☆ Save','☆ Enregistrer'),savePreset))));
    }
    const filtering=filter.count()||active?.range.age||active?.draft.min||active?.draft.max||current||active?.range.logic||active?.range.video||active?.draft.storage;
    return h('form',{className:'bt-size'+(fold?' bt-fold':''),onSubmit:e=>{e.preventDefault();submit(draft);}},
      button((fold?'▸ ':'▾ ')+'Better Tag',toggle,false,'bt-toggle'),
      fold&&current&&h('span',null,period===1?t('Today','Aujourd’hui'):period?period+t(' days',' jours'):
        matches&&rule.from?rule.from+' → '+rule.to:current.value.value),
      h(Sync,{t,items:library,onReceive:setLibrary,compact:true}),
      smart&&h('span',{className:'bt-current'},collectionName,' · ',minutes+' min'),
      active&&h('span',{className:'bt-status',role:'status'},
        (active.range.tags?(active.range.tags.order!=='native'&&filter.sortBy==='filesize'?
          t('Relevance · ','Pertinence · '):t('Tag score · ','Score tags · ')):'')+
        (active.draft.storage?t('Storage · ','Stockage · '):'')+(active.draft.min||active.draft.max?(active.draft.exclusive?'> ':'')+(active.draft.min||'0')+' – '+(active.draft.max||'∞')+' '+labels[active.draft.unit]+' · ':''),
        status.missingTag?t('Tag unavailable','Tag indisponible'):status.failed?t('Load failed','Échec du chargement'):status.count!=null?
          status.count+t(' scenes',' scènes')+(status.unknown?' · '+status.unknown+t(' unknown excluded',' inconnues exclues'):''):
          status.total!=null?status.n+' / '+status.total:'…'),
      active&&button(t('Refresh','Actualiser'),()=>submit(active.draft,true)),
      chips.length>0&&h('span',{className:'bt-chips'},...chips.map(([label,remove],i)=>
        h('button',{type:'button',key:i,onClick:remove,className:'btn btn-sm btn-outline-info'},label+' ×'))),
      h('div',{className:'bt-head-end'},
        chips.length>0&&button(t('Reset','Réinitialiser'),()=>{switchTab('filters');write(localStorage,'section','');openSection('');added(null);submit(empty,false,true);},false,'bt-reset'),
        button(fr?'EN':'FR',()=>{localStorage.setItem('betterTag.lang',fr?'en':'fr');language(!fr);},false,'bt-lang')),
      !fold&&h('div',{className:'bt-tabs',role:'group','aria-label':'Better Tag'},
        ...[['filters',t('Filters','Filtres'),filtering],['tags',t('Rank by tags','Classer par tags'),active?.range.tags],['collections','Collections',smart]].map(([id,label,on])=>
          h('button',{key:id,type:'button','aria-pressed':tab===id,className:'bt-open-'+id,onClick:()=>switchTab(id)},label,on?' •':''))),
      !fold&&listSelect.selectedIds?.size>0&&h(SceneEditor,{selected:listSelect.selectedIds,t}),
      !fold&&tab==='filters'&&filterUI(),
      !fold&&tab==='tags'&&h(TagEditor,{draft:draft.ranking?draft:{...draft,ranking:initialTags()},set,submit,active,t,fr,button}),
      !fold&&tab==='collections'&&collectionUI(),
      error&&h('span',{role:'alert'},({
        conflict:t('Collections changed in another tab. Reload first.','Collections modifiées dans un autre onglet. Recharge la page.'),
        collectionName:t('Choose a unique collection name.','Choisis un nom de collection unique.'),
        collection:t('Check the collection filters.','Vérifie les filtres de la collection.'),
        criteria:t('Cannot restore a native filter.','Impossible de restaurer un filtre natif.'),
        logic:t('Complete at least one active rule and check the groups.','Complète au moins une règle active et vérifie les groupes.'),
        conflict:t('Conflicting rules in an AND group.','Règles incompatibles dans un groupe ET.'),
        limit:t('Limit of 80 rules and groups.','Limite de 80 règles et groupes.'),
        missingTag:t('Tag unavailable. Reload the page.','Étiquette indisponible. Recharge la page.'),
        preview:t('Preview failed. Please retry.','Échec de l’aperçu. Réessaie.'),
        video:t('Check video values. Use positive numbers and ratios such as 16:9.','Vérifie les valeurs vidéo. Utilise des nombres positifs et des ratios comme 16:9.'),
        mode:t('Check tag roles (10 max).','Vérifie les rôles des tags (10 maximum).'),
        duplicate:t('Select each tag only once.','Choisis chaque tag une seule fois.'),
        percent:t('Use whole numbers from 0 to 100.','Utilise des nombres entiers de 0 à 100.'),
        zero:t('Give at least one selected tag a positive weight.','Donne un poids positif à au moins un tag choisi.'),
        target:t('Choose a target bitrate above zero.','Choisir un débit cible supérieur à zéro.'),
        age:t('Use whole ages from 18.','Utilise un âge entier à partir de 18.'),
        range:t('Minimum exceeds maximum.','Le minimum dépasse le maximum.'),
        dates:t('Choose a valid start and end date.','Vérifier les deux dates et leur ordre.'),
        storage:t('Browser storage unavailable.','Stockage du navigateur indisponible.'),
        name:t('Choose a new shortcut name.','Choisir un nom de raccourci unique.')
      })[error]||t('Use a positive number or zero.','Saisir un nombre positif ou zéro.')));
  }
  // Take Stash's saved filter menu and filter button out of its toolbar, so the panel can host them.
  // Any other toolbar layout is left alone, native buttons included.
  function takeFilterButtons(node,found) {
    if(Array.isArray(node)) return node.map(n=>takeFilterButtons(n,found));
    if(!R.isValidElement(node)||typeof node.props.children==='function') return node;
    const items=R.Children.toArray(node.props.children);
    const saved=items.length===2&&items.find(x=>x.props?.onSetFilter&&x.props.filter);
    if(saved&&items.some(x=>x!==saved&&x.props?.onClick&&'count' in x.props)){found.saved=saved;return null;}
    if(!items.length) return node;
    const next=takeFilterButtons(node.props.children,found);
    return found.saved?R.cloneElement(node,{},...[].concat(next)):node;
  }
  function Toolbar({native,...props}) {
    const found={},tree=native.type(native.props);
    const rest=takeFilterButtons(tree,found);
    // Stash replaces these buttons while cards are selected. Its filter dialog stays available.
    const selecting=native.props.listSelect.selectedIds?.size>0;
    return h(R.Fragment,null,rest,h(Panel,{...props,toolbar:native.props,savedFilters:found.saved||(selecting?null:undefined)}));
  }
  // Insert alongside Stash's toolbar while retaining native list components.
  function decorate(node,props) {
    if (Array.isArray(node)) return node.map(n=>decorate(n,props));
    if (!R.isValidElement(node)) return node;
    const p=node.props;
    if (p.listSelect && p.setFilter && p.filter && p.operationComponent)
      return typeof node.type==='function'&&!node.type.prototype?.isReactComponent?
        h(Toolbar,{key:'bt-toolbar',native:node,...props}):
        h(R.Fragment,{key:'bt-toolbar'},node,h(Panel,{...props,toolbar:p}));
    if (!p.children || typeof p.children==='function') return node;
    return R.cloneElement(node,{},decorate(p.children,props));
  }
  function Scope({original,params}) {
    const parent=A.useApolloClient();
    const [active,setActive]=R.useState(restoredSize), [status,report]=R.useState({});
    const cache=R.useRef({});
    const tracks=params[0].bp?.data;
    const index=active?.range.smart?.multi||active?.range.smart?.french?tracks:null;
    const client=R.useMemo(()=>active?scopedClient(parent,active.range,cache.current,report,index):parent,
      [parent,active,index?.items,index?.pending,index?.cursor,index?.unavailable]);
    const apply=(value,refresh)=>{if(refresh){cache.current.key=null;directory=null;}write(sessionStorage,'size',value?.draft||null);report({});setActive(value);};
    return h(A.ApolloProvider,{client},h(Metrics.Provider,{value:status.cards},h(Inner,{original,params,active,status,apply,tracks})));
  }
  function Inner({original,params,...props}) {
    return decorate(original(...params),props);
  }
  // SlimSceneData omits created_at. Fetch only the visible page in one batch.
  const Dates=R.createContext({});
  const Metrics=R.createContext(null);
  function CardMetrics({id}) {
    const item=R.useContext(Metrics)?.[id];
    if(item?.saving==null) return null;
    const fr=localStorage.getItem('betterTag.lang')==='fr';
    const fmt=n=>n==null?'—':n.toLocaleString(fr?'fr':'en',{maximumFractionDigits:2});
    const saving=item.saving>=1e9?fmt(item.saving/1e9)+(fr?' Go':' GB'):fmt(item.saving/1e6)+(fr?' Mo':' MB');
    return h('span',{className:'bt-card-metrics'},fmt(item.minute)+(fr?' Mo/min':' MB/min')+
      ' · '+fmt(item.rate)+' Mb/s'+(item.saving>0?' · '+(fr?'Gain ≈ ':'Save ≈ ')+saving:''));
  }
  function VideoTags({scene}){
    const [all,expand]=R.useState(false);
    const tags=scene.tags||[];
    if(!tags.length)return null;
    return h('div',{className:'bt-video-tags',onClick:e=>e.stopPropagation()},
      ...(all?tags:tags.slice(0,5)).map(tag=>h('a',{key:tag.id,href:api.utils.NavUtils.makeTagScenesUrl(tag),
        title:(french()?'Voir les scènes · ':'View scenes · ')+tag.name,
        onClick:e=>{
          if(!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.button===0){
            write(sessionStorage,'size',null);write(sessionStorage,'period',null);
          }
        }},tag.name||'#'+tag.id)),
      tags.length>5&&h('button',{type:'button',onClick:()=>expand(!all)},all?(french()?'Moins':'Less'):'+'+(tags.length-5)));
  }
  api.patch.after('ScenePlayer',(...args)=>{
    const result=args.pop(),scene=args[0]?.scene;
    if(!scene?.tags?.length||!/^\/scenes\/\d+\/?$/.test(location.pathname))return result;
    return h(R.Fragment,null,result,h(VideoTags,{key:scene.id,scene}));
  });
  api.patch.after('SceneCard.Details',(...args)=>{
    const result=args.pop();
    return /^\/scenes\/?$/.test(location.pathname)?
      h(R.Fragment,null,result,h(CardMetrics,{id:args[0].scene.id}),h(VideoTags,{scene:args[0].scene})):result;
  });
  const dateQuery=A.gql`query BetterTagCardDates($ids:[ID!]){
    findScenes(ids:$ids){scenes{id created_at}}
  }`;
  function CardDates({scenes,children}) {
    const client=A.useApolloClient();
    const key=scenes.map(s=>s.id).join(',');
    const [dates,set]=R.useState({});
    R.useEffect(()=>{
      if(!key) return;
      let live=true;
      client.query({query:dateQuery,variables:{ids:key.split(',')},fetchPolicy:'no-cache'})
        .then(({data})=>{
          if(live) set(Object.fromEntries(data.findScenes.scenes.map(s=>[s.id,s.created_at])));
        }).catch(()=>{if(live) set({});});
      return ()=>{live=false;};
    },[client,key]);
    return h(Dates.Provider,{value:dates},children);
  }
  function MatchBadge({id}) {
    const score=R.useContext(Metrics)?.[id]?.score;
    if(score==null) return null;
    const fr=localStorage.getItem('betterTag.lang')==='fr';
    return h('span',{className:'bt-score'},score.toLocaleString(fr?'fr':'en',{maximumFractionDigits:2})+' %');
  }
  function AddedBadge({id}) {
    const stamp=R.useContext(Dates)[id];
    if(!stamp) return null;
    const fr=localStorage.getItem('betterTag.lang')==='fr';
    const [year,month,day]=stamp.slice(0,10).split('-');
    return h('span',{className:'bt-added'},fr?'Ajout · '+day+'/'+month+'/'+year:'Added · '+stamp.slice(0,10));
  }
  api.patch.after('SceneList',(...args)=>{
    const result=args.pop(),scenes=args[0].scenes;
    return /^\/scenes\/?$/.test(location.pathname)&&scenes?.length?h(CardDates,{scenes},result):result;
  });
  api.patch.after('SceneCard.Overlays',(...args)=>{
    const result=args.pop();
    if (!/^\/scenes\/?$/.test(location.pathname)) return result;
    const bytes=size(args[0].scene.files);
    const badge=h(R.Fragment,null,h(AddedBadge,{id:args[0].scene.id}),h(MatchBadge,{id:args[0].scene.id}));
    if (bytes==null) return h(R.Fragment,null,result,badge);
    const fr=localStorage.getItem('betterTag.lang')==='fr',gb=bytes>=1000000000n;
    const label=(Number(bytes)/(gb?1e9:1e6)).toLocaleString(fr?'fr':'en',{maximumFractionDigits:3});
    return h(R.Fragment,null,result,badge,h('span',{className:'bt-file'},label+' '+(gb?'G':'M')+(fr?'o':'B')));
  });
  api.patch.instead('FilteredSceneList',(...args)=>{
    const original=args.pop();
    return args[0].view==='scenes' && /^\/scenes\/?$/.test(location.pathname)
      ? h(Scope,{original,params:args}) : h(original,args[0]);
  });
})();
