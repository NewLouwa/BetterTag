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
  function select(rows,{lo,hi},filter) {
    const result=rows.filter(r=>r.bytes!=null && (lo==null || r.bytes>=lo) && (hi==null || r.bytes<=hi));
    if (filter.sort==='filesize') {
      const sign=filter.direction==='DESC' ? -1 : 1;
      result.sort((a,b)=>a.bytes===b.bytes ? Number(a.id)-Number(b.id) : a.bytes>b.bytes ? sign : -sign);
    }
    const per=filter.per_page??25, start=((filter.page||1)-1)*per;
    return {count:result.length,filesize:Number(result.reduce((sum,r)=>sum+r.bytes,0n)),
      ids:(per<0?result:result.slice(start,start+per)).map(r=>Number(r.id)),
      unknown:rows.filter(r=>r.bytes==null).length};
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
        rows.push({id:scene.id,bytes:size(scene.files)});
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
    try {const range=draft&&bounds(draft);return range?{draft,range}:null;} catch {return null;}
  }
  if (typeof window==='undefined') {
    module.exports={bounds,size,select,collect,since,dateInput};
    return;
  }
  const api=window.PluginApi, R=api.React, h=R.createElement, A=api.libraries.Apollo;
  // Giffy recognizes the native operation name when excluding silent WebM.
  const minimal=A.gql`query FindScenes($filter:FindFilterType,$scene_filter:SceneFilterType){
    findScenes(filter:$filter,scene_filter:$scene_filter){count scenes{id files{id size}}}
  }`;
  // Only the list's FindScenes observer uses the private cache. All other
  // operations keep the host client, including mutations and configuration.
  function scopedClient(parent,range,cache,report) {
    const link=new A.ApolloLink(op=>new A.Observable(observer=>{
      const controller=new AbortController(), signal=controller.signal;
      const query=(document,variables)=>parent.query({query:document,variables,
        fetchPolicy:'no-cache',context:{queryDeduplication:false,fetchOptions:{signal}}});
      async function load() {
        const {filter,scene_filter}=op.variables;
        const base={...filter,per_page:500,page:1};
        if (filter.sort==='filesize') Object.assign(base,{sort:'id',direction:'ASC'});
        const key=JSON.stringify([base,scene_filter]);
        if (cache.key!==key || Date.now()-cache.time>60000) {
          const rows=await collect(async page=>{
            signal.throwIfAborted();
            return (await query(minimal,{scene_filter,filter:{...base,page}})).data.findScenes;
          },(n,total)=>{if(!signal.aborted) report({n,total});});
          signal.throwIfAborted();
          Object.assign(cache,{key,rows,time:Date.now()});
        }
        const {ids,count,filesize,unknown}=select(cache.rows,range,filter);
        let scenes=[];
        if (ids.length) {
          const data=(await query(op.query,{scene_ids:ids})).data.findScenes;
          const byId=new Map(data.scenes.map(s=>[Number(s.id),s]));
          scenes=ids.map(id=>byId.get(id));
          if (scenes.some(s=>!s)) throw Error('changed');
        }
        signal.throwIfAborted();
        report({unknown,count});
        return {data:{findScenes:{__typename:'FindScenesResultType',count,filesize,duration:null,scenes}}};
      }
      load().catch(err=>{
        if (err.message!=='changed'||signal.aborted) throw err;
        cache.key=null;
        return load();
      }).then(result=>{
        if (!signal.aborted) {observer.next(result);observer.complete();}
      }).catch(err=>{
        if (!signal.aborted) {cache.key=null;report({failed:true});observer.error(err);}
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
  function Panel({toolbar,active,status,apply}) {
    const [draft,set]=R.useState(active?.draft||empty);
    const [fr,language]=R.useState(()=>localStorage.getItem('betterTag.lang')==='fr');
    const [error,warn]=R.useState('');
    const t=(en,frText)=>fr?frText:en;
    const {filter,setFilter,listSelect}=toolbar;
    function submit(value,refresh=false,skipPage=false) {
      let range;
      try {range=bounds(value);} catch(e) {warn(e.message);return;}
      warn(''); set(value);
      listSelect.onSelectNone();
      if (!skipPage && filter.currentPage!==1) setFilter(filter.changePage(1));
      apply(range?{draft:value,range}:null,refresh);
    }
    function sort(direction,field='filesize') {
      const next=filter.setSortBy(field);
      next.sortDirection=direction;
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
      if (!period) return;
      function tick() {
        if (document.visibilityState==='visible' && current.value.value!==since(period))
          added({days:period});
      }
      tick();
      const timer=setInterval(tick,30000);
      document.addEventListener('visibilitychange',tick);
      return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick);};
    },[period,signature,filter]);
    function keep(items) {
      if(!write(localStorage,'presets',items)) return warn('storage');
      save(items);warn('');
    }
    function savePreset() {
      try {bounds(draft);} catch(e) {warn(e.message);return;}
      const label=name.trim();
      if(!label || presets.some(p=>p.name===label)) return warn('name');
      const date=matches ? rule : current ? {fixed:JSON.parse(signature)} : null;
      keep([...presets,{name:label,draft,date,sort:filter.sortBy,direction:filter.sortDirection}]);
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
      onChange:e=>set({...draft,[key]:e.target.value})});
    const labels=fr?['Mo','Go','Mio','Gio']:['MB','GB','MiB','GiB'];
    return h('form',{className:'bt-size'+(fold?' bt-fold':''),onSubmit:e=>{e.preventDefault();submit(draft);}},
      button((fold?'▸ ':'▾ ')+'Better Tag',toggle,false,'bt-toggle'),
      fold&&current&&h('span',null,period===1?t('Today','Aujourd’hui'):period?period+t(' days',' jours'):
        matches&&rule.from?rule.from+' → '+rule.to:current.value.value),
      h('strong',{title:t('Sum of indexed video files, inclusive bounds','Somme des fichiers vidéo indexés, bornes incluses')},t('File size','Taille des fichiers')),
      input('min','Minimum'),input('max','Maximum'),
      h('select',{className:'form-control form-control-sm','aria-label':t('Unit','Unité'),value:draft.unit,
        onChange:e=>set({...draft,unit:Number(e.target.value)})},labels.map((l,i)=>h('option',{key:i,value:i},l))),
      h('button',{className:'btn btn-sm btn-primary',type:'submit'},t('Apply','Appliquer')),
      button(t('Clear','Effacer'),()=>submit(empty)),
      ...['ASC','DESC'].map((d,i)=>button((i?'↓ ':'↑ ')+t('Size','Taille'),()=>sort(d),filter.sortBy==='filesize'&&filter.sortDirection===d)),
      button(t('Newest added first','Ajoutées récemment'),()=>sort('DESC','created_at'),filter.sortBy==='created_at'&&filter.sortDirection==='DESC'),
      h('select',{className:'form-control form-control-sm','aria-label':t('Added','Ajout'),
        value:calendar?'calendar':period||(current?'custom':''),onChange:e=>{
          const v=e.target.value;
          if(v==='calendar') open(true);
          else added(v?{days:Number(v)}:null);
        }},
        h('option',{value:''},t('Added · Any time','Ajout · Toute période')),
        current&&!period&&h('option',{value:'custom',disabled:true},matches&&rule.from?
          rule.from+' → '+rule.to:t('Custom date','Date personnalisée')),
        h('option',{value:'calendar'},t('Choose dates…','Choisir les dates…')),
        h('option',{value:1},t('Added today','Ajoutées aujourd’hui')),
        ...[7,30,90].map(n=>h('option',{key:n,value:n},t('Added · Last '+n+' days','Ajout · '+n+' derniers jours')))),
      active&&h('span',{className:'bt-status',role:'status'},
        (active.draft.min||'0')+' – '+(active.draft.max||'∞')+' '+labels[active.draft.unit]+' · ',
        status.failed?t('Load failed','Échec du chargement'):status.count!=null?
          status.count+t(' scenes',' scènes')+(status.unknown?' · '+status.unknown+t(' unknown excluded',' inconnues exclues'):''):
          status.total!=null?status.n+' / '+status.total:'…'),
      active&&button(t('Refresh','Actualiser'),()=>submit(active.draft,true)),
      button(fr?'EN':'FR',()=>{localStorage.setItem('betterTag.lang',fr?'en':'fr');language(!fr);},false,'bt-lang'),
      !fold&&calendar&&h('div',{className:'bt-row bt-calendar'},
        ...[[t('From','Du'),from,start],[t('Through','Au inclus'),to,end]].map(([label,val,change])=>
          h('label',{key:label},label,h('input',{type:'date',className:'form-control form-control-sm',value:val,
            min:'0001-01-01',max:'9999-12-30',onChange:e=>change(e.target.value)}))),
        button(t('Apply dates','Valider les dates'),calendarApply,true),
        button(t('Cancel','Annuler'),()=>{open(false);warn('');})),
      !fold&&h('div',{className:'bt-row bt-quick'},
        ...[1,7,30].map(days=>button(days===1?t('Today','Aujourd’hui'):days+t(' days',' jours'),()=>added({days}),period===days)),
        ...[[0,'','500'],[1,'5',''],[1,'10',''],[1,'20','']].map(([unit,min,max])=>
          button((min?'≥ ':'≤ ')+(min||max)+' '+labels[unit],()=>submit({unit,min,max}))),
        button(t('Reset','Réinitialiser'),()=>{added(null);submit(empty,false,true);}),
        h('div',{className:'bt-save'},
          h('input',{className:'form-control form-control-sm',value:name,maxLength:40,
            placeholder:t('Shortcut name','Nom du raccourci'),'aria-label':t('Shortcut name','Nom du raccourci'),
            onChange:e=>rename(e.target.value),onKeyDown:e=>{if(e.key==='Enter'){e.preventDefault();savePreset();}}}),
          button(t('☆ Save','☆ Enregistrer'),savePreset)),
        ...presets.map(p=>h('span',{key:p.name,className:'btn-group'},
          button(p.name,()=>restore(p)),h('button',{type:'button',className:'btn btn-sm btn-secondary',
            'aria-label':t('Delete ','Supprimer ')+p.name,onClick:()=>keep(presets.filter(x=>x!==p))},'×')))),
      error&&h('span',{role:'alert'},({
        range:t('Minimum exceeds maximum.','Le minimum dépasse le maximum.'),
        dates:t('Choose a valid start and end date.','Vérifier les deux dates et leur ordre.'),
        storage:t('Browser storage unavailable.','Stockage du navigateur indisponible.'),
        name:t('Choose a new shortcut name.','Choisir un nom de raccourci unique.')
      })[error]||t('Use a positive number or zero.','Saisir un nombre positif ou zéro.')));
  }
  // Insert alongside Stash's toolbar while retaining native list components.
  function decorate(node,props) {
    if (Array.isArray(node)) return node.map(n=>decorate(n,props));
    if (!R.isValidElement(node)) return node;
    const p=node.props;
    if (p.listSelect && p.setFilter && p.filter && p.operationComponent)
      return h(R.Fragment,{key:'bt-toolbar'},node,h(Panel,{...props,toolbar:p}));
    if (!p.children || typeof p.children==='function') return node;
    return R.cloneElement(node,{},decorate(p.children,props));
  }
  function Scope({original,params}) {
    const parent=A.useApolloClient();
    const [active,setActive]=R.useState(restoredSize), [status,report]=R.useState({});
    const cache=R.useRef({});
    const client=R.useMemo(()=>active?scopedClient(parent,active.range,cache.current,report):parent,[parent,active]);
    const apply=(value,refresh)=>{if(refresh) cache.current.key=null;write(sessionStorage,'size',value?.draft||null);report({});setActive(value);};
    return h(A.ApolloProvider,{client},h(Inner,{original,params,active,status,apply}));
  }
  function Inner({original,params,...props}) {
    return decorate(original(...params),props);
  }
  // SlimSceneData omits created_at. Fetch only the visible page in one batch.
  const Dates=R.createContext({});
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
    const badge=h(AddedBadge,{id:args[0].scene.id});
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
