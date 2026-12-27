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
    if(!integer(spec.threshold)||slots.some(s=>s.mode!=='except'&&!integer(s.weight))) throw Error('percent');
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
      recipe('bare',t('Untagged over 2 GB','Sans étiquette > 2 Go'),{min:'2',exclusive:true},null,{untagged:true}),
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
    function build(node,depth,enabled=true){
      if(!node||typeof node!=='object'||++nodes>80||depth>6||
          (node.off!=null&&typeof node.off!=='boolean'))throw Error('logic');
      const live=enabled&&!node.off;
      if(Array.isArray(node.children)){
        if(depth===6||!Object.hasOwn(operators,node.op))throw Error('logic');
        const tests=node.children.map(n=>build(n,depth+1,live)).filter(Boolean);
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
        return r=>node.op==='and'?tests.every(test=>test(r)):tests.some(test=>test(r))===(node.op==='or');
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
    const match=build(root,0);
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
  function select(rows,{lo,hi,options,tags,smart,video,logic,age},filter,catalog=[],tracks=null) {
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
      return ((lo==null&&hi==null)||(r.bytes!=null&&(lo==null||r.bytes>=lo)&&(hi==null||r.bytes<=hi)))&&(!options||storageMatch(r,options))&&
        (!logic||logic.match(r));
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
      get stats() {return options?summarize(result,options.target):null;},
      unknown:rows.filter(r=>r.bytes==null&&(lo!=null||hi!=null)).length,
      ageless:rows.filter(r=>age&&!r.ages?.length).length};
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
  function validDate(spec) {
    if(spec==null) return true;
    if(typeof spec!=='object') return false;
    if(spec.fixed!=null) return Array.isArray(spec.fixed)&&[2,3].includes(spec.fixed.length)&&typeof spec.fixed[0]==='string'&&
      spec.fixed.every(v=>v==null||typeof v==='string');
    if(spec.month!=null) return spec.month===true;
    if(spec.days!=null) return Number.isInteger(spec.days)&&spec.days>0&&spec.days<=36500;
    return [spec.from,spec.to].every(v=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&!isNaN(Date.parse(v)));
  }
  // An imported file is checked in full: a wrong date or label would break the Scenes page on opening.
  function validCollection(x) {
    const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
    const text=v=>typeof v==='string';
    const labels=v=>!v||typeof v!=='object'||Object.entries(v).every(([k,o])=>k==='label'?text(o):labels(o));
    if(!record(x)||!text(x.name)||!x.name.trim()||!text(x.query)||!text(x.sort)||!['ASC','DESC'].includes(x.direction)||
      ![x.native,x.draft,x.flags].every(record)||[x.description,x.folder].some(v=>v!=null&&!text(v))||
      !validDate(x.date)||!labels(x.native)) return false;
    const order=x.draft.ranking?.order;
    if(order!=null&&!['DESC','ASC','native'].includes(order)) return false;
    try {storageOptions(x.draft);return true;} catch {return false;}
  }
  // What a collection selects, as text. The dates of a relative rule move every day and Stash criteria can change places, the rules stay the same.
  function rulesOf(x) {
    return JSON.stringify([x.draft,Object.entries(x.native||{}).filter(([k])=>!(x.date&&k==='created_at')).sort(([a],[b])=>a<b?-1:1),
      x.query,Object.keys(x.flags||{}).filter(k=>x.flags[k]).sort(),{...x.date,signature:null}]);
  }
  function read(storage,key,fallback) {
    try {return JSON.parse(storage.getItem('betterTag.'+key))??fallback;} catch {return fallback;}
  }
  function write(storage,key,value) {
    try {storage.setItem('betterTag.'+key,JSON.stringify(value));return true;} catch {return false;}
  }
  const usable=x=>!!x&&typeof x==='object'&&typeof x.name==='string'&&!!x.draft&&typeof x.draft==='object';
  // Stored lists can be damaged by hand edits. Keep the entries of the expected kind, or the fallback if it is no list.
  function list(key,fallback=[],storage=localStorage) {
    const value=read(storage,key,null);
    if(!Array.isArray(value)) return fallback;
    if(['collections','presets','backup'].includes(key)) return value.filter(usable);
    const kind=key==='operations'?'object':key==='ignored'?'string':'number';
    return value.filter(x=>x!=null&&typeof x===kind);
  }
  // Next step of a sync. Both sides changed means a choice by the user, never a silent overwrite.
  function syncStep(mode,{paired,remote,dirty,newer}) {
    if(!remote&&mode!=='create') return paired?'gone':'code';
    if(mode==='join'||mode==='pull') return 'receive';
    if(mode!=='auto') return 'send';
    if(newer) return dirty?'conflict':'receive';
    return dirty?'send':'ok';
  }
  function restoredSize() {
    const draft=read(sessionStorage,'size',null);
    try {const range=draft&&storageOptions(draft);return range?{draft,range}:null;} catch {return null;}
  }
  function librarySize(bytes,fr) {
    // The unit follows the rounded value, so 999,999,999 bytes read 1 GB and not 1,000 MB.
    let value=bytes,unit=0;
    while(unit<4&&Math.round(value*100)>=100000){value/=1000;unit++;}
    const label=(fr?['o','ko','Mo','Go','To']:['B','kB','MB','GB','TB'])[unit];
    return value.toLocaleString(fr?'fr':'en',{maximumFractionDigits:2})+' '+label;
  }
  if (typeof window==='undefined') {
    module.exports={list,rulesOf,validCollection,syncStep,ageAt,sceneAges,videoRules,librarySize,bounds,size,select,collect,since,dateInput,measurements,summarize,storageOptions,defaults,weights,makeScorer,initialTags,tagText,smartMatch,monthStart,due,recipes};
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
        const base={...filter,per_page:2000,page:1};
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
          },(n,total)=>{if(!signal.aborted) report(s=>({n,total,cards:s.cards}));});
          signal.throwIfAborted();
          Object.assign(cache,{key,rows,time:Date.now()});
        }
        const {ids,count,filesize,unknown,ageless,cards,members,partial}=select(cache.rows,range,filter,catalog,tracks);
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
          if(!list('seen.'+id,null))write(localStorage,'seen.'+id,members);
          write(localStorage,'result.'+id,{ids:members,count,bytes:filesize,unknown:partial,at:Date.now()});
        }
        report({unknown,ageless,count,cards,at:Date.now()});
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
    client.renew=()=>isolated.reFetchObservableQueries().catch(()=>{}); // report() already shows the failure
    client.watchQuery=options=>{
      const name=options.query.definitions.find(d=>d.kind==='OperationDefinition')?.name?.value;
      if (name!=='FindScenes'||!options.variables?.filter||options.variables.scene_ids)
        return parent.watchQuery(options);
      return isolated.watchQuery({...options,fetchPolicy:'no-cache',nextFetchPolicy:'no-cache'});
    };
    return client;
  }

  const empty={min:'',max:'',unit:1};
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
    // The field and the chosen tag replace each other, so focus has to follow.
    const box=R.useRef(null),moved=R.useRef(false);
    R.useEffect(()=>{
      if(moved.current) box.current.querySelector('input,button').focus();
      moved.current=false;
    },[slot.id]);
    const selected=tags.find(tag=>tag.id===slot.id);
    function choose(tag) {
      moved.current=true;
      update({id:tag?.id||'',name:tag?.name||''});
      search('');toggle(false);focus(0);
    }
    function key(e) {
      if(e.key==='Escape') {toggle(false);return;}
      if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)) return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Enter') {if(!open) toggle(true);else if(found[cursor]) choose(found[cursor]);return;}
      toggle(true);focus(Math.max(0,Math.min(found.length-1,cursor+(e.key==='ArrowDown'?1:-1))));
    }
    return h('div',{className:'bt-slot'},
      h('strong',null,index+1),
      h('div',{className:'bt-picker',ref:box},
        slot.id?h('button',{type:'button',className:'btn btn-secondary btn-sm bt-chosen',
          title:t('Remove tag','Retirer l’étiquette'),onClick:()=>choose(null)},(selected?.name||slot.name)+' ×'):
        h('input',{className:'text-input form-control form-control-sm',type:'search',autoComplete:'off',value:query,
          'aria-label':t('Tag ','Étiquette ')+(index+1),placeholder:t('Tag or alias','Étiquette ou alias'),role:'combobox',
          'aria-expanded':open&&found.length>0,'aria-controls':'bt-results-'+index,
          'aria-activedescendant':open&&found[cursor]?'bt-choice-'+index+'-'+cursor:undefined,
          onFocus:()=>toggle(true),onClick:()=>toggle(true),onBlur:()=>toggle(false),onKeyDown:key,
          onChange:e=>{search(e.target.value);focus(0);toggle(true);}}),
        open&&!slot.id&&!found.length&&h('div',{className:'bt-results',role:'status'},h('small',null,t('No match','Aucun résultat'))),
        open&&!slot.id&&found.length>0&&h('div',{className:'bt-results',role:'listbox',id:'bt-results-'+index,'aria-label':t('Tags','Étiquettes')},
          ...found.map((tag,i)=>h('button',{key:tag.id,type:'button',role:'option','aria-selected':i===cursor,
            id:'bt-choice-'+index+'-'+i,tabIndex:-1,
            onMouseDown:e=>e.preventDefault(),onClick:()=>choose(tag)},tag.name,
            text&&!tagText(tag.name).includes(text)&&h('small',null,' · '+tag.aliases.find(a=>tagText(a).includes(text))))))),
      h('input',{className:'text-input form-control form-control-sm bt-weight',type:'text',inputMode:'numeric',
        'aria-label':t('Weight ','Poids ')+(index+1),maxLength:3,disabled:slot.mode==='except',value:slot.weight,
        onChange:e=>update({weight:e.target.value})}),
      h('small',null,share+' %'));
  }
  function TagEditor({draft,set,submit,active,t,fr,button}) {
    const client=A.useApolloClient();
    const [tags,loaded]=R.useState(null);
    const [retry,reload]=R.useState(0);
    // Lines have no identity of their own. Text typed in a search would stay at its position, so removing a line starts the pickers afresh.
    const [removed,shift]=R.useReducer(n=>n+1,0);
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
    const total=spec.slots.filter(positiveTag).reduce((n,s)=>s.id?n+(Number(s.weight)||0):n,0);
    const changed=JSON.stringify(active?.draft?.ranking)!==JSON.stringify(spec);
    const selected=spec.slots.some(s=>s.id);
    // Without any tag left, applying removes the active ranking.
    const ready=selected||active?.range.tags;
    const missing=tags&&spec.slots.some(s=>s.id&&!tags.some(x=>x.id===s.id));
    const option=(field,label)=>h('label',null,h('input',{type:'checkbox',checked:spec[field],
      onChange:()=>edit({[field]:!spec[field]})}),label);
    return h('section',{className:'bt-tags'},
      h('div',{className:'bt-row'},
        h('strong',null,t('Tag weights','Pondération des étiquettes')),
        h('small',null,t('Up to ten tags. Each OR group needs a match. EXCEPT always wins. Penalties subtract weight.',
          'Dix étiquettes maximum. Chaque groupe OU exige une correspondance. SAUF est prioritaire. Les pénalités soustraient du poids.')),
        tags===false&&button(t('Retry','Réessayer'),()=>reload(retry+1)),
        tags===null&&h('span',null,'…')),
      tags&&h('div',{className:'bt-slots'},spec.slots.map((slot,index)=>
        h('div',{key:removed+'-'+index,className:'bt-tag-rule'},
          h('div',{className:'bt-mode-row'},
            h('select',{className:'btn-secondary form-control form-control-sm bt-mode','aria-label':t('Role ','Rôle ')+(index+1),value:slot.mode||'prefer',
              onChange:e=>edit({slots:spec.slots.map((s,i)=>i===index?{...s,mode:e.target.value}:s)})},
              ...Object.entries(modes).map(([mode,names])=>h('option',{key:mode,value:mode},t(...names)))),
            spec.slots.length>3&&h('button',{type:'button',className:'btn btn-sm btn-secondary','aria-label':t('Remove slot ','Retirer la ligne ')+(index+1),
              onClick:()=>{shift();edit({slots:spec.slots.filter((_,i)=>i!==index)});}},'×')),
          h(TagSlot,{index,slot,t,tags,share:slot.id&&slot.mode!=='except'?
            ((slot.mode==='penalty'?-1:1)*100*(Number(slot.weight)||0)/(total||100)).toLocaleString(fr?'fr':'en',{maximumFractionDigits:2}):'—',
            update:patch=>edit({slots:spec.slots.map((s,i)=>index===i?{...s,...patch}:s)})})))),
      spec.slots.length<10&&button(t('+ Add tag','+ Ajouter une étiquette'),()=>edit({slots:[...spec.slots,{id:'',name:'',weight:'10',mode:'prefer'}]}),undefined,'bt-add-tag'),
      missing&&h('span',{role:'alert'},t('Remove the unavailable tag.','Retire l’étiquette indisponible.')),
      h('div',{className:'bt-row'},
        h('label',null,t('Minimum score','Score minimum'),
          h('input',{type:'text',className:'text-input form-control form-control-sm bt-threshold',inputMode:'numeric',
            value:spec.threshold,maxLength:3,onChange:e=>edit({threshold:e.target.value})}),'%'),
        option('all',t('Require all tags','Exiger toutes les étiquettes')),
        option('descendants',t('Include subtags','Inclure les sous-étiquettes')),
        h('select',{className:'btn-secondary form-control form-control-sm','aria-label':t('Ranking','Classement'),
          value:spec.order,onChange:e=>edit({order:e.target.value})},
          h('option',{value:'DESC'},t('Relevance → size ↓','Pertinence → taille ↓')),
          h('option',{value:'ASC'},t('Relevance → size ↑','Pertinence → taille ↑')),
          h('option',{value:'native'},t('Keep Stash sort','Garder le tri Stash'))),
        h('button',{type:'submit',disabled:!!missing||!ready||!tags,className:'btn btn-sm btn-primary bt-rank'},t('Apply ranking','Appliquer le classement')),
        button(t('Clear weights','Retirer la pondération'),()=>submit({...draft,ranking:null})),
        ready&&changed&&h('small',null,t('Changes pending','Modifications à appliquer'))));
  }
  // Stash can be served under a path prefix. It is empty at the root.
  const base=document.querySelector('base')?new URL(document.baseURI).pathname.replace(/\/+$/,''):'';
  const path=()=>location.pathname.startsWith(base+'/')?location.pathname.slice(base.length):location.pathname;
  const onScenes=()=>/^\/scenes\/?$/.test(path());
  const route='/plugins/better-tag';
  const french=()=>localStorage.getItem('betterTag.lang')==='fr';
  // Stored as plain text, not JSON: older versions read it that way.
  const saveLanguage=fr=>{try {localStorage.setItem('betterTag.lang',fr?'fr':'en');return true;} catch {return false;}};
  const languageButton=(fr,onClick)=>h('button',{type:'button',className:'btn btn-sm btn-secondary bt-lang',onClick,
    lang:fr?'en':'fr','aria-label':fr?'Switch to English':'Passer en français'},fr?'EN':'FR');
  const plainClick=e=>!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.button===0;
  const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  const nativeRanking=draft=>({...draft,ranking:{...draft.ranking,order:'native'}});
  // Returns null, or the reason: another tab or the sync changed the library, or storage is full.
  function saveLibrary(next,expected) {
    const old=list('collections');
    if(expected&&JSON.stringify(old)!==JSON.stringify(expected)) return 'otherTab';
    return write(localStorage,'backup',old)&&write(localStorage,'collections',next)?null:'storage';
  }
  const nameTaken=(name,items,t,id)=>[...recipes(t),...items].some(x=>x.id!==id&&x.name===name);
  // Asks first, then saves the shorter library and drops the stored results.
  function dropCollection(item,items,t,save) {
    if(!window.confirm(t('Delete this collection only? ','Supprimer uniquement cette collection ? ')+item.name)||!save(items.filter(x=>x.id!==item.id))) return false;
    for(const key of ['seen.','result.'])localStorage.removeItem('betterTag.'+key+item.id);
    return true;
  }
  const otherTab=['Collections changed in another tab. Reload first.','Collections modifiées dans un autre onglet. Recharge la page.'];
  // Only encrypted collection definitions leave this browser. Pairing codes stay local.
  const to64=bytes=>btoa(Array.from(new Uint8Array(bytes),x=>String.fromCharCode(x)).join(''));
  const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  async function syncRequest(query,variables={}) {
    const response=await fetch(base+'/graphql',{method:'POST',credentials:'same-origin',signal:AbortSignal.timeout(20000),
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
  const signatureOf=async bytes=>hex(await crypto.subtle.digest('SHA-256',bytes));
  async function secret(code) {
    if(!/^[a-f0-9]{64}$/.test(code)) throw Error('code');
    const raw=Uint8Array.from(code.match(/../g),x=>parseInt(x,16));
    return {raw,slot:'v1'+await signatureOf(raw)};
  }
  const configure=input=>syncRequest('mutation BetterTagSync($input:Map!){configurePlugin(plugin_id:"BetterTag",input:$input)}',{input});
  let busy=false;
  async function exchange(mode,code) {
    if(busy)return 'busy';
    busy=true;
    try{
      const initial=read(localStorage,'pair',null);
      const token=code||initial?.code;
      if(!token)return 'off';
      const {raw,slot}=await secret(token);
      const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
      const items=list('collections');
      const local=JSON.stringify(items);
      const bytes=new TextEncoder().encode(local);
      const hash=await signatureOf(bytes);
      const cfg=await vault(),remote=cfg[slot];
      const unchanged=()=>JSON.stringify(list('collections'))===local&&
        JSON.stringify(read(localStorage,'pair',null))===JSON.stringify(initial);
      if(!unchanged())return 'changed';
      const step=syncStep(mode,{paired:initial?.code===token,remote:!!remote,dirty:initial?.hash!==hash,newer:initial?.rev!==remote?.rev});
      if(step==='code'||step==='gone')throw Error(step);
      const open=()=>crypto.subtle.decrypt({name:'AES-GCM',iv:from64(remote.iv)},key,from64(remote.data));
      if(step==='conflict'){
        // The same content on both sides is no conflict: this page was closed, or another tab wrote, before the check below ended.
        if(await open().then(signatureOf,()=>'')!==hash)return 'conflict';
        if(!unchanged())return 'changed';
        if(!write(localStorage,'pair',{code:token,rev:remote.rev,hash}))throw Error();
        return 'ok';
      }
      if(step==='receive'){
        const decoded=await open();
        const library=JSON.parse(new TextDecoder().decode(decoded));
        if(!Array.isArray(library)||!library.every(usable))throw Error();
        const digest=await signatureOf(decoded);
        if(!unchanged())return 'changed';
        if(saveLibrary(library))throw Error();
        if(!write(localStorage,'pair',{code:token,rev:remote.rev,hash:digest}))throw Error();
        return 'received';
      }
      if(step==='ok')return 'ok';
      if(bytes.length>512000)throw Error('large');
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=to64(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes));
      const record={iv:to64(iv),data,rev:to64(crypto.getRandomValues(new Uint8Array(16)))};
      const latest=await vault();
      if(!unchanged())return 'changed';
      // Often another tab of this browser just sent the same change. The next run tells that apart from a real conflict.
      if(latest[slot]?.rev!==remote?.rev)return 'changed';
      await configure({...latest,[slot]:record});
      // Store the new state at once: leaving the page during the check would lose the code, or look like a conflict later.
      const saved={code:token,rev:record.rev,hash};
      if(!write(localStorage,'pair',saved))throw Error();
      // Stash stores all plugin settings as one block, so a write from another device in the same instant can undo this one.
      await new Promise(done=>setTimeout(done,1500));
      const kept=(await vault())[slot]?.rev===record.rev;
      if(JSON.stringify(read(localStorage,'pair',null))!==JSON.stringify(saved))return 'changed';
      if(!kept){
        if(mode==='create')throw Error('gone');
        write(localStorage,'pair',initial);
        return 'conflict';
      }
      return JSON.stringify(list('collections'))===local?'ok':'again';
    }finally{busy=false;}
  }
  async function forget(code) {
    busy=true;
    try {
      const {slot}=await secret(code),{[slot]:copy,...rest}=await vault();
      if(copy) await configure(rest);
    } finally {busy=false;}
  }
  function Sync({t,items,onReceive,compact=false}) {
    const [status,show]=R.useState('');
    const [entry,type]=R.useState('');
    const [visible,reveal]=R.useState(false);
    // The button in use may be gone after a sync step. Focus then goes to the first button.
    const box=R.useRef(null),used=R.useRef(null);
    R.useEffect(()=>{
      const last=used.current;
      if(!last||status==='busy') return;
      used.current=null;
      if(document.activeElement===document.body) (last.isConnected&&last!==document.body?last:box.current.querySelector('button'))?.focus({preventScroll:true});
    });
    const paired=read(localStorage,'pair',null);
    const available=!!window.crypto?.subtle;
    const run=async(mode='auto',code,byHand=false)=>{
      if(!available||busy)return;
      if(byHand)used.current=document.activeElement;
      show('busy');
      try{
        let state=await exchange(mode,code);
        while(state==='again')state=await exchange('auto');
        if(state==='received'||state==='changed')onReceive(list('collections'));
        show(state);type('');
      }catch(e){show(['large','code','gone'].includes(e.message)?e.message:'failed');}
    };
    R.useEffect(()=>{
      if(!paired||!available)return;
      let timer;
      // The previous page may still be checking its own run. Its result never reaches this one, so ask again soon.
      const refresh=()=>{
        if(document.hidden)return;
        clearTimeout(timer);
        if(busy)timer=setTimeout(refresh,500);else run();
      };
      timer=setTimeout(refresh,550);
      const poll=setInterval(refresh,60000);
      document.addEventListener('visibilitychange',refresh);
      return ()=>{clearTimeout(timer);clearInterval(poll);document.removeEventListener('visibilitychange',refresh);};
    },[items,paired?.code,available]);
    R.useEffect(()=>{
      const update=e=>{
        if(e.key==='betterTag.collections')onReceive(list('collections'));
        if(e.key==='betterTag.pair'){reveal(false);show('changed');}
      };
      window.addEventListener('storage',update);return ()=>window.removeEventListener('storage',update);
    },[]);
    const msg={
      busy:t('Syncing…','Synchronisation…'),ok:t('Up to date','À jour'),received:t('Received','Reçu'),
      changed:t('Local changes pending','Modifications en attente'),conflict:compact?t('Conflict. Choose a version in Manage collections.','Conflit. Choisis une version dans Gérer les collections.'):
        t('Conflict. Choose a version.','Conflit. Choisis une version.'),
      code:t('Unknown pairing code','Code inconnu'),
      gone:t('Server copy missing. Disconnect, then enable sync again.','Copie du serveur absente. Déconnecte, puis réactive la synchro.'),large:t('Library exceeds 512 KB','Bibliothèque supérieure à 512 ko'),
      failed:t('Sync failed. Local data retained.','Échec de la synchro. Données locales conservées.')
    }[status];
    const join=()=>{
      if(!entry) show('code');
      else if(!items.length||confirm(t('Replace local collections with the paired library?','Remplacer les collections locales par la bibliothèque associée ?')))run('join',entry,true);
    };
    const button=(label,action,cls)=>h('button',{type:'button',className:'btn btn-sm btn-secondary bt-sync-'+cls+(status==='busy'?' disabled':''),'aria-disabled':status==='busy',onClick:()=>{if(status!=='busy')action();}},label);
    if(compact)return paired?h('small',{className:'bt-sync-note'},t('Sync · ','Synchro · '),!available?'HTTPS':
      status==='conflict'?h('a',{href:base+route+'?view=collections'},msg):msg):null;
    return h('section',{className:'bt-sync',ref:box},
      h('strong',null,t('Device sync','Synchro entre appareils')),
      h('small',{'aria-live':'polite'},msg),
      !available?h('small',null,t('Use HTTPS or localhost to pair.','Utilise HTTPS ou localhost pour associer un appareil.')):
      paired?h(R.Fragment,null,
        button(t('Sync now','Synchroniser'),()=>run('auto',undefined,true),'now'),
        button(visible?t('Hide code','Masquer le code'):t('Show code','Afficher le code'),()=>reveal(!visible),'reveal'),
        visible&&h('input',{readOnly:true,className:'text-input form-control bt-code',value:paired.code,onClick:e=>e.target.select(),'aria-label':t('Private pairing code','Code privé')}),
        status==='conflict'&&['pull','push'].map(mode=>h('span',{key:mode},button(mode==='pull'?t('Use server version','Garder le serveur'):t('Use this device','Garder cet appareil'),()=>{
          if(confirm(mode==='pull'?t('Replace the collections on this device with the server version?','Remplacer les collections de cet appareil par la version du serveur ?'):
            t('Replace the server version with the collections on this device?','Remplacer la version du serveur par les collections de cet appareil ?')))run(mode,undefined,true);
        },mode))),
        button(t('Disconnect','Déconnecter'),async()=>{
          if(!confirm(t('Keep a local copy and disconnect? Save the code first.','Garder une copie locale et déconnecter ? Conserve le code avant de continuer.')))return;
          if(confirm(t('Also delete the encrypted server copy? Other paired devices will stop syncing. Cancel keeps it.',
            'Supprimer aussi la copie chiffrée du serveur ? Les autres appareils associés ne seront plus synchronisés. Annuler la conserve.'))){
            used.current=document.activeElement;show('busy');
            try {await forget(paired.code);} catch {return show('failed');}
          }
          used.current??=document.activeElement;
          localStorage.removeItem('betterTag.pair');reveal(false);show('off');
        },'disconnect')):
      h(R.Fragment,null,
        button(t('Enable sync','Activer la synchro'),()=>run('create',hex(crypto.getRandomValues(new Uint8Array(32))),true),'enable'),
        h('input',{className:'text-input form-control bt-code',type:'password',autoComplete:'off',placeholder:t('Pairing code','Code d’association'),'aria-label':t('Pairing code','Code d’association'),value:entry,onChange:e=>type(e.target.value.trim()),onKeyDown:e=>{if(e.key==='Enter')join();}}),
        button(t('Pair','Associer'),join,'join')),
      h('small',null,t('Only collections sync. Keep your code private.','Seules les collections sont synchronisées. Garde le code privé.')));
  }
  const {Manager,SceneEditor}=window.BetterTagManager({R,h,read,write,request:syncRequest,librarySize,reset:()=>{directory=null;},base,french,list,
    // Read afresh: a tag may have been created on Stash's own pages since the last read.
    directory:()=>tagDirectory(api.utils.StashService.getClient(),true)});
  function LibraryLinks({tags=false,collections=false,onLanguage=()=>{}}) {
    const [,update]=R.useReducer(n=>n+1,0);
    const fr=french();
    const link=(href,label,current=false,extra={})=>h('a',{href:base+href,
      className:'btn btn-sm '+(current?'btn-primary':'btn-secondary'),
      'aria-current':current?'page':undefined,...extra},label);
    return h('nav',{lang:fr?'fr':'en',className:'bt-library-links d-flex flex-wrap align-items-center mb-3 mt-2',
      style:{gap:'.5rem'},'aria-label':'Better Filter'},
      tags&&h('strong',{className:'mr-2'},'Better Filter'),
      link(route,fr?'Gestion':'Management',!tags&&!collections),
        link(route+'?view=collections','Collections',collections),
      link('/tags',fr?'Gérer les étiquettes':'Manage tags',tags,{'data-bt-tags':true}),
      link('/scenes',fr?'Classer par étiquettes':'Rank by tags',false,{onClick:e=>{
        if(plainClick(e))write(sessionStorage,'openWeights',true);
      }}),
      languageButton(fr,()=>{onLanguage(saveLanguage(!fr));update();}));
  }
  api.patch.after('FilteredTagList',(...args)=>{
    const result=args.pop();
    return /^\/tags\/?$/.test(path())?h(R.Fragment,null,h(LibraryLinks,{tags:true}),result):result;
  });
  function Grid() {
    const t=(en,fr)=>french()?fr:en;
    const {search}=api.libraries.ReactRouterDOM.useLocation();
    const wanted=new URLSearchParams(search).get('view')==='collections';
    const [view,go]=R.useState(wanted?'collections':'overview');
    // The router keeps this page mounted when only the address parameter changes.
    R.useEffect(()=>go(v=>wanted?'collections':v==='collections'?'overview':v),[wanted]);
    // The page left before sets its own title once more on the next frame.
    R.useEffect(()=>{
      const name=()=>{document.title='Better Filter | Stash';};
      name();
      const frame=requestAnimationFrame(name);
      return ()=>cancelAnimationFrame(frame);
    },[]);
    const [items,setItems]=R.useState(()=>list('collections'));
    const [folder,filter]=R.useState('');
    const [error,warn]=R.useState('');
    const [editing,edit]=R.useState(null);
    const [version,update]=R.useReducer(n=>n+1,0);
    const shown=items.filter(x=>!folder||(folder==='*'?x.star:x.folder===folder.slice(1)));
    // After a move, an edit or a deletion the button used may be gone or detached. Keyboard focus goes on from this element.
    const back=R.useRef('');
    R.useEffect(()=>{
      if(editing||!back.current) return;
      if(document.activeElement===document.body) document.getElementById(back.current)?.focus();
      back.current='';
    });
    const drag=R.useRef(null);
    const file=R.useRef(null);
    function save(next) {
      const failed=saveLibrary(next,items);
      if(failed) {warn(failed==='otherTab'?t(...otherTab):t('Storage full','Stockage saturé'));return false;}
      setItems(next);edit(null);warn('');return true;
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
        if(data.version!==1||!Array.isArray(data.items)||!data.items.length||data.items.length>500||!data.items.every(validCollection))throw Error();
        const names=new Set(items.map(x=>x.name));
        const incoming=data.items.map((x,i)=>{
          let name=x.name,n=2;while(names.has(name))name=x.name+' ('+(n++)+')';names.add(name);
          return {...x,name,id:'custom-'+Date.now()+'-'+i};
        });
        if(confirm(t('Add collections from a trusted file? ','Ajouter les collections d’un fichier de confiance ? ')+incoming.length)){
          save([...items,...incoming]);filter('');
        }
      }catch{warn(t('Invalid collection file','Fichier de collections invalide'));}
    }
    const btn=(label,onClick,props={})=>h('button',{type:'button',className:'btn btn-secondary btn-sm',onClick,...props},label);
    // Stored results can hold thousands of ids. Read them once, not on each key press in the edit form.
    const results=R.useMemo(()=>new Map(items.map(({id})=>{
      const saved=read(localStorage,'result.'+id,null);
      const data=Array.isArray(saved?.ids)&&[saved.count,saved.bytes,saved.at].every(Number.isFinite)?saved:null,ids=data?.ids||[];
      const seen=new Set(list('seen.'+id,ids));
      return [id,{data,ids,fresh:ids.filter(n=>!seen.has(n)).length}];
    })),[items,version]);
    function card(x){
      const {data,ids,fresh}=results.get(x.id);
      const cover=ids.includes(x.cover)?x.cover:ids[0];
      const index=items.indexOf(x),place=shown.indexOf(x);
      const title=t('Open','Ouvrir');
      const arrow=(step,id,label,name)=>{
        const next=shown[place+step];
        return btn(label,()=>{back.current=id+x.id;if(next)move(x.id,items.indexOf(next));},
          {id:id+x.id,className:'btn btn-secondary btn-sm'+(next?'':' disabled'),'aria-disabled':!next,'aria-label':name+x.name});
      };
      return h('article',{key:x.id,draggable:!editing,onDragStart:e=>{drag.current=x.id;e.dataTransfer.setData('text/plain',x.id);},
        onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();move(drag.current,index);drag.current=null;},onDragEnd:()=>drag.current=null},
        cover&&h('img',{loading:'lazy',src:base+'/scene/'+cover+'/screenshot',alt:''}),
        h('div',{className:'bt-grid-body'},
          h('div',{className:'bt-row'},btn(x.star?'★':'☆',()=>replace({...x,star:!x.star}),{'aria-label':t('Favorite ','Favori ')+x.name,'aria-pressed':!!x.star}),h('h3',{className:'h6 mb-0 font-weight-bold'},x.name)),
          x.folder&&h('small',null,x.folder),x.description&&h('div',null,x.description),
          data?h(R.Fragment,null,h('span',null,data.count+(data.count===1?t(' scene',' scène'):t(' scenes',' scènes'))+' · '+librarySize(data.bytes,french())+(data.unknown?' + ?':'')),
            h('small',null,t('Last result ','Dernier résultat ')+new Date(data.at).toLocaleString(french()?'fr':'en')),
            fresh>0&&btn('+'+fresh+t(' new · Mark seen',(fresh===1?' nouveauté':' nouveautés')+' · Marquer comme vues'),()=>{
              if(write(localStorage,'seen.'+x.id,ids))update();else warn(t('Storage full','Stockage saturé'));
            })):h('small',null,t('Open to calculate','Ouvrir pour calculer')),
          h('div',{className:'bt-row'},
            btn(title,()=>{if(write(sessionStorage,'pending',x.id))location.assign(base+'/scenes');else warn(t('Storage unavailable','Stockage indisponible'));},{className:'btn btn-primary btn-sm bt-launch'}),
            ids.length>0&&btn(t('Random scene','Scène aléatoire'),()=>location.assign(base+'/scenes/'+ids[Math.floor(Math.random()*ids.length)])),
            btn(t('Edit','Modifier'),()=>{back.current='bt-edit-'+x.id;edit(x);},{id:'bt-edit-'+x.id,'aria-expanded':editing?.id===x.id}),
            btn(t('Duplicate','Dupliquer'),()=>{
              let name=x.name+' (2)',n=3;while(items.some(y=>y.name===name))name=x.name+' ('+(n++)+')';
              save([...items,{...x,id:'custom-'+Date.now(),name}]);
            }),
            btn(t('Delete','Supprimer'),()=>{
              const at=shown.indexOf(x),near=shown[at+1]||shown[at-1];
              if(dropCollection(x,items,t,save))back.current=near?'bt-delete-'+near.id:'bt-folder';
            },{id:'bt-delete-'+x.id,'aria-label':t('Delete ','Supprimer ')+x.name}),
            arrow(-1,'bt-up-','↑',t('Move up ','Monter ')),arrow(1,'bt-down-','↓',t('Move down ','Descendre '))),
          editing?.id===x.id&&h('form',{onSubmit:e=>{
            e.preventDefault();const name=editing.name.trim();
            if(!name||(name!==x.name&&nameTaken(name,items,t,x.id)))return warn(t('Choose a unique name','Choisis un nom unique'));
            if(data&&editing.cover&&editing.cover!==x.cover&&!ids.includes(editing.cover))
              return warn(t('This scene is not in the last result of the collection.','Cette scène n’est pas dans le dernier résultat de la collection.'));
            replace({...editing,name});filter('');
          }},...[['name',t('Name','Nom')],['folder',t('Folder','Dossier')],['description','Description'],['cover',t('Cover scene ID','ID de la scène de couverture')]].map(([k,label])=>
            h('label',{key:k},label,h('input',{className:'text-input form-control',autoFocus:k==='name',maxLength:k==='description'?500:80,value:editing[k]??'',onChange:e=>edit({...editing,[k]:k==='cover'?Number(e.target.value)||'':e.target.value})}))),
            h('button',{className:'btn btn-primary btn-sm'},t('Save','Enregistrer')),btn(t('Cancel','Annuler'),()=>{edit(null);warn('');}))));
    }
    return h('main',{className:'container bt-library',lang:french()?'fr':'en'},
      h('h2',null,'Better Filter'),h(LibraryLinks,{collections:view==='collections',
        onLanguage:saved=>{warn(saved?'':t('Storage unavailable','Stockage indisponible'));update();}}),
      view!=='collections'&&h(Manager,{t,items,view,go}),
      h('div',{hidden:view!=='collections'},
      h(Sync,{t,items,onReceive:next=>{setItems(next);edit(null);filter('');}}),
      h('p',null,t('Create collections in Scenes. Open one to refresh its results.','Crée tes collections dans Scènes. Ouvre une collection pour actualiser ses résultats.')),
      h('div',{className:'bt-row'},h('a',{className:'btn btn-primary btn-sm',href:base+'/scenes'},t('Scenes','Scènes')),
        h('select',{id:'bt-folder',className:'btn-secondary form-control form-control-sm','aria-label':t('Show','Afficher'),value:folder,onChange:e=>filter(e.target.value)},
          h('option',{value:''},t('All folders','Tous les dossiers')),h('option',{value:'*'},t('Favorites','Favoris')),
          ...[...new Set(items.map(x=>x.folder).filter(Boolean))].map(v=>h('option',{key:v,value:'/'+v},v))),
        btn(t('Export JSON','Exporter JSON'),exportFile,{disabled:!items.length}),
        btn(t('Import JSON','Importer JSON'),()=>file.current.click()),
        h('input',{ref:file,type:'file',hidden:true,accept:'.json',onChange:importFile}),
        btn(t('Restore previous version','Restaurer la version précédente'),()=>{
          const prior=list('backup',null);
          if(prior&&confirm(t('Restore previous collections?','Restaurer les collections précédentes ?'))){save(prior);filter('');}
        },{disabled:!list('backup',null)})),
      error&&h('p',{role:'alert'},error),
      !shown.length&&h('p',null,t('No collections','Aucune collection')),
      h('div',{className:'bt-grid'},...shown.map(card))));
  }
  api.register.route(route,Grid);
  api.patch.before('MainNavBar.MenuItems',props=>{
    const {Bootstrap,ReactRouterDOM}=api.libraries;
    const icon=h('svg',{className:'svg-inline--fa fa-icon nav-menu-icon d-block d-xl-inline mb-2 mb-xl-0',width:'1em',height:'1em',viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:2,'aria-hidden':true},
      h('path',{d:'M2 3h10l10 10-9 9L2 11Z',strokeLinejoin:'round'}),h('circle',{cx:7,cy:8,r:1.5}));
    const tile=h(Bootstrap.Nav.Link,{key:route,as:'div',eventKey:route,className:'col-4 col-sm-3 col-md-2 col-lg-auto'},
      h(ReactRouterDOM.NavLink,{to:route,exact:true,isActive:(match,loc)=>!!match||/^\/tags(?:\/|$)/.test(loc.pathname),activeClassName:'active',className:'btn minimal p-4 p-xl-2 d-flex d-xl-inline-block flex-column justify-content-between align-items-center'},icon,h('span',null,'Better Filter')));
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
  // Stash's saved filters as one-tap buttons. The native menu next to them still renames and deletes them.
  function SavedList({filter,onPick}) {
    const {data}=api.GQL.useFindSavedFiltersQuery({variables:{mode:'SCENES'}});
    const items=(data?.findSavedFilters||[]).flatMap(item=>{
      try {
        const next=filter.clone();
        next.configureFromSavedFilter(item);
        next.currentPage=filter.currentPage;
        const on=next.makeQueryParameters()===filter.makeQueryParameters();
        return [{item,next,on}];
      } catch(e) {return [];}
    });
    if(!items.length) return null;
    return h('div',{className:'bt-saved-list'},...items.map(({item,next,on})=>
      h('button',{key:item.id,type:'button','aria-pressed':on,className:'btn btn-sm '+(on?'btn-primary':'btn-secondary'),
        onClick:()=>onPick(next.changePage(1))},item.name)));
  }
  function Panel({toolbar,savedFilters,active,status,apply,renew,tracks,fr,language}) {
    const [draft,set]=R.useState(active?.draft||empty);
    // The number makes a repeated error a new element, so it is announced again.
    const [{error,times},alarm]=R.useState({error:'',times:0});
    const warn=id=>alarm(old=>id||old.error?{error:id,times:old.times+1}:old);
    const form=R.useRef(null),pressed=R.useRef(null);
    // When the button just used is gone, keyboard focus goes to a control of the same row, or to the panel title.
    R.useEffect(()=>{
      const last=pressed.current;
      if(!last||last.button.isConnected) return;
      pressed.current=null;
      if(document.activeElement!==document.body) return;
      const row=last.row?.isConnected&&last.row;
      // A text field would swallow the shortcuts of Stash, and a collection button would open that collection on Enter.
      (row&&(last.to?row.querySelector(last.to):row.matches('.bt-collections')?form.current.querySelector('.bt-open-collections'):
        row.querySelector('.bt-add-tag')||row.querySelector('button'))||
        form.current.querySelector('.bt-toggle')).focus({preventScroll:true});
    });
    const invalid=id=>error===id?{'aria-invalid':true,'aria-describedby':'bt-alert'}:{};
    const t=(en,frText)=>fr?frText:en;
    const {filter,setFilter,listSelect}=toolbar;
    const intl=api.libraries.Intl.useIntl();
    function submit(value,refresh=false,skipPage=false,fields=value) {
      let range;
      try {range=storageOptions(value);} catch(e) {warn(e.message);return;}
      warn(''); set(fields);
      listSelect.onSelectNone();
      if (!skipPage&&range?.tags&&range.tags.order!=='native') {
        const next=filter.setSortBy('filesize');
        next.sortDirection=range.tags.order;
        setFilter(next);
      } else if (!skipPage && filter.currentPage!==1) setFilter(filter.changePage(1));
      apply(range?{draft:value,range}:null,refresh);
    }
    // Change only these values of the active filter. Fields typed elsewhere stay pending.
    const part=values=>submit({...(active?.draft||empty),...values},false,false,{...draft,...values});
    // A tag ranking is applied from its own tab only.
    const applied={...draft,ranking:active?.draft.ranking};
    const submitFields=()=>submit(applied,false,false,draft);
    const unranked=(draft.ranking?.slots.some(s=>s.id)||active?.range.tags)&&JSON.stringify(draft.ranking)!==JSON.stringify(applied.ranking)&&
      h('small',null,t('The tag ranking is not applied yet, so it is not saved.','Le classement par étiquettes n’est pas encore appliqué, il n’est donc pas enregistré.'));
    function sort(direction,field='filesize') {
      const next=filter.setSortBy(field);
      next.sortDirection=direction;
      if(active?.range.tags) submit(nativeRanking(active.draft),false,true);
      setFilter(next);
    }
    const current=filter.criteriaFor('created_at')[0];
    const organized=filter.criteriaFor('organized')[0];
    const inbox=organized?.value==='false'&&filter.sortBy==='created_at'&&filter.sortDirection==='DESC';
    // Newest scenes still to organize. Other criteria stay, so it combines with them.
    function toggleInbox() {
      if(inbox) {listSelect.onSelectNone();setFilter(filter.replaceCriteria('organized',[]).changePage(1));return;}
      const c=filter.makeCriterion('organized');
      c.value='false';
      const kept=filter.replaceCriteria('organized',[c]).changePage(1);
      listSelect.onSelectNone();
      if(active?.range.tags) submit(nativeRanking(active.draft),false,true);
      const next=kept.setSortBy('created_at');
      next.sortDirection='DESC';
      setFilter(next);
    }
    function removeCriterion(c) {
      const next=filter.clone(),index=filter.criteria.indexOf(c);
      next.criteria=next.criteria.filter((x,i)=>i!==index);
      listSelect.onSelectNone();
      setFilter(next.changePage(1));
    }
    function reset() {
      const next=updateDate(filter,null);
      next.criteria=[];
      switchTab('filters');open(false);choose({});
      setFilter(next);
      submit(empty,false,true);
    }
    const [rule,remember]=R.useState(()=>read(sessionStorage,'period',null));
    const [fold,foldBar]=R.useState(()=>read(localStorage,'fold',false));
    const [presets,save]=R.useState(()=>list('presets'));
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
    const selected=listSelect.hasSelection||listSelect.selectedIds?.size>0;
    // Refresh only the relative criterion we created. Respect edits in Stash and wait for the end of a selection.
    R.useEffect(()=>{
      if ((!period&&!monthly)||selected) return;
      function tick() {
        if (document.visibilityState==='visible' && current.value.value!==(monthly?monthStart():since(period)))
          added(monthly?{month:true}:{days:period});
      }
      tick();
      const timer=setInterval(tick,30000);
      document.addEventListener('visibilitychange',tick);
      return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[period,monthly,signature,filter,selected]);
    const [library,setLibrary]=R.useState(()=>list('collections'));
    const [tab,selectTab]=R.useState(()=>{
      const saved=read(localStorage,'tab',active?.draft.smart?'collections':'filters');
      return ['tags','collections'].includes(saved)?saved:'filters';
    });
    function switchTab(id){write(localStorage,'tab',id);selectTab(id);warn('');}
    const [title,setTitle]=R.useState('');
    const [updated,tell]=R.useState(false);
    const [flags,choose]=R.useState(()=>active?.draft.smart||{});
    const [minutes,frequency]=R.useState(()=>read(localStorage,'interval',5));
    const smart=active?.draft.smart;
    const templates=recipes(t);
    const currentItem=[...templates,...library].find(x=>x.id===smart?.id);
    const collectionName=currentItem?.name||smart?.name;
    const isCustom=library.some(x=>x.id===smart?.id);
    const refreshAt=R.useRef(Date.now());
    R.useEffect(()=>{
      if(!smart) return;
      if(status.at) refreshAt.current=status.at;
      function refresh() {
        const now=Date.now();
        if(status.count==null&&!status.failed) return;
        if(!due(now,refreshAt.current,minutes,document.visibilityState==='visible',selected)) return;
        refreshAt.current=now;
        if(status.failed) apply({...active},true);else renew();
      }
      const timer=setInterval(refresh,10000);
      document.addEventListener('visibilitychange',refresh);
      return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
    },[active,status,minutes,selected]);
    function ordering(value) {
      const rank=weights(value.ranking);
      const scored=rank&&rank.order!=='native';
      return {date:matches?rule:current?{fixed:JSON.parse(signature)}:null,sort:scored?'filesize':filter.sortBy,
        direction:scored?rank.order:filter.sortDirection};
    }
    function snapshot(value) {
      const {smart:ignored,...clean}=value;
      return {draft:clean,...ordering(value),query:filter.searchTerm||'',native:filter.makeSavedFilter(),flags:{}};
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
      else {choose({});part({smart:null});}
    }
    function persist(next) {
      const failed=saveLibrary(next,library);
      if(failed){warn(failed);return false;}
      setLibrary(next);warn('');return true;
    }
    function saveCollection(replace=false) {
      const label=title.trim()||(replace?collectionName:'');
      if(!label||(!(replace&&label===collectionName)&&nameTaken(label,library,t,replace?smart.id:null)))
        return warn('collectionName');
      try {
        storageOptions(applied);
        const id=replace?smart.id:'custom-'+Date.now();
        const item={...(replace?currentItem:{}),...snapshot(applied),id,name:label,flags:{
          multi:!!flags.multi,french:!!flags.french,uhd:!!flags.uhd,untagged:!!flags.untagged
        }};
        if(!persist(replace?library.map(x=>x.id===id?item:x):[...library,item])) return;
        // With new rules, scenes already in the library are not new. The next result sets the baseline again.
        if(replace&&rulesOf(item)!==rulesOf(currentItem)) localStorage.removeItem('betterTag.seen.'+id);
        loadCollection(item);tell(replace);
      } catch(e) {warn(e.message);}
    }
    function removeCollection(item) {
      if(dropCollection(item,library,t,persist)&&smart?.id===item.id) leave();
    }
    const bpNeeded=smart?.multi||smart?.french;
    const partial=!tracks||tracks.unavailable||tracks.pending||tracks.errors;
    function collectionUI() {
      const condition=(key,label)=>h('label',{key},h('input',{type:'checkbox',checked:!!flags[key],
        onChange:()=>choose({...flags,[key]:!flags[key]})}),label);
      return h('section',{className:'bt-collections'},
        h('div',{className:'bt-row'},
          h('strong',null,t('Smart collections','Collections intelligentes')),
          h('a',{className:'btn btn-sm btn-primary bt-grid-link',href:base+route+'?view=collections'},t('Manage collections','Gérer les collections')),
          h('small',null,t('Opening a collection replaces the current filters. Exit restores them.',
            'Ouvrir une collection remplace les filtres actuels. Quitter les rétablit.')),
          h('label',null,t('Auto refresh','Actualisation'),
            h('select',{value:minutes,className:'btn-secondary form-control form-control-sm',onChange:e=>{
              const n=Number(e.target.value);frequency(n);write(localStorage,'interval',n);
            }},...[1,5,15,30].map(n=>h('option',{key:n,value:n},n+' min'))))),
        h('div',{className:'bt-recipes'},...templates.map(p=>h('button',{key:p.id,type:'button',
          'data-recipe':p.id,'aria-pressed':smart?.id===p.id,className:'btn btn-sm '+(smart?.id===p.id?'btn-primary':'btn-secondary'),
          onClick:()=>loadCollection(p)},p.name))),
        library.length>0&&h('div',{className:'bt-row'},...library.map(p=>h('span',{key:p.id,className:'btn-group'},
          button(p.name,()=>loadCollection(p),smart?.id===p.id,'bt-custom'),
          h('button',{type:'button',className:'btn btn-sm btn-secondary','aria-label':t('Delete ','Supprimer ')+p.name,
            onClick:()=>removeCollection(p)},'×')))),
        h('div',{className:'bt-row'},
          h('strong',null,t('Save current filters','Enregistrer les filtres actuels')),
          h('span',null,t('Also require:','Exiger aussi :')),
          condition('uhd','4K+'),condition('untagged',t('No tags','Sans étiquette')),
          condition('multi',t('Multi-audio','Audio multiple')),condition('french',t('French subs','Sous-titres FR')),
          h('input',{className:'text-input form-control form-control-sm bt-collection-name',placeholder:t('Collection name','Nom de la collection'),'aria-label':t('Collection name','Nom de la collection'),...invalid('collectionName'),
            value:title,maxLength:55,onChange:e=>setTitle(e.target.value),onKeyDown:e=>{
              if(e.key==='Enter'){e.preventDefault();saveCollection();}
            }}),
          button(t('Create','Créer'),()=>saveCollection(),undefined,'bt-create'),
          isCustom&&button(t('Update collection','Mettre à jour la collection'),()=>saveCollection(true),undefined,'bt-update'),
          unranked,
          updated&&h('small',{role:'status'},t('Collection updated','Collection mise à jour'))),
        h('small',null,t('Includes Stash search, native criteria, Better Filter filters and the checked options. Changes require saving.',
          'La collection reprend la recherche, les critères Stash, les filtres Better Filter et les options cochées. Enregistre pour conserver les modifications.')),
        smart&&h('div',{className:'bt-row'},
          button(t('Exit collection','Quitter la collection'),leave,undefined,'bt-leave'),
          h('small',null,selected?t('Refresh paused during selection','Actualisation suspendue pendant la sélection'):
            status.at?t('Last check ','Dernière vérification ')+new Date(status.at).toLocaleTimeString(fr?'fr':'en'):
            status.failed?t('Refresh failed','Échec de l’actualisation'):t('Refreshing…','Actualisation…'))),
        bpNeeded&&!partial&&h('small',{className:'bt-index'},
          t('Embedded tracks from BetterPlayer’s indexed MKV files.','Pistes intégrées des MKV indexés par BetterPlayer.')));
    }
    // Start from storage, not from this tab's copy: another tab may have saved shortcuts since.
    function keep(change) {
      const items=change(list('presets'));
      if(!write(localStorage,'presets',items)) return warn('storage');
      save(items);warn('');
    }
    function savePreset() {
      try {storageOptions(applied);} catch(e) {warn(e.message);return;}
      const label=name.trim();
      if(!label || list('presets').some(p=>p.name===label)) return warn('name');
      keep(saved=>[...saved,{name:label,draft:{...applied,smart:null},...ordering(applied)}]);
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

    // selected is true or false for choices, undefined for plain actions.
    function button(label,action,selected,classes='',props) {
      return h('button',{type:'button','aria-pressed':selected,className:'btn btn-sm '+(selected?'btn-primary':'btn-secondary')+' '+classes,onClick:action,...props},label);
    }
    const plain={'aria-pressed':undefined};
    const input=(key,title)=>h('input',{className:'text-input form-control form-control-sm',inputMode:'decimal',
      value:draft[key],placeholder:title,'aria-label':title,maxLength:33,...invalid('number'),
      onChange:e=>set({...draft,[key]:e.target.value,exclusive:key==='min'?false:draft.exclusive})});
    function ageUI() {
      const field=(key,label)=>h('input',{className:'text-input form-control form-control-sm',inputMode:'numeric',maxLength:3,
        value:draft.age?.[key]||'',placeholder:label,'aria-label':t('Performer age ','Âge du performer ')+label,'data-age':key,...invalid('age'),
        onChange:e=>set({...draft,age:{min:'',max:'',...draft.age,[key]:e.target.value}})});
      return h('span',{className:'bt-range',title:t('Age on the production date, or the release date if missing. Scenes without a date or a known birthdate are left out.',
        'Âge à la date de production, sinon à la date de sortie. Les scènes sans date ou sans date de naissance connue sont ignorées.')},
        field('min','Min'),field('max','Max'),
        button(t('Apply age','Appliquer l’âge'),submitFields,true,'bt-apply-age',plain));
    }
    const labels=fr?['Mo','Go','Mio','Gio']:['MB','GB','MiB','GiB'];
    const chips=[
      active?.range.logic&&[t('Groups','Groupes'),()=>part({logic:null})],
      (active?.draft.min||active?.draft.max)&&[t('Size','Taille'),()=>part({min:'',max:'',exclusive:false})],
      active?.draft.storage&&[t('Storage','Stockage'),()=>part({storage:null})],
      active?.range.video&&[t('Video','Vidéo')+' ('+active.draft.video.length+')',()=>part({video:[]})],
      active?.range.tags&&[t('Tags','Étiquettes'),()=>part({ranking:null})],
      current&&[t('Added','Ajout'),()=>added(null)],
      active?.range.age&&[t('Performer age ','Âge ')+(active.range.age.hi==null?'≥ '+active.range.age.lo:
        active.range.age.lo+' – '+active.range.age.hi),()=>part({age:null})],
      smart&&[collectionName,leave],
      ...filter.criteria.filter(c=>c!==current).map(c=>[c.getLabel(intl),()=>removeCriterion(c),()=>toolbar.showEditFilter(c.criterionOption.type)])
    ].filter(Boolean);
    const row=(label,...controls)=>h('div',{className:'bt-line',role:'group','aria-label':label},
      h('span',{className:'bt-line-label'},label),h('div',{className:'bt-line-body'},...controls));
    function filterUI() {
      return h('div',{className:'bt-filters'},
        row(t('Quick filter','Filtre rapide'),
          button(t('New, not organized','Nouveautés non organisées'),toggleInbox,inbox,'bt-inbox')),
        savedFilters!==undefined&&row(t('Saved filters','Filtres enregistrés'),
          h(SavedList,{filter,onPick:next=>{listSelect.onSelectNone();setFilter(next);}}),
          savedFilters&&h('span',{className:'bt-stash-saved',style:{'--bt-label':JSON.stringify(t('Manage','Gérer'))}},savedFilters)),
        savedFilters!==undefined&&row(t('Criteria','Critères'),
          // Same funnel as the Stash toolbar button this replaces, so it stays recognizable.
          h('button',{type:'button',className:'btn btn-sm btn-secondary bt-stash-filter',
            title:t('Open the full Stash filter window','Ouvrir la fenêtre de filtres complète de Stash'),onClick:()=>toolbar.showEditFilter()},
            h(api.components.Icon,{icon:api.libraries.FontAwesomeSolid.faFilter}),
            h('span',null,t('Advanced Stash filters','Filtres Stash avancés')+(filter.count()?' ('+filter.count()+')':''))),
          // Each button opens Stash's own editor on that criterion.
          ...[['tags','Tags','Étiquettes'],['performers','Performers','Performers'],['studios','Studio','Studio'],['rating100','Rating','Note'],
            ['duration','Duration','Durée'],['resolution','Resolution','Résolution'],['path','Path','Chemin']].map(([type,en,frText])=>
            button(t(en,frText),()=>toolbar.showEditFilter(type),filter.criteriaFor(type).length>0,'bt-criterion-'+type))),
        row(t('Size','Taille'),
          ...[[0,'','500'],[1,'5',''],[1,'10',''],[1,'20','']].map(([unit,min,max])=>
            button((min?'≥ ':'≤ ')+(min||max)+' '+labels[unit],()=>part({unit,min,max,exclusive:false}),
              active?.draft.unit===unit&&active.draft.min===min&&active.draft.max===max)),
          h('span',{className:'bt-range',title:t('Sum of indexed video files, inclusive bounds','Somme des fichiers vidéo indexés, bornes incluses')},
            draft.exclusive&&h('span',null,'>'),input('min','Minimum'),input('max','Maximum'),
            h('select',{className:'btn-secondary form-control form-control-sm','aria-label':t('Unit','Unité'),value:draft.unit,
              onChange:e=>set({...draft,unit:Number(e.target.value),exclusive:false})},labels.map((l,i)=>h('option',{key:i,value:i},l))),
            h('button',{className:'btn btn-sm btn-primary',type:'submit'},t('Apply','Appliquer')),
            (draft.min||draft.max)&&button(t('Clear','Effacer'),()=>part({min:'',max:'',exclusive:false})))),
        row(t('Added','Ajout'),
          ...[1,7,30].map(days=>button(days===1?t('Today','Aujourd’hui'):days+t(' days',' jours'),()=>added({days}),period===days)),
          h('select',{className:'btn-secondary form-control form-control-sm','aria-label':t('Added','Ajout'),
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
              h('label',{key:label},label,h('input',{type:'date',className:'text-input form-control form-control-sm',value:val,
                min:'0001-01-01',max:'9999-12-30',onChange:e=>change(e.target.value),
                onKeyDown:e=>{
                  if(e.key!=='Enter') return;
                  e.preventDefault();
                  pressed.current={button:e.target,row:e.target.closest('.bt-line-body'),to:'select'};
                  calendarApply();
                }}))),
            button(t('Apply dates','Valider les dates'),calendarApply,true,'',plain),
            button(t('Cancel','Annuler'),()=>{open(false);warn('');}))),
        row(t('Performer age','Âge du performer'),ageUI()),
        row(t('Sort by','Trier par'),
          ...['ASC','DESC'].map((d,i)=>button((i?'↓ ':'↑ ')+t('Size','Taille'),()=>sort(d),filter.sortBy==='filesize'&&filter.sortDirection===d)),
          button(t('Newest added first','Ajoutées récemment'),()=>sort('DESC','created_at'),filter.sortBy==='created_at'&&filter.sortDirection==='DESC')),
        row(t('Shortcuts','Raccourcis'),
          ...presets.map(p=>h('span',{key:p.name,className:'btn-group'},
            button(p.name,()=>restore(p)),h('button',{type:'button',className:'btn btn-sm btn-secondary',
              'aria-label':t('Delete ','Supprimer ')+p.name,onClick:()=>{
                if(window.confirm(t('Delete this shortcut? ','Supprimer ce raccourci ? ')+p.name)) keep(saved=>saved.filter(x=>x.name!==p.name));
              }},'×'))),
          h('div',{key:'save',className:'bt-save'},
            h('input',{className:'text-input form-control form-control-sm',value:name,maxLength:40,
              placeholder:t('Shortcut name','Nom du raccourci'),'aria-label':t('Shortcut name','Nom du raccourci'),...invalid('name'),
              onChange:e=>rename(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();savePreset();}}}),
            button(t('☆ Save','☆ Enregistrer'),savePreset)),
          unranked,
          (filter.searchTerm||filter.criteria.some(c=>c!==current))&&h('small',null,t('Shortcuts leave out the search and Stash criteria. Use a collection to keep them.',
            'Les raccourcis ne gardent ni la recherche ni les critères Stash. Utilise une collection pour les garder.'))));
    }
    const filtering=filter.count()||active?.range.age||active?.draft.min||active?.draft.max||current||active?.range.logic||active?.range.video||active?.draft.storage;
    return h('form',{className:'bt-size'+(fold?' bt-fold':''),lang:fr?'fr':'en',ref:form,onClickCapture:e=>{
      const button=e.target.closest('button');
      pressed.current=button&&form.current.contains(button)&&{button,row:button.closest('.bt-line-body,.bt-tags,.bt-collections')};
      // Not in the capture phase: a render there would undo the tick of a checkbox.
    },onClick:e=>{if(!e.target.closest('.bt-update'))tell(false);},onSubmit:e=>{e.preventDefault();if(tab==='tags')submit(draft);else submitFields();}},
      button([h('span',{key:0,'aria-hidden':true},fold?'▸ ':'▾ '),'Better Filter'],toggle,undefined,'bt-toggle',{'aria-expanded':!fold}),
      fold&&current&&h('span',null,period===1?t('Today','Aujourd’hui'):period?period+t(' days',' jours'):
        matches&&rule.from?rule.from+' → '+rule.to:current.value.value),
      h(Sync,{t,items:library,onReceive:setLibrary,compact:true}),
      smart&&h('span',{className:'bt-current'},collectionName,' · ',minutes+' min'),
      active&&h('span',{className:'bt-status',role:'status'},
        (active.range.tags?(active.range.tags.order!=='native'&&filter.sortBy==='filesize'?
          t('Relevance · ','Pertinence · '):t('Tag score · ','Score par étiquettes · ')):'')+
        (active.draft.storage?t('Storage · ','Stockage · '):'')+(active.draft.min||active.draft.max?(active.draft.exclusive?'> ':'')+(active.draft.min||'0')+' – '+(active.draft.max||'∞')+' '+labels[active.draft.unit]+' · ':''),
        status.missingTag?t('Tag unavailable','Étiquette indisponible'):status.failed?t('Load failed','Échec du chargement'):status.count!=null?
          status.count+(status.count===1?t(' scene',' scène'):t(' scenes',' scènes'))+
            (status.unknown?' · '+status.unknown+t(' unknown excluded',status.unknown===1?' inconnue exclue':' inconnues exclues'):'')+
            (status.ageless?' · '+status.ageless+t(' without known age excluded',' sans âge connu exclue'+(status.ageless===1?'':'s')):''):
          status.total!=null?status.n+' / '+status.total:'…'),
      active&&button(t('Refresh','Actualiser'),()=>submit(active.draft,true)),
      chips.length>0&&h('span',{className:'bt-chips'},...chips.map(([label,remove,edit],i)=>edit?
        h('span',{key:i,className:'btn-group bt-native-chip'},
          h('button',{type:'button',onClick:edit,title:t('Edit this filter','Modifier ce filtre'),className:'btn btn-sm btn-outline-info'},label),
          h('button',{type:'button',onClick:remove,'aria-label':t('Remove ','Retirer ')+label,className:'btn btn-sm btn-outline-info'},'×')):
        h('button',{type:'button',key:i,onClick:remove,className:'btn btn-sm btn-outline-info'},label+' ×'))),
      h('div',{className:'bt-head-end'},
        chips.length>0&&button(t('Reset','Réinitialiser'),reset,undefined,'bt-reset'),
        languageButton(fr,()=>saveLanguage(!fr)?language(!fr):warn('storage'))),
      !fold&&h('div',{className:'bt-tabs',role:'group','aria-label':'Better Filter'},
        ...[['filters',t('Filters','Filtres'),filtering],['tags',t('Rank by tags','Classer par étiquettes'),active?.range.tags],['collections','Collections',smart]].map(([id,label,on])=>
          h('button',{key:id,type:'button','aria-pressed':tab===id,className:'bt-open-'+id,onClick:()=>switchTab(id)},label,on?' •':''))),
      error&&h('span',{key:'alert'+times,id:'bt-alert',role:'alert'},({
        otherTab:t(...otherTab),
        collectionName:t('Choose a unique collection name.','Choisis un nom de collection unique.'),
        collection:t('Check the collection filters.','Vérifie les filtres de la collection.'),
        criteria:t('Cannot restore a native filter.','Impossible de restaurer un filtre natif.'),
        logic:t('Complete at least one active rule and check the groups.','Complète au moins une règle active et vérifie les groupes.'),
        conflict:t('Conflicting rules in an AND group.','Règles incompatibles dans un groupe ET.'),
        video:t('Check video values. Use positive numbers and ratios such as 16:9.','Vérifie les valeurs vidéo. Utilise des nombres positifs et des ratios comme 16:9.'),
        mode:t('Check tag roles (10 max).','Vérifie les rôles des étiquettes (10 maximum).'),
        duplicate:t('Select each tag only once.','Choisis chaque étiquette une seule fois.'),
        percent:t('Use whole numbers from 0 to 100.','Utilise des nombres entiers de 0 à 100.'),
        zero:t('Give at least one selected tag a positive weight.','Donne un poids positif à au moins une étiquette choisie.'),
        target:t('Choose a target bitrate above zero.','Choisis un débit cible supérieur à zéro.'),
        age:t('Use whole ages from 18.','Utilise un âge entier à partir de 18.'),
        range:t('Minimum exceeds maximum.','Le minimum dépasse le maximum.'),
        dates:t('Choose a valid start and end date.','Choisis une date de début et une date de fin valides.'),
        storage:t('Browser storage unavailable.','Stockage du navigateur indisponible.'),
        name:t('Choose a new shortcut name.','Choisis un nom de raccourci unique.')
      })[error]||t('Use a positive number or zero.','Saisis un nombre positif ou zéro.')),
      !fold&&bpNeeded&&partial&&h('small',{className:'bt-index'},t('BetterPlayer index missing or incomplete. Only known matches are shown.',
        'Index BetterPlayer absent ou incomplet. Seules les correspondances connues sont affichées.')),
      !fold&&listSelect.selectedIds?.size>0&&h(SceneEditor,{selected:listSelect.selectedIds,t}),
      !fold&&tab==='filters'&&filterUI(),
      !fold&&tab==='tags'&&h(TagEditor,{draft:draft.ranking?draft:{...draft,ranking:initialTags()},set,submit,active,t,fr,button}),
      !fold&&tab==='collections'&&collectionUI());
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
    const [fr,language]=R.useState(french);
    const cache=R.useRef({});
    const tracks=params[0].bp?.data;
    const index=active?.range.smart?.multi||active?.range.smart?.french?tracks:null;
    const client=R.useMemo(()=>active?scopedClient(parent,active.range,cache.current,report,index):parent,
      [parent,active,index?.items,index?.pending,index?.cursor,index?.unavailable]);
    const apply=(value,refresh)=>{if(refresh){cache.current.key=null;directory=null;}write(sessionStorage,'size',value?.draft||null);report({});setActive(value);};
    // Ask the same list again, so the cards and the scroll position stay until the new result is there.
    const renew=()=>{cache.current.key=null;directory=null;client.renew();};
    return h(A.ApolloProvider,{client},h(Lang.Provider,{value:fr},h(Metrics.Provider,{value:status.cards},
      h(Inner,{original,params,active,status,apply,renew,tracks,fr,language}))));
  }
  function Inner({original,params,...props}) {
    return decorate(original(...params),props);
  }
  // SlimSceneData omits created_at. Fetch only the visible page in one batch.
  const Dates=R.createContext({});
  const Metrics=R.createContext(null);
  // Cards follow the language button at once. The scene page has no panel and reads the stored choice.
  const Lang=R.createContext(null);
  const useFrench=()=>R.useContext(Lang)??french();
  function CardMetrics({id}) {
    const fr=useFrench();
    const item=R.useContext(Metrics)?.[id];
    if(item?.saving==null) return null;
    const fmt=n=>n==null?'—':n.toLocaleString(fr?'fr':'en',{maximumFractionDigits:2});
    const saving=item.saving>=1e9?fmt(item.saving/1e9)+(fr?' Go':' GB'):fmt(item.saving/1e6)+(fr?' Mo':' MB');
    return h('span',{className:'bt-card-metrics'},fmt(item.minute)+(fr?' Mo/min':' MB/min')+
      ' · '+fmt(item.rate)+' Mb/s'+(item.saving>0?' · '+(fr?'Gain ≈ ':'Save ≈ ')+saving:''));
  }
  function VideoTags({scene}){
    const fr=useFrench();
    const [all,expand]=R.useState(false);
    const tags=scene.tags||[];
    if(!tags.length)return null;
    return h('div',{className:'bt-video-tags',onClick:e=>e.stopPropagation()},
      ...(all?tags:tags.slice(0,5)).map(tag=>h('a',{key:tag.id,href:base+api.utils.NavUtils.makeTagScenesUrl(tag),
        title:(fr?'Voir les scènes · ':'View scenes · ')+tag.name,
        onClick:e=>{
          if(plainClick(e)){
            write(sessionStorage,'size',null);write(sessionStorage,'period',null);
          }
        }},tag.name||'#'+tag.id)),
      tags.length>5&&h('button',{type:'button','aria-expanded':all,'aria-label':all?undefined:'+'+(tags.length-5)+(fr?' étiquettes':' tags'),onClick:()=>expand(!all)},all?(fr?'Moins':'Less'):'+'+(tags.length-5)));
  }
  api.patch.after('ScenePlayer',(...args)=>{
    const result=args.pop(),scene=args[0]?.scene;
    if(!scene?.tags?.length||!/^\/scenes\/\d+\/?$/.test(path()))return result;
    return h(R.Fragment,null,result,h(VideoTags,{key:scene.id,scene}));
  });
  api.patch.after('SceneCard.Details',(...args)=>{
    const result=args.pop();
    return onScenes()?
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
    const fr=useFrench();
    const score=R.useContext(Metrics)?.[id]?.score;
    if(score==null) return null;
    return h('span',{className:'bt-score'},score.toLocaleString(fr?'fr':'en',{maximumFractionDigits:2})+' %');
  }
  function AddedBadge({id}) {
    const fr=useFrench();
    const stamp=R.useContext(Dates)[id];
    if(!stamp) return null;
    const [year,month,day]=stamp.slice(0,10).split('-');
    return h('span',{className:'bt-added'},fr?'Ajout · '+day+'/'+month+'/'+year:'Added · '+stamp.slice(0,10));
  }
  function SizeBadge({files}) {
    const fr=useFrench();
    const bytes=size(files);
    if(bytes==null) return null;
    const gb=bytes>=1000000000n;
    const label=(Number(bytes)/(gb?1e9:1e6)).toLocaleString(fr?'fr':'en',{maximumFractionDigits:3});
    return h('span',{className:'bt-file'},label+' '+(gb?'G':'M')+(fr?'o':'B'));
  }
  api.patch.after('SceneList',(...args)=>{
    const result=args.pop(),scenes=args[0].scenes;
    return onScenes()&&scenes?.length?h(CardDates,{scenes},result):result;
  });
  api.patch.after('SceneCard.Overlays',(...args)=>{
    const result=args.pop();
    if (!onScenes()) return result;
    const {id,files}=args[0].scene;
    return h(R.Fragment,null,result,h(AddedBadge,{id}),h(MatchBadge,{id}),h(SizeBadge,{files}));
  });
  api.patch.instead('FilteredSceneList',(...args)=>{
    const original=args.pop();
    return args[0].view==='scenes' && onScenes()
      ? h(Scope,{original,params:args}) : h(original,args[0]);
  });
})();
