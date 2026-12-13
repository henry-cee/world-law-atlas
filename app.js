
const $ = id => document.getElementById(id);
const S = { countries: [], ng: null, places: [], worldManifest: null, index: [], searchShards: {}, boundarySearchShards: {}, cscSearchShards: {}, aliasSearchShards: {}, searchCandidates: [], countryPacks: {}, loadingCountryPacks: {}, countryAdminIndexes: {}, loadingCountryAdminIndexes: {}, countrySupplementalPacks: {}, loadingCountrySupplementalPacks: {}, stateLookupSequence: 0, legalRegistry: {schemaVersion:1,jurisdictions:[]}, constitutionCatalog: {schemaVersion:1,entries:[],discoverySources:[]}, page: "home", stack: [], chats: [], activeChat: null, theme: "system" };
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const country = code => S.countries.find(x => x.alpha2 === code);
const stateById = id => S.ng && S.ng.states.find(x => x.id === id);
const folded = value => String(value || "").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim();
const searchNormalized = value => folded(value).replace(/[^a-z0-9]+/g," ").trim();
function searchBucket(query) {
  const key=searchNormalized(query);
  if(key)return key.slice(0,3).padEnd(3,"_");
  const native=String(query||"").normalize("NFKC").toLowerCase();
  const chars=[...native].filter(ch=>/[\p{L}\p{N}]/u.test(ch));
  return chars.length ? "u-"+chars.slice(0,2).map(ch=>ch.codePointAt(0).toString(16)).join("-") : "___";
}
function shouldSearchIndexes(query) {
  const latin=searchNormalized(query);
  if(latin.length>=3)return true;
  const native=String(query||"").normalize("NFKC");
  const chars=[...native].filter(ch=>/[\p{L}\p{N}]/u.test(ch));
  return chars.length>=2 && chars.some(ch=>ch.codePointAt(0)>127);
}
async function fetchGzipJson(path) {
  const response=await fetch(path,{cache:"force-cache"});
  if(!response.ok) throw new Error("Location data unavailable: "+path);
  if(!("DecompressionStream" in window)) throw new Error("This browser does not support compressed gazetteer data.");
  const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).json();
}
async function loadCountryPack(code) {
  if(S.countryPacks[code]) return S.countryPacks[code];
  if(!S.loadingCountryPacks) S.loadingCountryPacks={};
  if(!S.loadingCountryPacks[code]){
    S.loadingCountryPacks[code]=(async()=>{
      const pack=await fetchGzipJson("./data/places/"+code+".json.gz");
      pack.adminBoundaryLayers=[];
      pack.csc={states:[],counties:[],cities:[],source:"Countries States Cities Database"};
      S.countryPacks[code]=pack;
      attachCountrySupplemental(code);
      return pack;
    })().finally(()=>{delete S.loadingCountryPacks[code];});
  }
  return await S.loadingCountryPacks[code];
}
async function loadCountryAdminIndex(code) {
  if(S.countryAdminIndexes[code]) return S.countryAdminIndexes[code];
  if(!S.loadingCountryAdminIndexes) S.loadingCountryAdminIndexes={};
  if(!S.loadingCountryAdminIndexes[code]){
    S.loadingCountryAdminIndexes[code]=(async()=>{
      try{
        return await fetchGzipJson("./data/admin1/"+code+".json.gz");
      }catch(error){
        // Compatibility fallback for older snapshots without compact ADM1 indexes.
        const pack=await loadCountryPack(code);
        return {
          countryCode:code,
          divisions:(pack.divisions||[]).filter(row=>Number(row.level)===1),
          populatedPlaces:(pack.records||[]).filter(row=>row.featureClass==="P"&&!row.historical).length,
          localities:(pack.records||[]).filter(row=>row.featureClass==="L"&&row.featureCode==="LCTY"&&!row.historical).length,
          recordCount:(pack.records||[]).length,
          source:"GeoNames country-pack fallback"
        };
      }
    })().then(index=>(S.countryAdminIndexes[code]=index))
      .finally(()=>{delete S.loadingCountryAdminIndexes[code];});
  }
  return await S.loadingCountryAdminIndexes[code];
}
function attachCountrySupplemental(code) {
  const pack=S.countryPacks[code],extra=S.countrySupplementalPacks[code];
  if(!pack||!extra)return pack||null;
  pack.adminBoundaryLayers=extra.adminBoundaryLayers;
  pack.csc=extra.csc;
  delete pack._placesByAdmin1;
  delete pack._cscStatePlaceIndex;
  return pack;
}
async function loadCountrySupplemental(code) {
  if(S.countrySupplementalPacks[code]) return S.countrySupplementalPacks[code];
  if(!S.loadingCountrySupplementalPacks) S.loadingCountrySupplementalPacks={};
  if(!S.loadingCountrySupplementalPacks[code]){
    S.loadingCountrySupplementalPacks[code]=(async()=>{
      const [boundaries,csc]=await Promise.all([
        fetchGzipJson("./data/admin-boundaries/"+code+".json.gz").catch(error=>{
          console.info("No supplementary administrative boundary pack for "+code,error);
          return {layers:[]};
        }),
        fetchGzipJson("./data/csc/"+code+".json.gz").catch(error=>{
          console.info("No supplementary CSC location pack for "+code,error);
          return {states:[],counties:[],cities:[],source:"Countries States Cities Database"};
        })
      ]);
      const extra={
        adminBoundaryLayers:Array.isArray(boundaries.layers)?boundaries.layers:[],
        csc:csc||{states:[],counties:[],cities:[],source:"Countries States Cities Database"}
      };
      S.countrySupplementalPacks[code]=extra;
      attachCountrySupplemental(code);
      return extra;
    })().finally(()=>{delete S.loadingCountrySupplementalPacks[code];});
  }
  return await S.loadingCountrySupplementalPacks[code];
}
function getCountryAdminDivisions(code,indexOverride) {
  const index=indexOverride||S.countryAdminIndexes[code]||{divisions:[]};
  const extra=S.countrySupplementalPacks[code]||{};
  return getAdmin1Divisions({
    divisions:index.divisions||[],
    records:[],
    adminBoundaryLayers:extra.adminBoundaryLayers||[],
    csc:extra.csc||{states:[]}
  });
}
async function loadSearchShard(query) {
  const key=searchBucket(query);
  if(S.searchShards[key]) return S.searchShards[key];
  if(!S.loadingSearchShards) S.loadingSearchShards={};
  if(!S.loadingSearchShards[key]) {
    S.loadingSearchShards[key]=fetchGzipJson("./data/place-search/"+key+".json.gz")
      .then(rows=>(S.searchShards[key]=rows))
      .finally(()=>{delete S.loadingSearchShards[key];});
  }
  return await S.loadingSearchShards[key];
}

async function loadBoundarySearchShard(query) {
  const key=searchBucket(query);
  if(S.boundarySearchShards[key]) return S.boundarySearchShards[key];
  if(!S.loadingBoundarySearchShards) S.loadingBoundarySearchShards={};
  if(!S.loadingBoundarySearchShards[key]) {
    S.loadingBoundarySearchShards[key]=(async()=>{
      const response=await fetch("./data/admin-search/"+key+".json.gz",{cache:"force-cache"});
      if(response.status===404) return [];
      if(!response.ok) throw new Error("Administrative search data unavailable: "+key);
      if(!("DecompressionStream" in window)) throw new Error("This browser does not support compressed administrative data.");
      const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
      return await new Response(stream).json();
    })().then(rows=>(S.boundarySearchShards[key]=rows))
      .finally(()=>{delete S.loadingBoundarySearchShards[key];});
  }
  return await S.loadingBoundarySearchShards[key];
}

async function loadCSCSearchShard(query) {
  const key=searchBucket(query);
  if(S.cscSearchShards[key]) return S.cscSearchShards[key];
  if(!S.loadingCSCSearchShards) S.loadingCSCSearchShards={};
  if(!S.loadingCSCSearchShards[key]) {
    S.loadingCSCSearchShards[key]=(async()=>{
      const response=await fetch("./data/csc-search/"+key+".json.gz",{cache:"force-cache"});
      if(response.status===404) return [];
      if(!response.ok) throw new Error("Supplementary city/state search data unavailable: "+key);
      if(!("DecompressionStream" in window)) throw new Error("This browser does not support compressed location indexes.");
      const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
      return await new Response(stream).json();
    })().then(rows=>(S.cscSearchShards[key]=rows))
      .finally(()=>{delete S.loadingCSCSearchShards[key];});
  }
  return await S.loadingCSCSearchShards[key];
}

async function loadAliasSearchShard(query) {
  const key=searchBucket(query);
  if(S.aliasSearchShards[key]) return S.aliasSearchShards[key];
  if(!S.loadingAliasSearchShards) S.loadingAliasSearchShards={};
  if(!S.loadingAliasSearchShards[key]) {
    S.loadingAliasSearchShards[key]=(async()=>{
      const response=await fetch("./data/place-alias-search/"+key+".json.gz",{cache:"force-cache"});
      if(response.status===404) return [];
      if(!response.ok) throw new Error("Multilingual place-name index unavailable: "+key);
      if(!("DecompressionStream" in window)) throw new Error("This browser does not support compressed location indexes.");
      const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
      return await new Response(stream).json();
    })().then(rows=>(S.aliasSearchShards[key]=rows))
      .finally(()=>{delete S.loadingAliasSearchShards[key];});
  }
  return await S.loadingAliasSearchShards[key];
}
const toast = message => { const n=$("toast"); n.textContent=message; n.classList.add("show"); clearTimeout(window.atlasToast); window.atlasToast=setTimeout(()=>n.classList.remove("show"),2600); };
const save = (k,v) => { try { localStorage.setItem(k,JSON.stringify(v)); } catch(e) {} };
const load = (k,d) => { try { const v=localStorage.getItem(k); return v?JSON.parse(v):d; } catch(e) { return d; } };

function switchView(name) {
  S.page=name;
  document.body.classList.toggle("ai-open",name==="ai");
  $("page-home").classList.toggle("active",name==="home");
  $("page-location").classList.toggle("active",name==="location");
  $("page-ai").classList.toggle("active",name==="ai");
  document.querySelectorAll("[data-tab]").forEach(b=>{ b.classList.toggle("active",b.dataset.tab===name); if(b.dataset.tab===name)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current"); });
  window.scrollTo({top:0,behavior:"auto"});
}
function home(){ S.stack=[]; S.pageData={type:"home"}; switchView("home"); history.replaceState({},"","#home"); }
function ai(){ switchView("ai"); history.replaceState({},"","#ai"); renderHistory(); }
function navigate(pageData){
  if(S.page!=="ai") S.stack.push(S.pageData || {type:"home"});
  S.pageData=pageData; renderLocation(); switchView("location");
  history.replaceState({},"","#"+pageData.type+"/"+(pageData.id||""));
}
function back(){
  const previous=S.stack.pop();
  if(!previous || previous.type==="home"){home();return;}
  S.pageData=previous;renderLocation();switchView("location");
}
function openCountry(c){ if(c)navigate({type:"country",country:c,id:c.alpha2}); }
function openState(c,s){ navigate({type:"state",country:c,state:s,id:s.id}); }
function openCapital(c,s){ navigate({type:"city",country:c,state:s,name:s.capital,id:s.id+"-capital"}); }
function openLga(c,s,l){ navigate({type:"lga",country:c,state:s,lga:l,id:l.id}); }
function openWard(c,s,l,w){ navigate({type:"ward",country:c,state:s,lga:l,ward:w,id:w.id}); }
function openPlace(c,s,p){ navigate({type:"place",country:c,state:s||null,place:p,id:String(p.id||p.name)}); }
function openAdminDivision(c,s,d){
  navigate({type:"admin-division",country:c,state:s,division:d,id:d.code||d.geonameId||d.name});
}

function breadcrumbs(items){
  let html='<div class="back-row"><button class="back-button" data-action="back" aria-label="Go back">←</button><div class="breadcrumbs">';
  items.forEach((x,i)=>{ if(i===items.length-1)html+='<span>'+esc(x.name)+'</span>';else html+='<button data-action="'+esc(x.action)+'" data-id="'+esc(x.id||"")+'">'+esc(x.name)+'</button><span>›</span>'; });
  return html+'</div></div>';
}
function hero(kicker,title,description,flag,meta){
  return '<div class="location-hero"><div class="location-kicker">'+esc(kicker)+'</div><div class="location-title-row">'+(flag?'<span class="location-flag">'+esc(flag)+'</span>':"")+'<h1>'+esc(title)+'</h1></div><p>'+esc(description)+'</p><div class="location-meta">'+(meta||[]).map(x=>'<span class="meta-pill">'+esc(x)+'</span>').join("")+'</div></div>';
}
function card(icon,title,desc,action,extra){
  return '<button class="option-card" data-action="'+action+'"><span class="option-icon">'+icon+'</span><span class="option-body"><strong>'+esc(title)+'</strong><p>'+esc(desc)+'</p>'+(extra?'<span class="sub-meta">'+esc(extra)+'</span>':"")+'</span><span class="option-arrow">→</span></button>';
}
function notice(message,title){
  return '<div class="notice-panel"><span class="notice-icon">i</span><p><strong>'+esc(title||"Coverage note")+'.</strong> '+esc(message)+'</p></div>';
}
function renderStateList(c){
  return '<h2 class="section-title">Choose a state or territory</h2><div class="selector-panel"><label><span>STATE / FCT</span><select id="countryStateSelect"><option value="">Select a state</option>'+S.ng.states.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join("")+'</select></label><button class="primary-button" data-action="selected-state">Open state →</button></div><div class="subdivision-grid">'+S.ng.states.map(s=>'<button class="subdivision-card" data-action="open-state" data-id="'+esc(s.id)+'"><strong>'+esc(s.name)+'</strong><small>'+(s.name==="Federal Capital Territory"?"Federal Capital Territory":"State")+' · Capital: '+esc(s.capital)+'</small><span class="sub-meta">'+s.lgas.length+' LGAs</span></button>').join("")+'</div>';
}
function renderPlacesInState(s,c){
  return '<div id="countryGazetteerPlaces"><div class="empty-panel"><strong>Loading the full populated-place index…</strong><p>All matching GeoNames records for '+esc(s.name)+' will appear here with search and pagination.</p></div></div>';
}
function getAdmin1Divisions(pack){
  let rows=(pack.divisions||[]).filter(x=>Number(x.level)===1 && x.code && x.code!=="00").map(x=>({...x}));
  if(!rows.length){
    const seen=new Map();
    (pack.records||[]).forEach(r=>{
      if(r.admin1Code&&r.admin1Name)seen.set(r.admin1Code,{code:r.admin1Code,name:r.admin1Name,asciiName:r.admin1Name,level:1});
    });
    rows=[...seen.values()];
  }
  const byName=new Map(),byCode=new Map();
  const register=row=>{
    byName.set(folded(row.name),row);
    [row.code,row.shortCode,row.iso3166_2].forEach(value=>{
      if(!value)return;
      const key=String(value).toUpperCase();
      byCode.set(key,row);
      const suffix=key.split("-").pop();
      if(suffix)byCode.set(suffix,row);
    });
  };
  rows.forEach(register);
  for(const layer of (pack.adminBoundaryLayers||[]).filter(item=>Number(item.level)===1)){
    for(const unit of (layer.units||[])){
      const name=String(unit.name||"").trim();
      if(!name)continue;
      const existing=byName.get(folded(name));
      if(existing){
        existing.geoBoundarySource=layer.boundarySource||"geoBoundaries gbOpen";
        existing.geoBoundaryLicense=layer.boundaryLicense||"Not stated by source";
        existing.geoBoundaryYear=layer.boundaryYearRepresented||null;
        existing.geoBoundaryId=unit.id;
      }else{
        const row={
          level:1,code:"GB:"+unit.id,shortCode:unit.iso||unit.id,
          name,asciiName:unit.asciiName||name,geonameId:null,
          externalSource:"geoBoundaries gbOpen",geoBoundaryId:unit.id,
          geoBoundarySource:layer.boundarySource||null,
          geoBoundaryLicense:layer.boundaryLicense||"Not stated by source",
          geoBoundaryYear:layer.boundaryYearRepresented||null
        };
        rows.push(row);register(row);
      }
    }
  }
  for(const row of (pack.csc?.states||[])){
    if(Number(row.level||1)!==1)continue;
    const isoSuffix=String(row.iso3166_2||"").split("-").pop().toUpperCase();
    const stateCode=String(row.stateCode||"").toUpperCase();
    const existing=byName.get(folded(row.name))||
      (isoSuffix?byCode.get(isoSuffix):null)||
      (stateCode?byCode.get(stateCode):null);
    if(existing){
      existing.cscId=row.id;
      existing.cscStateCode=row.stateCode||null;
      existing.iso3166_2=row.iso3166_2||null;
      existing.cscNative=row.native||null;
      existing.cscSourceVersion=pack.csc.sourceVersion||null;
    }else{
      const division={
        level:1,code:"CSC:"+String(row.id),shortCode:row.stateCode||row.iso3166_2||("CSC:"+String(row.id)),
        name:row.name,asciiName:row.name,geonameId:null,
        cscId:row.id,cscStateCode:row.stateCode||null,
        iso3166_2:row.iso3166_2||null,cscNative:row.native||null,
        externalSource:"Countries States Cities Database",
        cscSourceVersion:pack.csc.sourceVersion||null
      };
      rows.push(division);register(division);
    }
  }
  return rows.sort((a,b)=>a.name.localeCompare(b.name));
}
function mountForeignAdminPanel(c,pack){
  const panel=$("foreignAdminPanel");if(!panel)return;
  const divisions=getAdmin1Divisions(pack);
  const count=Number(pack.populatedPlaces ?? (pack.records||[]).filter(r=>r.featureClass==="P"&&!r.historical).length);
  if(!divisions.length){
    panel.innerHTML='<div class="empty-panel"><strong>No first-level subdivisions were supplied for this country.</strong><p>The location pack includes '+count.toLocaleString()+' populated-place records. Use the worldwide search to find a place by name.</p></div>';
    return;
  }
  panel.innerHTML='<h2 class="section-title">Choose a state, province or region</h2><p class="section-description">'+divisions.length+' first-level administrative divisions · '+count.toLocaleString()+' populated-place records in this country</p><div class="selector-panel"><label><span>STATE / PROVINCE / REGION</span><select id="foreignStateSelect"><option value="">Select a division</option>'+divisions.map(d=>'<option value="'+esc(d.code)+'">'+esc(d.name)+'</option>').join("")+'</select></label><button class="primary-button" id="openForeignState">Open division →</button></div><div class="subdivision-grid">'+divisions.map(d=>'<button class="subdivision-card" data-foreign-state="'+esc(d.code)+'"><strong>'+esc(d.name)+'</strong><small>First-level administrative division</small><span class="sub-meta">Explore cities and local places →</span></button>').join("")+'</div>';
  const open=code=>{const d=divisions.find(x=>x.code===code);if(d)openState(c,{id:d.code,code:d.code,name:d.name,geonameId:d.geonameId||null,cscId:d.cscId||null,cscStateCode:d.cscStateCode||null,iso3166_2:d.iso3166_2||null,externalSource:d.externalSource||null});};
  panel.querySelector("#openForeignState").addEventListener("click",()=>{const select=panel.querySelector("#foreignStateSelect");if(select.value)open(select.value);else toast("Select a state or province first.");});
  panel.querySelectorAll("[data-foreign-state]").forEach(b=>b.addEventListener("click",()=>open(b.dataset.foreignState)));
}
function mountBoundaryLevelExplorer(c,pack){
  const panel=$("foreignBoundaryLevels");if(!panel)return;
  const layers=(pack.adminBoundaryLayers||[]).filter(layer=>Number(layer.level)>=2 && (layer.units||[]).length);
  if(!layers.length){
    panel.innerHTML='<div class="empty-panel"><strong>No additional boundary layers are available for this country.</strong><p>Where the source supplies deeper administrative divisions, they will appear here.</p></div>';
    return;
  }
  panel.innerHTML='<h2 class="section-title">More administrative levels</h2><p class="section-description">Additional districts, counties and lower administrative units from geoBoundaries. These records are kept separate when the source does not provide a reliable parent link to a state or province.</p>'+
    layers.map((layer,i)=>'<details class="boundary-layer-group" data-boundary-group="'+i+'"><summary><strong>ADM'+layer.level+' · '+esc(layer.boundaryCanonical||"Administrative division")+'</strong><span>'+Number(layer.units.length).toLocaleString()+' named units · '+esc(layer.boundaryYearRepresented||"Year not stated")+'</span></summary><div class="directory-search"><span>⌕</span><input type="search" data-boundary-filter="'+i+'" placeholder="Filter '+esc(layer.boundaryCanonical||"administrative areas")+'…"></div><div class="subdivision-grid" data-boundary-results="'+i+'"></div><div class="boundary-more-wrap"><button class="outline-button" data-boundary-more="'+i+'">Load more</button></div></details>').join("");
  layers.forEach((layer,i)=>{
    let query="",limit=60;
    const list=panel.querySelector('[data-boundary-results="'+i+'"]');
    const input=panel.querySelector('[data-boundary-filter="'+i+'"]');
    const more=panel.querySelector('[data-boundary-more="'+i+'"]');
    function draw(){
      const q=folded(query);
      const filtered=(layer.units||[]).filter(unit=>!q || folded(unit.name).includes(q) || folded(unit.asciiName).includes(q) || folded(unit.iso).includes(q));
      const shown=filtered.slice(0,limit);
      list.innerHTML=shown.map(unit=>'<button class="subdivision-card" data-boundary-unit="'+esc(unit.id)+'"><strong>'+esc(unit.name)+'</strong><small>ADM'+layer.level+' · '+esc(layer.boundaryCanonical||"Administrative area")+'</small><span class="sub-meta">View source record →</span></button>').join("")+
        (shown.length?'<p class="muted-small">Showing '+shown.length.toLocaleString()+' of '+filtered.length.toLocaleString()+'</p>':'<div class="empty-panel">No matching administrative units.</div>');
      more.hidden=shown.length>=filtered.length;
    }
    input?.addEventListener("input",()=>{query=input.value;limit=60;draw();});
    more?.addEventListener("click",()=>{limit+=60;draw();});
    list?.addEventListener("click",event=>{
      const button=event.target.closest("[data-boundary-unit]");
      if(!button)return;
      const unit=(layer.units||[]).find(item=>item.id===button.dataset.boundaryUnit);
      if(!unit)return;
      openAdminDivision(c,null,{
        level:Number(layer.level),
        code:"GB:"+unit.id,
        name:unit.name,
        asciiName:unit.asciiName||unit.name,
        externalSource:"geoBoundaries gbOpen",
        boundaryID:layer.boundaryID,
        boundaryCanonical:layer.boundaryCanonical,
        boundaryType:layer.boundaryType,
        boundarySource:layer.boundarySource,
        boundarySourceURL:layer.boundarySourceURL,
        boundaryLicense:layer.boundaryLicense,
        boundaryYearRepresented:layer.boundaryYearRepresented
      });
    });
    draw();
  });
}
function makeCSCPlace(c,row,version){
  return {
    id:"CSC:"+String(row.id),sourceId:row.id,name:row.name,asciiName:row.name,
    featureClass:"P",featureCode:row.type||"settlement",
    admin1Name:row.stateName||null,admin2Name:row.countyName||null,
    population:row.population||0,lat:row.latitude,lon:row.longitude,
    historical:false,native:row.native||null,timezone:row.timezone||null,
    source:"Countries States Cities Database",sourceVersion:version||row.sourceVersion||packSourceVersion(row),
    wikiDataId:row.wikiDataId||null
  };
}
function packSourceVersion(row){
  return row.sourceVersion||"v6.3.0-export.1";
}
function cscDivision(row,recordType){
  return {
    level:Number(row.level)|| (recordType==="state"?1:2),
    code:"CSC:"+String(row.id),name:row.name,asciiName:row.name,
    externalSource:"Countries States Cities Database",
    recordType,cscId:row.id,stateId:row.stateId||null,stateCode:row.stateCode||null,
    stateName:row.stateName||null,parentId:row.parentId||null,
    countyId:row.id&&recordType==="county"?row.id:(row.countyId||null),
    countyName:row.name&&recordType==="county"?row.name:(row.countyName||null),
    type:row.type||null,typeLocal:row.typeLocal||null,native:row.native||null,
    sourceVersion:row.sourceVersion||null
  };
}
function mountCSCCountryExplorer(c,pack){
  const panel=$("foreignCSCLocations");if(!panel)return;
  const csc=pack.csc||{},states=(csc.states||[]).filter(row=>Number(row.level||1)>1),counties=csc.counties||[];
  if(!states.length&&!counties.length){
    panel.innerHTML='<div class="empty-panel"><strong>No supplementary CSC subnational records are available for this country.</strong><p>Use the global search to explore other available place sources.</p></div>';
    return;
  }
  const groups=[
    {type:"state",title:"Additional subnational divisions",rows:states},
    {type:"county",title:"Counties and intermediate divisions",rows:counties}
  ].filter(group=>group.rows.length);
  panel.innerHTML='<h2 class="section-title">Additional locations and administrative units</h2><p class="section-description">Supplementary country records from the Countries States Cities Database, '+esc(csc.sourceVersion||"version not stated")+'. Its hierarchy and local terminology are preserved separately from GeoNames and geoBoundaries.</p>'+
    groups.map((group,index)=>'<details class="boundary-layer-group" data-csc-group="'+index+'"><summary><strong>'+esc(group.title)+'</strong><span>'+group.rows.length.toLocaleString()+' records</span></summary><div class="directory-search"><span>⌕</span><input type="search" data-csc-filter="'+index+'" placeholder="Filter '+esc(group.title.toLowerCase())+'…"></div><div class="subdivision-grid" data-csc-results="'+index+'"></div><div class="boundary-more-wrap"><button class="outline-button" data-csc-more="'+index+'">Load more</button></div></details>').join("")+
    '<p class="muted-small">This supplementary database is distributed under ODbL 1.0. Its original source and reuse notices are preserved with the data.</p>';
  groups.forEach((group,index)=>{
    let query="",limit=60;
    const list=panel.querySelector('[data-csc-results="'+index+'"]');
    const input=panel.querySelector('[data-csc-filter="'+index+'"]');
    const more=panel.querySelector('[data-csc-more="'+index+'"]');
    function draw(){
      const q=folded(query);
      const rows=group.rows.filter(row=>!q||folded(row.name).includes(q)||folded(row.native).includes(q)||folded(row.typeLocal).includes(q));
      const shown=rows.slice(0,limit);
      list.innerHTML=shown.map(row=>'<button class="subdivision-card" data-csc-open="'+esc(row.id)+'"><strong>'+esc(row.name)+'</strong><small>'+esc(row.typeLocal||row.type||group.title)+' · level '+(row.level||"not stated")+'</small><span class="sub-meta">'+(row.native&&row.native!==row.name?"Native: "+esc(row.native):"Open source record")+'</span></button>').join("")+
        (shown.length?'<p class="muted-small">Showing '+shown.length.toLocaleString()+' of '+rows.length.toLocaleString()+'</p>':'<div class="empty-panel">No matching records.</div>');
      more.hidden=shown.length>=rows.length;
    }
    input?.addEventListener("input",()=>{query=input.value;limit=60;draw();});
    more?.addEventListener("click",()=>{limit+=60;draw();});
    list?.addEventListener("click",event=>{
      const button=event.target.closest("[data-csc-open]");
      if(!button)return;
      const row=group.rows.find(item=>String(item.id)===button.dataset.cscOpen);
      if(!row)return;
      const parentId=group.type==="state"?row.parentId:row.stateId;
      const state=parentId?(csc.states||[]).find(item=>Number(item.id)===Number(parentId)):null;
      const selectedState=state?{id:"CSC:"+state.id,code:"CSC:"+state.id,name:state.name,cscId:state.id,cscStateCode:state.stateCode}:null;
      openAdminDivision(c,selectedState,cscDivision(row,group.type));
    });
    draw();
  });
}
function mountForeignCountryPlaces(c,pack){
  const panel=$("foreignCountryPlaces");if(!panel)return;
  const geo=(pack.records||[]).filter(row=>!row.historical&&
    (row.featureClass==="P"||(row.featureClass==="L"&&row.featureCode==="LCTY")))
    .map(place=>({place,source:"GeoNames"}));
  const csc=(pack.csc?.cities||[]).filter(row=>!/^adm[1-5]$/i.test(String(row.type||"")))
    .map(row=>({place:makeCSCPlace(c,row,pack.csc.sourceVersion),source:"Countries States Cities Database"}));
  const records=geo.concat(csc);
  if(!records.length){
    panel.innerHTML='<div class="empty-panel"><strong>No country-level city or locality records are available in this source snapshot.</strong><p>Use global search to check other indexed sources and spellings.</p></div>';
    return;
  }
  panel.dataset.loaded="true";
  panel.innerHTML='<h2 class="section-title">Cities, towns and localities across '+esc(c.name)+'</h2>'+
    '<p class="section-description">'+records.length.toLocaleString()+' populated-place and locality records across the available country sources. Source hierarchies are preserved separately.</p>'+
    '<div class="directory-search"><span>⌕</span><input id="countryPlaceFilter" type="search" placeholder="Search cities, towns and localities in '+esc(c.name)+'…"></div>'+
    '<div class="subdivision-grid" id="countryPlaceResults"></div>'+
    '<p class="muted-small" id="countryPlaceCount"></p>'+
    '<div class="boundary-more-wrap"><button class="outline-button" id="countryPlaceMore">Load more locations</button></div>';
  const input=panel.querySelector("#countryPlaceFilter");
  const list=panel.querySelector("#countryPlaceResults");
  const count=panel.querySelector("#countryPlaceCount");
  const more=panel.querySelector("#countryPlaceMore");
  let query="",limit=80,shown=[];
  function draw(){
    const q=folded(query);
    const filtered=q?records.filter(item=>{
      const p=item.place;
      return [p.name,p.asciiName,p.admin1Name,p.admin2Name,p.native,p.featureCode].filter(Boolean).some(value=>folded(value).includes(q));
    }):records;
    shown=filtered.slice(0,limit);
    list.innerHTML=shown.map((item,index)=>{
      const p=item.place;
      const area=[p.admin1Name,p.admin2Name].filter(Boolean).join(" · ")||"Country-level location";
      return '<button class="subdivision-card" data-country-place="'+index+'"><strong>'+esc(p.name)+'</strong><small>'+esc(area)+' · '+esc(item.source)+'</small><span class="sub-meta">'+(p.population?"Population: "+Number(p.population).toLocaleString():"Population not stated")+'</span></button>';
    }).join("")||'<div class="empty-panel">No matching places in this country index.</div>';
    count.textContent="Showing "+shown.length.toLocaleString()+" of "+filtered.length.toLocaleString()+" matching locations · "+records.length.toLocaleString()+" total source records";
    more.hidden=shown.length>=filtered.length;
  }
  input.addEventListener("input",()=>{query=input.value;limit=80;draw();});
  more.addEventListener("click",()=>{limit+=80;draw();});
  list.addEventListener("click",event=>{
    const button=event.target.closest("[data-country-place]");
    if(!button)return;
    const item=shown[Number(button.dataset.countryPlace)];
    if(item)openPlace(c,null,item.place);
  });
  draw();
}
function mountCSCStatePlaces(c,s,pack){
  const panel=$("cscStatePlaces");if(!panel)return;
  const csc=pack.csc||{};
  const rows=getCSCStateCities(pack,s);
  if(!rows.length){
    panel.innerHTML='<div class="empty-panel"><strong>No additional CSC city or locality records are linked to '+esc(s.name)+'.</strong><p>Other sources and the global search may still contain locations for this state.</p></div>';
    return;
  }
  let limit=80,query="";
  function draw(){
    const q=folded(query);
    const filtered=q?rows.filter(row=>[row.name,row.native,row.type,row.typeLocal,row.countyName].filter(Boolean).some(value=>folded(value).includes(q))):rows;
    const shown=filtered.slice(0,limit);
    panel.innerHTML='<h2 class="section-title">Additional cities, towns and localities</h2><p class="section-description">'+rows.length.toLocaleString()+' supplementary place records linked to '+esc(s.name)+'. Source: Countries States Cities Database · '+esc(csc.sourceVersion||"version not stated")+'.</p><div class="directory-search"><span>⌕</span><input id="cscStatePlaceFilter" type="search" placeholder="Filter supplementary locations…" value="'+esc(query)+'"></div>'+
      '<div class="subdivision-grid">'+shown.map(row=>'<button class="subdivision-card" data-csc-place="'+esc(row.id)+'"><strong>'+esc(row.name)+'</strong><small>'+esc(row.typeLocal||row.type||"Populated place")+(row.countyName?" · "+esc(row.countyName):"")+'</small><span class="sub-meta">'+(row.population?"Population: "+Number(row.population).toLocaleString():"Population not stated")+(row.native&&row.native!==row.name?" · Native: "+esc(row.native):"")+'</span></button>').join("")+'</div>'+
      '<p class="muted-small">Showing '+shown.length.toLocaleString()+' of '+filtered.length.toLocaleString()+'</p>'+
      (shown.length<filtered.length?'<div class="boundary-more-wrap"><button class="outline-button" id="cscLoadMore">Load more</button></div>':"");
    panel.querySelector("#cscStatePlaceFilter")?.addEventListener("input",event=>{query=event.target.value;limit=80;draw();const input=panel.querySelector("#cscStatePlaceFilter");input.focus();input.setSelectionRange(input.value.length,input.value.length);});
    panel.querySelector("#cscLoadMore")?.addEventListener("click",()=>{limit+=80;draw();});
    panel.querySelectorAll("[data-csc-place]").forEach(button=>button.addEventListener("click",()=>{
      const row=rows.find(item=>String(item.id)===button.dataset.cscPlace);
      if(row)openPlace(c,{id:stateId?"CSC:"+stateId:s.id,code:stateCode,name:s.name,cscId:stateId,cscStateCode:stateCode},makeCSCPlace(c,row,csc.sourceVersion));
    }));
  }
  draw();
}
function mountCSCAdminDivision(c,s,d,pack){
  const panel=$("foreignAdminDivisionContents");if(!panel)return;
  const csc=pack.csc||{},id=Number(d.cscId);
  const states=csc.states||[],counties=csc.counties||[],cities=csc.cities||[];
  let childStates=[],childCounties=[],childCities=[];
  if(d.recordType==="state"){
    childStates=states.filter(row=>Number(row.parentId)===id);
    childCounties=counties.filter(row=>Number(row.stateId)===id||Number(row.parentId)===id);
    childCities=cities.filter(row=>Number(row.stateId)===id);
  }else if(d.recordType==="county"){
    childCounties=counties.filter(row=>Number(row.parentId)===id);
    childCities=cities.filter(row=>Number(row.countyId)===id||Number(row.parentId)===id);
  }else{
    childStates=states.filter(row=>Number(row.parentId)===id);
    childCounties=counties.filter(row=>Number(row.parentId)===id);
    childCities=cities.filter(row=>Number(row.parentId)===id);
  }
  const hasChildren=childStates.length+childCounties.length+childCities.length>0;
  panel.innerHTML='<div class="detail-list"><div class="detail-row"><span>Source</span><span>Countries States Cities Database</span></div><div class="detail-row"><span>Source version</span><span>'+esc(csc.sourceVersion||"Not stated")+'</span></div><div class="detail-row"><span>Administrative level</span><span>'+esc(d.level||"Not stated")+'</span></div><div class="detail-row"><span>Local designation</span><span>'+esc(d.typeLocal||d.type||"Administrative area")+'</span></div><div class="detail-row"><span>Native name</span><span>'+esc(d.native||"Not supplied")+'</span></div><div class="detail-row"><span>Licence</span><span>ODbL 1.0</span></div></div>'+
    (hasChildren?'<h2 class="section-title">Linked lower-level records</h2><div class="subdivision-grid">'+childStates.map(row=>'<button class="subdivision-card" data-csc-child-kind="state" data-csc-child-id="'+row.id+'"><strong>'+esc(row.name)+'</strong><small>Subnational division · level '+(row.level||"not stated")+'</small></button>').join("")+childCounties.map(row=>'<button class="subdivision-card" data-csc-child-kind="county" data-csc-child-id="'+row.id+'"><strong>'+esc(row.name)+'</strong><small>'+esc(row.typeLocal||row.type||"Intermediate division")+'</small></button>').join("")+childCities.map(row=>'<button class="subdivision-card" data-csc-child-kind="city" data-csc-child-id="'+row.id+'"><strong>'+esc(row.name)+'</strong><small>'+esc(row.typeLocal||row.type||"Populated place")+'</small></button>').join("")+'</div>':'<div class="empty-panel"><strong>No linked lower-level records are supplied.</strong><p>Only records with explicit source identifiers are shown here; no parent is inferred from names.</p></div>')+
    '<p class="muted-small">Original source notices and the ODbL 1.0 licence are preserved in the repository data collection.</p>';
  panel.querySelectorAll("[data-csc-child-kind]").forEach(button=>button.addEventListener("click",()=>{
    const kind=button.dataset.cscChildKind,rowId=Number(button.dataset.cscChildId);
    if(kind==="city"){
      const row=cities.find(item=>Number(item.id)===rowId);
      if(row)openPlace(c,s,makeCSCPlace(c,row,csc.sourceVersion));
      return;
    }
    const row=(kind==="state"?states:counties).find(item=>Number(item.id)===rowId);
    if(!row)return;
    const selectedState=row.stateId?(states.find(item=>Number(item.id)===Number(row.stateId))):null;
    const parent=selectedState?{id:"CSC:"+selectedState.id,code:"CSC:"+selectedState.id,name:selectedState.name,cscId:selectedState.id,cscStateCode:selectedState.stateCode}:s;
    openAdminDivision(c,parent,cscDivision(row,kind));
  }));
}
function getGeoNamesPlacesForState(pack,code,stateName){
  if(!pack._placesByAdmin1){
    const byCode=new Map(),byName=new Map();
    for(const row of (pack.records||[])){
      if(row.historical||!(row.featureClass==="P"||(row.featureClass==="L"&&row.featureCode==="LCTY")))continue;
      const codeKey=String(row.admin1Code||"");
      const nameKey=folded(row.admin1Name||"").replace(/\s+state$/,"");
      if(codeKey){if(!byCode.has(codeKey))byCode.set(codeKey,[]);byCode.get(codeKey).push(row);}
      if(nameKey){if(!byName.has(nameKey))byName.set(nameKey,[]);byName.get(nameKey).push(row);}
    }
    const sortRows=rows=>rows.sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
    byCode.forEach(sortRows);byName.forEach(sortRows);
    pack._placesByAdmin1={byCode,byName};
  }
  const index=pack._placesByAdmin1;
  const codeKey=String(code||"");
  const nameKey=folded(stateName||"").replace(/\s+state$/,"");
  return (codeKey&&index.byCode.get(codeKey))||(nameKey&&index.byName.get(nameKey))||[];
}
function getCSCStateCities(pack,division){
  const rows=pack.csc?.cities||[];
  if(!pack._cscStatePlaceIndex){
    const byId=new Map(),byCode=new Map(),byName=new Map();
    for(const row of rows){
      if(/^adm[1-5]$/i.test(String(row.type||"")))continue;
      const idKey=String(row.stateId||"");
      const codeKey=String(row.stateCode||"").toUpperCase();
      const nameKey=folded(row.stateName||"").replace(/\s+state$/,"");
      if(idKey){if(!byId.has(idKey))byId.set(idKey,[]);byId.get(idKey).push(row);}
      if(codeKey){if(!byCode.has(codeKey))byCode.set(codeKey,[]);byCode.get(codeKey).push(row);}
      if(nameKey){if(!byName.has(nameKey))byName.set(nameKey,[]);byName.get(nameKey).push(row);}
    }
    const sortRows=items=>items.sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
    byId.forEach(sortRows);byCode.forEach(sortRows);byName.forEach(sortRows);
    pack._cscStatePlaceIndex={byId,byCode,byName};
  }
  const index=pack._cscStatePlaceIndex,result=new Map();
  const add=items=>(items||[]).forEach(row=>result.set(String(row.id),row));
  if(division?.cscId)add(index.byId.get(String(division.cscId)));
  const code=String(division?.cscStateCode||division?.stateCode||division?.code||"").toUpperCase();
  if(code)add(index.byCode.get(code));
  const name=folded(division?.name||"").replace(/\s+state$/,"");
  if(name)add(index.byName.get(name));
  return [...result.values()].sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
}

function mountForeignStatePlaces(c,s,pack){
  const panel=$("foreignStatePlaces")||$("countryGazetteerPlaces");if(!panel)return;
  const code=s.code||s.id;
  const rows=getGeoNamesPlacesForState(pack,code,s.name);
  const matchingParents=(pack.divisions||[]).filter(d=>d.level===1 && folded(d.name)===folded(s.name));
  const parentCodes=new Set([code,...matchingParents.map(d=>d.code)]);
  const localAreas=(pack.divisions||[]).filter(d=>d.level===2 && parentCodes.has(d.parentCode));
  let limit=80, query="";
  function draw(){
    const q=folded(query);
    const filtered=q?rows.filter(r=>[r.name,r.asciiName,r.admin1Name,r.admin2Name,r.admin3Code,r.admin4Code,r.admin5Code,r.featureCode].filter(Boolean).some(value=>folded(value).includes(q))):rows;
    const shown=filtered.slice(0,limit);
    panel.innerHTML='<h2 class="section-title">Cities, towns and populated places</h2><p class="section-description">'+rows.length.toLocaleString()+' GeoNames populated-place records assigned to '+esc(s.name)+'. Historical and abandoned records are excluded from this list.</p><div class="directory-search"><span>⌕</span><input id="foreignPlaceFilter" type="search" placeholder="Filter places in '+esc(s.name)+'…" value="'+esc(query)+'"></div>'+
      (localAreas.length?'<h3 class="section-title">Second-level administrative areas</h3><div class="subdivision-grid">'+localAreas.map(d=>'<button class="subdivision-card" data-foreign-admin2="'+esc(d.code)+'"><strong>'+esc(d.name)+'</strong><small>Administrative area</small></button>').join("")+'</div>':'')+
      '<div class="continent-title"><span class="step-kicker">POPULATED PLACES</span><span class="muted-small">Showing '+shown.length.toLocaleString()+' of '+filtered.length.toLocaleString()+'</span></div>'+
      (shown.length?'<div class="subdivision-grid">'+shown.map(r=>'<button class="subdivision-card" data-world-place="'+esc(r.id)+'"><strong>'+esc(r.name)+'</strong><small>'+esc(r.admin2Name||r.featureCode||"Populated place")+'</small><span class="sub-meta">'+(r.population?'Population: '+Number(r.population).toLocaleString():'Population not stated')+'</span></button>').join("")+'</div>':'<div class="empty-panel"><strong>No matching places in this division</strong><p>Try a different spelling or use the global search bar.</p></div>')+
      (shown.length<filtered.length?'<div style="text-align:center;margin:18px 0"><button class="outline-button" id="loadMorePlaces">Load more places</button></div>':'');
    panel.querySelector("#foreignPlaceFilter")?.addEventListener("input",e=>{query=e.target.value;limit=80;draw();const input=panel.querySelector("#foreignPlaceFilter");input.focus();input.setSelectionRange(input.value.length,input.value.length);});
    panel.querySelector("#loadMorePlaces")?.addEventListener("click",()=>{limit+=80;draw();});
    panel.querySelectorAll("[data-world-place]").forEach(b=>b.addEventListener("click",()=>{
      const place=rows.find(r=>String(r.id)===b.dataset.worldPlace);if(place)openPlace(c,{id:code,code,name:s.name},place);
    }));
    panel.querySelectorAll("[data-foreign-admin2]").forEach(b=>b.addEventListener("click",()=>{
      const area=localAreas.find(d=>d.code===b.dataset.foreignAdmin2);if(!area)return;
      const division={...area,level:2,shortCode:area.shortCode||area.code.split(".").pop()};
      openAdminDivision(c,{id:code,code,name:s.name},division);
    }));
  }
  draw();
}
function mountForeignAdminDivision(c,s,d,pack){
  const panel=$("foreignAdminDivisionContents");if(!panel)return;
  if(d.externalSource==="geoBoundaries gbOpen"){
    const match=(pack.divisions||[]).find(item=>item.level===d.level && folded(item.name)===folded(d.name));
    if(!match){
      const rawSource=d.boundarySourceURL||"";
      const sourceHref=rawSource.startsWith("https://")||rawSource.startsWith("http://")?rawSource:(rawSource?"https://"+rawSource:"");
      panel.innerHTML='<div class="detail-list"><div class="detail-row"><span>Administrative level</span><span>ADM'+d.level+'</span></div><div class="detail-row"><span>Local designation</span><span>'+esc(d.boundaryCanonical||d.boundaryType||"Administrative area")+'</span></div><div class="detail-row"><span>Source</span><span>'+esc(d.boundarySource||"geoBoundaries gbOpen")+'</span></div><div class="detail-row"><span>Reference year</span><span>'+esc(d.boundaryYearRepresented||"Not stated")+'</span></div><div class="detail-row"><span>Licence</span><span>'+esc(d.boundaryLicense||"Not stated by source")+'</span></div></div>'+
        (sourceHref?'<p class="section-description"><a href="'+esc(sourceHref)+'" target="_blank" rel="noopener">Open original boundary source</a></p>':'')+
        notice("This administrative unit is recorded in geoBoundaries. It has not been assigned to a GeoNames parent or city list because a reliable parent match was not supplied.","Cross-source link not verified");
      return;
    }
    d={...match,...d,code:match.code,parentCode:match.parentCode};
  }
  const children=(pack.divisions||[]).filter(x=>x.level===d.level+1 && x.parentCode===d.code);
  const prefix=d.code+".";
  const rows=(pack.records||[]).filter(r=>{
    if(r.historical || !((r.featureClass==="P") || (r.featureClass==="L"&&r.featureCode==="LCTY")))return false;
    const path=[r.admin1Code,r.admin2Code,r.admin3Code,r.admin4Code,r.admin5Code].filter(Boolean).join(".");
    return path===d.code || path.startsWith(prefix);
  }).sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
  let limit=80,query="";
  function draw(){
    const q=folded(query);
    const filtered=q?rows.filter(r=>folded(r.name).includes(q)||folded(r.asciiName).includes(q)||folded(r.admin2Name).includes(q)):rows;
    const shown=filtered.slice(0,limit);
    panel.innerHTML=
      '<h2 class="section-title">Lower administrative divisions</h2>'+
      (children.length?'<p class="section-description">'+children.length.toLocaleString()+' child administrative divisions are recorded at level '+(d.level+1)+'.</p><div class="subdivision-grid">'+
        children.map(x=>'<button class="subdivision-card" data-admin-child="'+esc(x.code)+'"><strong>'+esc(x.name)+'</strong><small>Administrative level '+x.level+'</small><span class="sub-meta">Open area →</span></button>').join("")+
      '</div>':'<div class="notice-panel"><p>No deeper administrative division layer is supplied for this area in the current source snapshot.</p></div>')+
      '<h2 class="section-title">Cities, towns and localities</h2>'+
      '<p class="section-description">'+rows.length.toLocaleString()+' populated-place and locality records within '+esc(d.name)+'.</p>'+
      '<div class="directory-search"><span>⌕</span><input id="adminPlaceFilter" type="search" placeholder="Filter locations in '+esc(d.name)+'…" value="'+esc(query)+'"></div>'+
      '<div class="continent-title"><span class="step-kicker">LOCATIONS</span><span class="muted-small">Showing '+shown.length.toLocaleString()+' of '+filtered.length.toLocaleString()+'</span></div>'+
      (shown.length?'<div class="subdivision-grid">'+shown.map(r=>'<button class="subdivision-card" data-admin-place="'+esc(r.id)+'"><strong>'+esc(r.name)+'</strong><small>'+esc(r.featureCode||"Locality")+'</small><span class="sub-meta">'+(r.population?'Population: '+Number(r.population).toLocaleString():'Population not stated')+'</span></button>').join("")+'</div>':'<div class="empty-panel"><strong>No locations matched this filter</strong><p>Try a different name or search from the global finder.</p></div>')+
      (shown.length<filtered.length?'<div style="text-align:center;margin:18px 0"><button class="outline-button" id="adminLoadMore">Load more locations</button></div>':'');
    panel.querySelector("#adminPlaceFilter")?.addEventListener("input",e=>{
      query=e.target.value;limit=80;draw();
      const input=panel.querySelector("#adminPlaceFilter");input.focus();input.setSelectionRange(input.value.length,input.value.length);
    });
    panel.querySelector("#adminLoadMore")?.addEventListener("click",()=>{limit+=80;draw();});
    panel.querySelectorAll("[data-admin-child]").forEach(b=>b.addEventListener("click",()=>{
      const child=children.find(x=>x.code===b.dataset.adminChild);if(child)openAdminDivision(c,s,child);
    }));
    panel.querySelectorAll("[data-admin-place]").forEach(b=>b.addEventListener("click",()=>{
      const place=rows.find(x=>String(x.id)===b.dataset.adminPlace);if(place)openPlace(c,s,place);
    }));
  }
  draw();
}
function jurisdictionContext(p,c){
  const s=p.state||null;
  if(p.type==="state")return {id:String(s?.id||s?.code||s?.name||""),name:s?.name||"State",kind:s?.name==="Federal Capital Territory"?"federal territory":"state / province / region",level:1,countryCode:c.alpha2,countryName:c.name,parentName:c.name};
  if(p.type==="lga")return {id:String(p.lga?.id||p.lga?.name||""),name:p.lga?.name||"Local Government Area",kind:"local government area",level:2,countryCode:c.alpha2,countryName:c.name,parentName:s?.name||c.name,stateName:s?.name||""};
  if(p.type==="ward")return {id:String(p.ward?.id||p.ward?.name||""),name:p.ward?.name||"Ward",kind:"ward / local community",level:3,countryCode:c.alpha2,countryName:c.name,parentName:p.lga?.name||s?.name||c.name,stateName:s?.name||"",lgaName:p.lga?.name||""};
  if(p.type==="admin-division")return {id:String(p.division?.code||p.division?.id||p.division?.name||""),name:p.division?.name||"Administrative division",kind:"administrative division",level:Number(p.division?.level)||null,countryCode:c.alpha2,countryName:c.name,parentName:s?.name||c.name,stateName:s?.name||""};
  if(p.type==="city")return {id:String(p.id||p.name||""),name:p.name||"City",kind:"city / local jurisdiction",level:null,countryCode:c.alpha2,countryName:c.name,parentName:s?.name||c.name,stateName:s?.name||""};
  if(p.type==="place")return {id:String(p.place?.id||p.id||p.place?.name||""),name:p.place?.name||"Populated place",kind:"populated place",level:null,countryCode:c.alpha2,countryName:c.name,parentName:p.place?.admin2Name||s?.name||c.name,stateName:s?.name||p.place?.admin1Name||""};
  return null;
}
function legalRegistryEntry(j){
  return (S.legalRegistry?.jurisdictions||[]).find(item=>String(item.countryCode||"").toUpperCase()===String(j.countryCode||"").toUpperCase()&&String(item.jurisdictionId||"")===String(j.id||""))||null;
}
function safeLegalUrl(value){
  const url=String(value||"").trim();
  return /^https:\/\//i.test(url)?url:"";
}

function constitutionCatalogEntry(c){
  return (S.constitutionCatalog?.entries||[]).find(item=>String(item.countryCode||"").toUpperCase()===String(c?.alpha2||"").toUpperCase())||null;
}
function countryConstitutionSummary(c){
  const entry=constitutionCatalogEntry(c);
  const docs=(entry?.documents||[]).filter(doc=>doc&&safeConstitutionPath(doc.localTextPath));
  const verified=docs.filter(doc=>doc.verificationStatus==="verified").length;
  if(!docs.length)return notice("The Constitution text has not yet been imported into World Law Atlas for this country. This is a collection gap, not evidence that no Constitution exists.","Constitution not yet stored");
  const pending=docs.length-verified;
  const status=verified
    ? verified+" verified local Constitution document"+(verified===1?"":"s")+(pending?", with "+pending+" additional candidate text"+(pending===1?"":"s"):"")+"."
    : docs.length+" local Constitution text candidate"+(docs.length===1?" is":"s are")+" stored inside World Law Atlas. Official currency and consolidation review is still pending.";
  return notice(status+" Open National Constitution to read the stored text inside the Atlas.","Local constitutional texts");
}
function safeConstitutionPath(value){
  const path=String(value||"");
  return /^\.\/data\/legal\/constitutions\/[A-Za-z0-9._/-]+\.json$/.test(path)&&!path.includes("..");
}
function renderConstitutionCollection(c){
  const entry=constitutionCatalogEntry(c);
  const docs=Array.isArray(entry?.documents)?entry.documents:[];
  const localDocs=docs.filter(doc=>doc&&doc.documentId&&safeConstitutionPath(doc.localTextPath));
  const docsHtml=localDocs.map(doc=>{
    const verified=doc.verificationStatus==="verified";
    const evidenceLabel=verified?"Verified local text":"Imported source text · verification pending";
    const details=[doc.originalLanguage?"Original language: "+doc.originalLanguage:"",doc.effectiveDate?"Effective: "+doc.effectiveDate:"",doc.currentStatus||"Status not recorded",doc.lastAmended?"Amended through: "+doc.lastAmended:"",doc.lastVerified?"Verified: "+doc.lastVerified:"",evidenceLabel].filter(Boolean);
    return '<article class="extra-law-record constitution-record"><div class="extra-law-record-top"><strong>'+esc(doc.title||"Constitutional instrument")+'</strong><span>'+esc(doc.documentType||"Constitution")+'</span></div>'+
      '<div class="extra-law-meta">'+details.map(x=>'<span>'+esc(x)+'</span>').join("")+'</div>'+
      '<button class="primary-button constitution-read-button" type="button" data-read-constitution="'+esc(doc.documentId||"")+'">Read inside World Law Atlas →</button></article>';
  }).join("");
  const status=entry?.coverageStatus||"research-pending";
  const statusLabel=status==="official-text-verified"?"Official text verified":status==="framework-verified-no-single-text"?"Constitutional framework verified":status==="conflicting-authoritative-sources"?"Conflicting sources require review":status==="source-unavailable-after-review"?"Official source unavailable after review":status==="source-candidate-found"?"Candidate source found":"Research pending";
  const intro=localDocs.length
    ?'<div class="extra-law-list">'+docsHtml+'</div>'
    :'<div class="empty-panel"><strong>The Constitution text for '+esc(c.name)+' has not yet been stored in World Law Atlas.</strong><p>This is an unfinished collection task. The Atlas will show the complete text here once a verified, locally stored document has been added.</p></div>';
  const framework=entry?.constitutionalSystemType&&entry.constitutionalSystemType!=="not-yet-classified"?entry.constitutionalSystemType:"Not yet established";
  return '<h2 class="section-title">Constitution reader</h2>'+
    '<p class="section-description">Read the full text inside this page. The reader uses Constitution files stored in the World Law Atlas repository; it does not send you to another website.</p>'+
    '<div class="detail-list constitution-status-list"><div class="detail-row"><span>Collection status</span><span>'+esc(statusLabel)+'</span></div>'+
    '<div class="detail-row"><span>Constitutional system</span><span>'+esc(framework)+'</span></div>'+
    '<div class="detail-row"><span>Last verified</span><span>'+esc(entry?.lastVerified||"Not yet verified")+'</span></div></div>'+
    intro+
    '<div id="constitutionReader" class="constitution-reader" hidden></div>'+
    '<div class="notice-panel constitution-rights-note"><span class="notice-icon">ⓘ</span><p>Only complete texts with verified source, current legal status, language, amendment information and permission for local publication can be shown as verified. Historical documents must be clearly labelled.</p></div>';
}
async function openConstitutionDocument(countryCode,documentId){
  const c=country(countryCode);
  const entry=constitutionCatalogEntry(c);
  const doc=(entry?.documents||[]).find(item=>String(item.documentId||"")===String(documentId||""));
  if(!doc||!safeConstitutionPath(doc.localTextPath)){
    toast("This constitutional text is not available as a verified local Atlas document.");
    return;
  }
  const reader=$("constitutionReader");
  if(!reader)return;
  reader.hidden=false;
  reader.innerHTML='<div class="empty-panel"><strong>Loading Constitution…</strong><p>Opening the locally stored text.</p></div>';
  try{
    const response=await fetch(doc.localTextPath,{cache:"force-cache"});
    if(!response.ok)throw new Error("Local Constitution file not found.");
    const payload=await response.json();
    if(payload.countryCode!==c.alpha2||payload.documentId!==doc.documentId||!Array.isArray(payload.sections))throw new Error("The local document failed its identity or structure check.");
    const sections=payload.sections.filter(section=>section&&typeof section.text==="string");
    if(!sections.length)throw new Error("The local Constitution file contains no readable sections.");
    const title=payload.title||doc.title||c.name+" Constitution";
    const sectionMarkup=sections.map((section,index)=>{
      const level=Math.min(4,Math.max(1,Number(section.level)||1));
      const heading=section.title?'<h'+(level+1)+'>'+esc(section.title)+'</h'+(level+1)+'>':"";
      const paragraphs=section.text.split(/\n{2,}/).map(part=>'<p>'+esc(part).replace(/\n/g,"<br>")+'</p>').join("");
      return '<section class="constitution-article" id="constitution-section-'+index+'" data-constitution-section><div class="constitution-section-ref">'+esc(section.reference||section.id||("Section "+(index+1)))+'</div>'+heading+paragraphs+'</section>';
    }).join("");
    const verified=doc.verificationStatus==="verified";
    const sourceStatus=verified?"Verified text":"Imported text · verification pending";
    reader.innerHTML='<div class="constitution-reader-head"><div><span class="step-kicker">'+esc(c.name.toUpperCase())+'</span><h2>'+esc(title)+'</h2><p>'+esc(payload.originalLanguage||doc.originalLanguage||"Language not recorded")+' · '+esc(doc.currentStatus||"Status not recorded")+' · '+sourceStatus+'</p></div><button type="button" class="outline-button constitution-close" data-close-constitution>Close reader</button></div>'+
      (!verified?'<div class="notice-panel"><span class="notice-icon">ⓘ</span><p>This text has been imported into World Law Atlas, but its present-day legal status or official consolidation has not yet been independently confirmed. Read the source notes before relying on it.</p></div>':"")+
      '<div class="constitution-reader-tools"><label><span>SEARCH THIS CONSTITUTION</span><input type="search" id="constitutionTextSearch" placeholder="Search words, articles or sections…"></label><span id="constitutionSearchCount">'+sections.length+' sections</span></div>'+
      '<nav class="constitution-toc" aria-label="Constitution table of contents"><strong>CONTENTS</strong><div>'+sections.map((section,index)=>'<a href="#constitution-section-'+index+'">'+esc(section.title||section.reference||("Section "+(index+1)))+'</a>').join("")+'</div></nav>'+
      '<div class="constitution-full-text">'+sectionMarkup+'</div>'+
      '<div class="constitution-source-note"><strong>Issuing authority:</strong> '+esc(doc.issuingAuthority||"Not recorded")+'<br><strong>Source record:</strong> Retained in the Atlas document metadata; this reader has no external reading link.<br><strong>Last verified:</strong> '+esc(doc.lastVerified||"Not yet verified")+'</div>';
    const search=$("constitutionTextSearch");
    search.addEventListener("input",()=>{
      const query=folded(search.value);
      let visible=0;
      reader.querySelectorAll("[data-constitution-section]").forEach(section=>{
        const match=!query||folded(section.textContent).includes(query);
        section.hidden=!match;
        if(match)visible++;
      });
      $("constitutionSearchCount").textContent=visible+" of "+sections.length+" sections";
    });
    const close=reader.querySelector("[data-close-constitution]");
    close?.addEventListener("click",()=>{reader.hidden=true;reader.innerHTML="";});
    reader.scrollIntoView({behavior:"smooth",block:"start"});
  }catch(error){
    reader.innerHTML='<div class="empty-panel"><strong>Constitution could not be opened.</strong><p>'+esc(error.message||"Local document unavailable.")+'</p></div>';
  }
}
function jurisdictionTools(p,c){
  const j=jurisdictionContext(p,c);if(!j)return "";
  return '<section class="jurisdiction-tools" aria-label="Jurisdiction legal resources">'+
    '<div class="jurisdiction-tools-copy"><span class="step-kicker">LOCAL LEGAL RESEARCH</span><strong>Explore the laws that apply in '+esc(j.name)+'</strong><p>Open additional local laws and rules verified for this jurisdiction, or move to the country-wide legal framework.</p></div>'+
    '<button class="primary-button" data-action="extra-laws">Extra Laws &amp; Rules <span aria-hidden="true">→</span></button>'+
    '<div class="jurisdiction-national-links"><span>'+esc(c.name.toUpperCase())+' LEGAL FRAMEWORK</span><button class="outline-button country-law-button" data-action="constitution">'+esc(c.name)+' Constitution</button><button class="outline-button country-law-button" data-action="national-laws">'+esc(c.name)+' National Laws &amp; Rules</button></div>'+
    '</section>';
}
function renderLocation(){
  const p=S.pageData, c=p.country || country("NG"), root=$("page-location");
  if(!c){home();return;}
  let bc=[{name:"Home",action:"home"},{name:c.name,action:"country",id:c.alpha2}], h="", body="";
  if(p.type==="country"){
    bc=[{name:"Home",action:"home"},{name:c.name}];
    h=hero("COUNTRY / AREA",c.name,"Explore this country's constitution, national laws and available state, regional and local jurisdictions.",c.flag,[c.region||"Region unclassified",c.unMember?"UN member state":c.independent?"Independent state":"Country / area",c.capital?"Capital: "+c.capital:"Capital not recorded"]);
    body='<h2 class="section-title">Explore this legal system</h2><div class="option-grid">'+
      card("§","National constitution","Open the constitutional text, versions and amendments when verified.","constitution")+
      card("⚖","National laws & regulations","Browse Acts, legislation and official legal instruments.","national-laws")+
      card("⌑","States, provinces & regions",c.alpha2==="NG"?"Browse Nigeria's 36 states and the Federal Capital Territory.":"Subnational data will be added as each jurisdiction dataset is verified.","subdivisions",c.alpha2==="NG"?"37 state-level entities":"Not loaded")+
      card("⌖","Cities & local areas","Explore recorded capitals and local administrative geography.","local-places")+
      '</div>'+(c.alpha2==="NG"?renderStateList(c):'<div id="foreignAdminPanel"><div class="empty-panel"><strong>Loading worldwide state and province records…</strong><p>Only this country\'s location pack is being loaded.</p></div></div>')+
      '<div id="foreignBoundaryLevels"></div>'+
      '<div id="foreignCSCLocations"></div>'+
      '<div id="foreignCountryPlaces"></div>'+
      countryConstitutionSummary(c)+notice("National laws and regulations are a separate collection phase and are not yet fully populated.","National legislation not loaded");
  } else if(p.type==="state" && c.alpha2!=="NG"){
    const s=p.state;
    bc.push({name:s.name});
    h=hero("STATE / PROVINCE / REGION",s.name,"Explore the first-level administrative division and its populated places.",c.flag,[c.name,s.code||"Administrative division"]);
    body='<div id="foreignStatePlaces"><div class="empty-panel"><strong>Loading locations…</strong><p>Loading the full country gazetteer for '+esc(c.name)+'.</p></div></div><div id="cscStatePlaces"></div>';
  } else if(p.type==="state"){
    const s=p.state, lgas=s.lgas||[];
    bc.push({name:s.name});
    h=hero(s.name==="Federal Capital Territory"?"FEDERAL TERRITORY":"STATE / PROVINCE",s.name,"Explore this jurisdiction, its capital city and local administrative areas.",c.flag,["Capital: "+s.capital,lgas.length+" local government areas"]);
    body='<h2 class="section-title">Legal collections</h2><div class="option-grid">'+card("§","State constitution","Check for a distinct state constitution where applicable.","state-constitution")+card("⚖","State laws & regulations","Explore state legislation and official regulations.","state-laws")+'</div>'+
      '<h2 class="section-title">Cities & local areas</h2><p class="section-description">The capital is shown separately. The directory lists LGAs; LGAs are local administrative areas, not a complete city gazetteer.</p>'+
      '<button class="subdivision-card capital-card" data-action="capital"><strong>⌖ '+esc(s.capital)+'</strong><small>State capital · city record</small><span class="sub-meta">Open city page →</span></button>'+
      '<div class="selector-panel"><label><span>SELECT AN LGA</span><select id="lgaSelect"><option value="">Choose a local government area</option>'+lgas.map(l=>'<option value="'+esc(l.id)+'">'+esc(l.name)+'</option>').join("")+'</select></label><button class="primary-button" data-action="selected-lga">Open local area →</button></div>'+
      '<div class="subdivision-grid">'+lgas.map(l=>'<button class="subdivision-card" data-action="open-lga" data-id="'+esc(l.id)+'"><strong>'+esc(l.name)+'</strong><small>Local Government Area</small><span class="sub-meta">'+(l.wards||[]).length+' wards / local communities</span></button>').join("")+'</div>'+
      renderPlacesInState(s,c)+'<div id="cscStatePlaces"></div>'+notice("This dataset provides LGAs and wards, not every settlement, town, village or neighbourhood. Populated places are shown separately when available.","Geographic data note");
  } else if(p.type==="city"){
    const s=p.state; bc.push({name:s.name,action:"open-state",id:s.id},{name:p.name});
    h=hero("CITY / STATE CAPITAL",p.name,"Recorded state capital for "+s.name+". Detailed municipal boundaries and city-specific legal records can be added as verified sources become available.",c.flag,["State capital",s.name]);
    body='<h2 class="section-title">Explore the wider jurisdiction</h2><div class="option-grid">'+card("⌂","State legal framework","Explore the laws and legal collections of the wider state.","state-laws")+card("⌖","Local government areas","Browse local administrative areas within this state.","back-state")+'</div>'+notice("This page identifies the state capital; it is not yet a complete gazetteer of settlements or city-specific bylaws.","City legal data not loaded");
  } else if(p.type==="admin-division"){
    const s=p.state,d=p.division;
    if(s)bc.push({name:s.name,action:"open-state",id:s.id});
    bc.push({name:d.name});
    h=hero("ADMINISTRATIVE DIVISION · LEVEL "+d.level,d.name,"Explore lower administrative divisions and populated places within this area.",c.flag,[c.name,s?s.name:"",d.level+" administrative level"].filter(Boolean));
    body='<div id="foreignAdminDivisionContents"><div class="empty-panel"><strong>Loading administrative area…</strong><p>Loading child divisions and locations for '+esc(d.name)+'.</p></div></div>';
  } else if(p.type==="place"){
    const s=p.state, place=p.place;
    if(s) bc.push({name:s.name,action:"open-state",id:s.id});
    bc.push({name:place.name});
    const placeSource=place.source||"GeoNames";
    const placeSourceIdLabel=placeSource==="Countries States Cities Database"?"Source record ID":"GeoNames ID";
    const placeSourceId=place.sourceId||place.id||"Not supplied";
    h=hero(place.featureClass==="A"?"ADMINISTRATIVE AREA":place.featureClass==="L"?"LOCALITY":"POPULATED PLACE",place.name,"A geographic record in "+(s?s.name+", ":"")+c.name+". Source: "+placeSource+".",c.flag,[s?s.name:(place.admin1Name||"Administrative area"),place.featureCode||"Geographic record"]);
    body='<h2 class="section-title">Location record</h2><div class="detail-list"><div class="detail-row"><span>Country</span><span>'+esc(c.name)+'</span></div><div class="detail-row"><span>State / region</span><span>'+esc(s?s.name:(place.admin1Name||"Not matched"))+'</span></div><div class="detail-row"><span>Local administrative area</span><span>'+esc(place.admin2Name||place.lga||"Not supplied")+'</span></div><div class="detail-row"><span>Feature type</span><span>'+esc(place.featureCode||"Not supplied")+'</span></div><div class="detail-row"><span>Population</span><span>'+(place.population?Number(place.population).toLocaleString():"Not stated")+'</span></div><div class="detail-row"><span>Coordinates</span><span>'+(place.lat&&place.lon?esc(place.lat+", "+place.lon):"Not supplied")+'</span></div><div class="detail-row"><span>'+esc(placeSourceIdLabel)+'</span><span>'+esc(placeSourceId)+'</span></div>'+(place.sourceVersion?'<div class="detail-row"><span>Source version</span><span>'+esc(place.sourceVersion)+'</span></div>':"")+'<div class="detail-row"><span>Record status</span><span>'+(place.historical?"Historical / inactive record":"Current gazetteer record")+'</span></div></div>'+notice("Geographic records help identify places. They do not prove a location's legal boundaries or which local laws apply.","Geographic record note");
  } else if(p.type==="lga"){
    const s=p.state,l=p.lga, wards=l.wards||[]; bc.push({name:s.name,action:"open-state",id:s.id},{name:l.name});
    h=hero("LOCAL GOVERNMENT AREA",l.name,"A Local Government Area in "+s.name+", "+c.name+". Explore the ward-level areas recorded under this LGA.",c.flag,[s.name,wards.length+" wards"]);
    body='<h2 class="section-title">Wards & local communities</h2><p class="section-description">Ward records are an administrative tier; they are not a complete list of cities, towns or villages.</p><div class="subdivision-grid">'+wards.map(w=>'<button class="subdivision-card" data-action="open-ward" data-id="'+esc(w.id)+'"><strong>'+esc(w.name)+'</strong><small>Ward / local community record</small>'+(w.lat&&w.lon?'<span class="sub-meta">'+Number(w.lat).toFixed(3)+', '+Number(w.lon).toFixed(3)+'</span>':"")+'</button>').join("")+'</div>'+notice("A ward should not be treated as a city or as proof of a particular local law.","Administrative level note");
  } else if(p.type==="ward"){
    const s=p.state,l=p.lga,w=p.ward; bc.push({name:s.name,action:"open-state",id:s.id},{name:l.name,action:"open-lga",id:l.id},{name:w.name});
    h=hero("WARD / LOCAL COMMUNITY",w.name,"A ward-level administrative record within "+l.name+", "+s.name+", "+c.name+".",c.flag,[s.name,l.name]);
    body='<h2 class="section-title">Location record</h2><div class="detail-list"><div class="detail-row"><span>Country</span><span>'+esc(c.name)+'</span></div><div class="detail-row"><span>State</span><span>'+esc(s.name)+'</span></div><div class="detail-row"><span>Local Government Area</span><span>'+esc(l.name)+'</span></div><div class="detail-row"><span>Coordinates</span><span>'+(w.lat&&w.lon?esc(w.lat+", "+w.lon):"Not supplied")+'</span></div></div>'+notice("Ward-specific regulations and municipal legal instruments are not yet part of the legal collection.","Local legal data not loaded");
  } else if(p.type==="extra-laws"){
    const j=p.jurisdiction||{id:"",name:c.name,kind:"jurisdiction",countryCode:c.alpha2,countryName:c.name};
    const entry=legalRegistryEntry(j);
    const sources=Array.isArray(entry?.sources)?entry.sources:[];
    const laws=(Array.isArray(entry?.laws)?entry.laws:[]).filter(law=>law&&law.verificationStatus==="verified"&&safeLegalUrl(law.sourceUrl));
    const reviewedSource=sources.some(source=>source&&source.verified===true&&safeLegalUrl(source.url));
    const reviewedNone=entry?.reviewStatus==="reviewed-none"&&reviewedSource;
    bc.push({name:j.name,action:"back"},{name:"Extra Laws & Rules"});
    h=hero("SUBNATIONAL LEGAL COLLECTION","Extra Laws & Rules","Additional laws, by-laws, regulations and local instruments for "+j.name+".",c.flag,[j.kind||"Subnational jurisdiction",j.parentName||c.name,c.name]);
    const lawCards=laws.map(law=>'<article class="extra-law-record"><div class="extra-law-record-top"><strong>'+esc(law.title||"Untitled legal instrument")+'</strong><span>'+esc(law.documentType||"Legal instrument")+'</span></div><p>'+esc(law.summary||"Verified legal instrument from the issuing authority.")+'</p><div class="extra-law-meta">'+[law.issuingAuthority,law.effectiveDate?"Effective "+law.effectiveDate:"",law.currentStatus||""].filter(Boolean).map(value=>'<span>'+esc(value)+'</span>').join("")+'</div><a href="'+esc(safeLegalUrl(law.sourceUrl))+'" target="_blank" rel="noopener noreferrer">Open verified official source ↗</a></article>').join("");
    const sourceLinks=sources.filter(source=>source&&source.verified===true&&safeLegalUrl(source.url)).map(source=>'<a href="'+esc(safeLegalUrl(source.url))+'" target="_blank" rel="noopener noreferrer">'+esc(source.title||source.authority||"Official source")+' ↗</a>').join("");
    const emptyMessage=reviewedNone
      ? notice("The latest documented official-source review ("+esc(entry.reviewedAt||"date not recorded")+") did not identify additional local laws or rules. The reviewed sources are listed below.","No additional local laws identified in reviewed sources")
      : notice("No verified additional local laws or rules have been imported for this jurisdiction yet. This is a coverage gap in the Atlas, not proof that no local laws exist.","Local legal sources not yet verified");
    body='<h2 class="section-title">Additional local laws and rules</h2>'+
      (laws.length?'<div class="extra-law-list">'+lawCards+'</div>':emptyMessage)+
      (sourceLinks?'<h3 class="section-title">Sources reviewed</h3><div class="extra-law-sources">'+sourceLinks+'</div>':"")+
      '<h2 class="section-title">Country-wide legal framework</h2><p class="section-description">The country constitution and national legislation apply alongside any valid subnational rules.</p><div class="jurisdiction-national-links jurisdiction-national-links-page"><button class="outline-button country-law-button" data-action="constitution">'+esc(c.name)+' Constitution</button><button class="outline-button country-law-button" data-action="national-laws">'+esc(c.name)+' National Laws &amp; Rules</button></div>'+
      notice("A legal instrument appears here only after its issuing authority, official source, jurisdiction, effective date and current status have been checked.","Verification policy");
  } else if(p.type==="constitution"){
    bc.push({name:"National constitution"});
    h=hero("NATIONAL CONSTITUTION","Constitution of "+c.name,"Explore this jurisdiction’s current constitutional text or constitutional framework, verified against authoritative sources.",c.flag,[c.region||"Region unclassified",c.independent?"Independent state":"Country / area"]);
    body=renderConstitutionCollection(c);
  } else {
    const names={"constitution":"National constitution","national-laws":"National laws & regulations","state-constitution":"State constitution","state-laws":"State laws & regulations","local-places":"Cities & local areas","subdivisions":"States, provinces & regions"};
    const title=names[p.type]||"Legal collection"; bc.push({name:title});
    h=hero("LEGAL COLLECTION",title,"This collection belongs to "+(p.state?p.state.name:c.name)+", "+c.name+". Documents will appear after authoritative sources have been collected and verified.",c.flag,[]);
    body='<div class="empty-panel"><strong>Legal documents are not loaded yet</strong><p>No document for this selection has been imported and verified. Placeholder text will not be displayed as law.</p></div>'+notice("Production entries will include official source, effective date, legal status, language, version and amendment history.","Source verification required");
  }
  const toolsHtml=["state","city","admin-division","place","lga","ward"].includes(p.type)?jurisdictionTools(p,c):"";
  root.innerHTML=breadcrumbs(bc)+h+toolsHtml+body;
  root.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>locationAction(b.dataset.action,b.dataset.id)));
  if(p.type==="constitution"){
    root.querySelectorAll("[data-read-constitution]").forEach(button=>button.addEventListener("click",()=>openConstitutionDocument(c.alpha2,button.dataset.readConstitution)));
  }
  if(p.type==="country"){
    const isCurrent=()=>S.pageData?.type==="country"&&S.pageData.country?.alpha2===c.alpha2;
    loadCountryAdminIndex(c.alpha2).then(index=>{
      if(!isCurrent())return;
      const viewPack={
        ...index,records:[],adminBoundaryLayers:[],
        csc:{states:[],counties:[],cities:[],source:"Countries States Cities Database"}
      };
      if(c.alpha2!=="NG")mountForeignAdminPanel(c,viewPack);
      return loadCountrySupplemental(c.alpha2).then(extra=>{
        if(!isCurrent())return;
        viewPack.adminBoundaryLayers=extra.adminBoundaryLayers;
        viewPack.csc=extra.csc;
        if(c.alpha2!=="NG")mountForeignAdminPanel(c,viewPack);
        mountBoundaryLevelExplorer(c,viewPack);
        mountCSCCountryExplorer(c,viewPack);
      });
    }).catch(error=>{
      if(!isCurrent())return;
      const panel=$("foreignAdminPanel")||$("foreignBoundaryLevels");
      if(panel)panel.innerHTML='<div class="empty-panel"><strong>Country administrative index unavailable</strong><p>'+esc(error.message)+'</p></div>';
    });
  }
  if(p.type==="state" && c.alpha2!=="NG"){
    const isCurrent=()=>S.pageData?.type==="state"&&S.pageData.country?.alpha2===c.alpha2&&String(S.pageData.state?.id||"")===String(p.state?.id||"");
    loadCountryPack(c.alpha2).then(pack=>{
      if(!isCurrent())return;
      mountForeignStatePlaces(c,p.state,pack);
    }).catch(error=>{
      if(!isCurrent())return;
      const panel=$("foreignStatePlaces");
      if(panel)panel.innerHTML='<div class="empty-panel"><strong>State location pack unavailable</strong><p>'+esc(error.message)+'</p></div>';
    });
    loadCountrySupplemental(c.alpha2).then(()=>loadCountryPack(c.alpha2)).then(pack=>{
      if(!isCurrent())return;
      attachCountrySupplemental(c.alpha2);
      mountCSCStatePlaces(c,p.state,pack);
    }).catch(error=>console.info("Supplementary state places unavailable",error));
  }
  if(p.type==="state" && c.alpha2==="NG"){
    const isCurrent=()=>S.pageData?.type==="state"&&S.pageData.country?.alpha2==="NG"&&String(S.pageData.state?.id||"")===String(p.state?.id||"");
    loadCountryPack("NG").then(pack=>{
      if(!isCurrent())return;
      mountForeignStatePlaces(c,p.state,pack);
    }).catch(error=>{
      if(!isCurrent())return;
      const panel=$("countryGazetteerPlaces");
      if(panel)panel.innerHTML='<div class="empty-panel"><strong>Global Nigeria place data unavailable</strong><p>'+esc(error.message)+'</p></div>';
    });
    loadCountrySupplemental("NG").then(()=>loadCountryPack("NG")).then(pack=>{
      if(!isCurrent())return;
      attachCountrySupplemental("NG");
      mountCSCStatePlaces(c,p.state,pack);
    }).catch(error=>console.info("Supplementary Nigeria state places unavailable",error));
  }
  if(p.type==="admin-division"){
    Promise.all([loadCountryPack(c.alpha2),loadCountrySupplemental(c.alpha2)]).then(([pack])=>{
      attachCountrySupplemental(c.alpha2);
      if(p.division.externalSource==="Countries States Cities Database")mountCSCAdminDivision(c,p.state,p.division,pack);
      else mountForeignAdminDivision(c,p.state,p.division,pack);
    }).catch(error=>{
      const panel=$("foreignAdminDivisionContents");
      if(panel)panel.innerHTML='<div class="empty-panel"><strong>Area data unavailable</strong><p>'+esc(error.message)+'</p></div>';
    });
  }
}
function locationAction(action,id){
  const p=S.pageData,c=p.country||country("NG"),s=p.state;
  if(action==="back")back();
  else if(action==="home")home();
  else if(action==="country")openCountry(country(id));
  else if(action==="open-state"){const x=c.alpha2==="NG"?stateById(id):(s&&(s.id===id||s.code===id)?s:null);if(x)openState(c,x);}
  else if(action==="capital")openCapital(c,s);
  else if(action==="open-lga"){const x=s && s.lgas.find(v=>v.id===id);if(x)openLga(c,s,x);}
  else if(action==="open-place"){const x=S.places.find(v=>String(v.id)===String(id));if(x)openPlace(c,s,x);}
  else if(action==="open-ward"){const l=p.lga,w=l && l.wards.find(v=>v.id===id);if(w)openWard(c,s,l,w);}
  else if(action==="selected-state"){const x=stateById($("countryStateSelect").value);if(x)openState(c,x);else toast("Select a state first.");}
  else if(action==="selected-lga"){const x=s && s.lgas.find(v=>v.id===$("lgaSelect").value);if(x)openLga(c,s,x);else toast("Select an LGA first.");}
  else if(action==="extra-laws"){
    const jurisdiction=jurisdictionContext(p,c);
    if(jurisdiction)navigate({type:"extra-laws",country:c,jurisdiction});
    else toast("This page is not linked to a subnational jurisdiction.");
  } else if(action==="constitution"||action==="national-laws"){
    navigate({type:action,country:c});
  } else if(action==="state-constitution"||action==="state-laws"){
    navigate({type:action,country:c,state:s});
  } else if(action==="subdivisions"||action==="local-places"){
    if(action==="subdivisions"&&c.alpha2==="NG"){toast("Choose one of the Nigerian states shown below.");return;}
    if(action==="local-places"){
      const panel=$("foreignCountryPlaces");
      if(panel){
        panel.scrollIntoView({behavior:"smooth",block:"start"});
        if(panel.dataset.loaded!=="true"){
          panel.innerHTML='<div class="empty-panel"><strong>Loading country-wide cities and localities…</strong><p>The list is built only when you open this section.</p></div>';
          Promise.all([loadCountryPack(c.alpha2),loadCountrySupplemental(c.alpha2)]).then(([pack])=>{attachCountrySupplemental(c.alpha2);mountForeignCountryPlaces(c,pack);}).catch(error=>{
            panel.innerHTML='<div class="empty-panel"><strong>Country locations unavailable</strong><p>'+esc(error.message)+'</p></div>';
          });
        }
      }
      return;
    }
    if(c.alpha2!=="NG"){
      $("foreignAdminPanel")?.scrollIntoView({behavior:"smooth",block:"start"});
      return;
    }
    navigate({type:action,country:c});
  } else if(action==="back-state")openState(c,s);
}
function renderRegion(region){
  const items=S.countries.filter(c=>c.region===region),root=$("page-location");
  root.innerHTML=breadcrumbs([{name:"Home",action:"home"},{name:region}])+hero("CONTINENT / REGION",region,"Browse "+items.length+" country and area records in "+region+". Select any entry to explore its available legal jurisdiction structure.","🌐",[items.length+" countries & areas"])+'<div class="subdivision-grid">'+items.map(c=>'<button class="subdivision-card" data-country="'+c.alpha2+'"><strong>'+esc(c.flag)+' '+esc(c.name)+'</strong><small>'+esc(c.subregion||c.region)+'</small><span class="sub-meta">'+(c.independent?"Independent state":c.unMember?"UN member state":"Country / area")+'</span></button>').join("")+'</div>';
  root.querySelectorAll("[data-country]").forEach(b=>b.addEventListener("click",()=>openCountry(country(b.dataset.country))));
}
function openRegion(region){S.stack.push({type:"home"});S.pageData={type:"continent",region,country:country("NG")};renderRegion(region);switchView("location");}
function fillCountries(region){
  const old=$("countrySelect").value,items=region?S.countries.filter(c=>c.region===region):S.countries;
  $("countrySelect").innerHTML='<option value="">Select a country or area</option>'+items.map(c=>'<option value="'+c.alpha2+'">'+esc(c.flag)+' '+esc(c.name)+'</option>').join("");
  if(items.some(c=>c.alpha2===old))$("countrySelect").value=old;
  fillStates($("countrySelect").value);
}
function renderForeignStateOptions(code,index,requestId){
  if($("countrySelect").value!==code||requestId!==S.stateLookupSequence)return "";
  const sel=$("stateSelect"),previous=sel.value;
  const divisions=getCountryAdminDivisions(code,index);
  const placeCount=Number(index.populatedPlaces||0)+Number(index.localities||0);
  if(!divisions.length){
    sel.innerHTML='<option value="">No first-level division supplied</option>';
    if(placeCount){
      sel.add(new Option("All available locations (country-wide)","__all__"));
      sel.disabled=false;
      $("pickerHint").textContent="No first-level division is supplied; "+placeCount.toLocaleString()+" populated places and localities are available country-wide.";
    }else{
      sel.disabled=true;
      $("pickerHint").textContent="No first-level divisions or populated places are supplied in this snapshot. Try the global search.";
    }
    return "";
  }
  sel.innerHTML='<option value="">Select a state / province / region</option>';
  divisions.forEach(d=>sel.add(new Option(d.name,d.code)));
  if(previous&&divisions.some(d=>d.code===previous))sel.value=previous;
  sel.disabled=false;
  $("pickerHint").textContent=divisions.length+" first-level administrative divisions available.";
  return sel.value;
}
async function fillStates(code){
  const requestId=(S.stateLookupSequence||0)+1;
  S.stateLookupSequence=requestId;
  const sel=$("stateSelect"),city=$("citySelect");
  sel.innerHTML='<option value="">'+(code==="NG"?"Select a state / FCT":code?"Loading states / provinces…":"Choose a country first")+'</option>';
  city.innerHTML='<option value="">Choose a state first</option>';sel.disabled=true;city.disabled=true;
  $("exploreSelection").disabled=!code;
  if(!code){$("pickerHint").textContent="Select a country to reveal its available jurisdictions.";return;}
  if(code==="NG"){
    sel.disabled=false;S.ng.states.forEach(s=>sel.add(new Option(s.name,s.id)));
    $("pickerHint").textContent="Nigeria: 36 states and the Federal Capital Territory. City and local-area choices load after a state is selected.";
    return;
  }
  try{
    // The small ADM1 pack is sufficient for this selector; the large place pack stays unloaded.
    const index=await loadCountryAdminIndex(code);
    if($("countrySelect").value!==code||requestId!==S.stateLookupSequence)return;
    const selected=renderForeignStateOptions(code,index,requestId);
    // Enrich the list from geoBoundaries and CSC after the fast first-level response.
    loadCountrySupplemental(code).then(()=>{
      if($("countrySelect").value!==code||requestId!==S.stateLookupSequence)return;
      const current=sel.value||selected;
      renderForeignStateOptions(code,index,requestId);
      if(current&&sel.value===current)fillCities(current);
    }).catch(error=>console.info("Supplementary administrative sources remain unavailable",error));
  }catch(error){
    if($("countrySelect").value!==code||requestId!==S.stateLookupSequence)return;
    sel.innerHTML='<option value="">Location data unavailable</option>';
    $("pickerHint").textContent="This country's administrative index could not be loaded. The global search may still find places.";
    console.warn(error);
  }
}
async function fillCities(id){
  const code=$("countrySelect").value,sel=$("citySelect");
  sel.innerHTML='<option value="">Loading cities and local areas…</option>';sel.disabled=true;
  if(!id||!code){sel.innerHTML='<option value="">Choose a state first</option>';return;}
  const supplementalReady=Boolean(S.countrySupplementalPacks[code]);
  const supplementalPromise=supplementalReady?Promise.resolve(S.countrySupplementalPacks[code]):loadCountrySupplemental(code);
  const refreshSupplemental=()=>{
    if(!supplementalReady)supplementalPromise.then(()=>{
      if($("stateSelect").value===id&&$("countrySelect").value===code)fillCities(id);
    }).catch(error=>console.info("Supplementary city results unavailable",error));
  };
  try{
    const pack=await loadCountryPack(code);
    if($("stateSelect").value!==id||$("countrySelect").value!==code)return;
    attachCountrySupplemental(code);
    let division=null,rows=[],cscRows=[];
    if(id==="__all__"){
      if(!pack._allPlaceRows){
        pack._allPlaceRows=(pack.records||[]).filter(row=>!row.historical&&
          (row.featureClass==="P"||(row.featureClass==="L"&&row.featureCode==="LCTY")))
          .sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
      }
      rows=pack._allPlaceRows;
      if(!pack._allCSCPlaceRows){
        pack._allCSCPlaceRows=(pack.csc?.cities||[]).filter(row=>!/^adm[1-5]$/i.test(String(row.type||"")))
          .sort((a,b)=>(b.population||0)-(a.population||0)||a.name.localeCompare(b.name));
      }
      cscRows=pack._allCSCPlaceRows;
      sel.innerHTML='<option value="">Choose a city or local area</option>';
      rows.slice(0,1000).forEach(row=>sel.add(new Option(row.name+" — "+(row.featureCode||"Populated place"),"PLACE:"+row.id)));
      cscRows.slice(0,1000).forEach(row=>sel.add(new Option(row.name+" — "+(row.typeLocal||row.type||"CSC place"),"CSCPLACE:"+row.id)));
      pack.activePlaceRecords=rows;pack.activeCSCPlaceRecords=cscRows;
      sel.disabled=false;
      $("pickerHint").textContent="Country-wide browse: "+rows.length.toLocaleString()+" GeoNames places and "+cscRows.length.toLocaleString()+" supplementary places. The selector shows up to 1,000 per source; global search reaches all indexed records.";
      refreshSupplemental();
      return;
    }
    if(code==="NG"){
      const ngState=stateById(id);
      const stateIndex=await loadCountryAdminIndex(code);
      const matching=(stateIndex.divisions||[]).find(row=>folded(row.name)===folded(ngState?.name));
      division=ngState?{...ngState,code:matching?.code||ngState.code||ngState.id}:null;
    }else{
      division=getCountryAdminDivisions(code).find(row=>row.code===id);
    }
    if(!division){sel.innerHTML='<option value="">Division not found</option>';return;}
    rows=getGeoNamesPlacesForState(pack,division.code||id,division.name);
    cscRows=getCSCStateCities(pack,division);
    pack.activePlaceRecords=rows;pack.activeCSCPlaceRecords=cscRows;
    sel.innerHTML='<option value="">Choose a city or local area</option>';
    if(code==="NG"&&division.capital)sel.add(new Option(division.capital+" — State capital","CAP:"+division.id));
    rows.slice(0,1000).forEach(row=>sel.add(new Option(row.name+" — "+(row.featureCode||"Populated place"),"PLACE:"+row.id)));
    cscRows.slice(0,1000).forEach(row=>sel.add(new Option(row.name+" — "+(row.typeLocal||row.type||"CSC place"),"CSCPLACE:"+row.id)));
    if(code==="NG"){
      (division.lgas||[]).forEach(lga=>sel.add(new Option(lga.name+" — LGA","LGA:"+lga.id)));
      $("pickerHint").textContent=division.name+": "+rows.length.toLocaleString()+" GeoNames places, "+cscRows.length.toLocaleString()+" supplementary places and "+(division.lgas||[]).length+" LGAs.";
    }else{
      const admin2=(pack.divisions||[]).filter(row=>Number(row.level)===2&&row.parentCode===id);
      admin2.forEach(row=>sel.add(new Option(row.name+" — local administrative area","ADMIN2:"+row.code)));
      const cscCounties=(pack.csc?.counties||[]).filter(row=>division.cscId&&Number(row.stateId)===Number(division.cscId));
      cscCounties.forEach(row=>sel.add(new Option(row.name+" — "+(row.typeLocal||row.type||"County"),"CSCCOUNTY:"+row.id)));
      $("pickerHint").textContent=division.name+": "+rows.length.toLocaleString()+" GeoNames places, "+cscRows.length.toLocaleString()+" supplementary places"+(admin2.length?" and "+admin2.length+" GeoNames second-level divisions":"")+(cscCounties.length?", "+cscCounties.length+" supplementary intermediate divisions":"")+".";
    }
    sel.disabled=false;
    refreshSupplemental();
  }catch(error){
    sel.innerHTML='<option value="">City data unavailable</option>';
    console.warn(error);
  }
}
function setupPicker(){
  const regions=[...new Set(S.countries.map(c=>c.region).filter(Boolean))].sort();
  $("continentSelect").innerHTML='<option value="">All continents and regions</option>'+regions.map(r=>'<option>'+esc(r)+'</option>').join("");
  fillCountries("");
  $("coverageCount").textContent=S.countries.length+" country / area entries";
  $("continentChips").innerHTML=regions.map((r,i)=>'<button class="continent-chip" data-region="'+esc(r)+'"><span class="continent-mark">'+["◎","◈","◇","◉","✧","◌"][i%6]+'</span><strong>'+esc(r)+'</strong></button>').join("");
  $("continentChips").querySelectorAll("[data-region]").forEach(b=>b.addEventListener("click",()=>openRegion(b.dataset.region)));
  $("continentSelect").addEventListener("change",()=>fillCountries($("continentSelect").value));
  $("countrySelect").addEventListener("change",()=>fillStates($("countrySelect").value));
  $("stateSelect").addEventListener("change",()=>fillCities($("stateSelect").value));
  $("exploreSelection").addEventListener("click",async()=>{
    const c=country($("countrySelect").value);if(!c){toast("Choose a country or area first.");return;}
    const stateId=$("stateSelect").value, selected=$("citySelect").value;
    if(c.alpha2==="NG"){
      const s=stateById(stateId);
      if(!s){openCountry(c);return;}
      if(!selected){openState(c,s);return;}
      if(selected.startsWith("CAP:")){openCapital(c,s);return;}
      if(selected.startsWith("LGA:")){const l=s.lgas.find(x=>x.id===selected.slice(4));if(l)openLga(c,s,l);return;}
      if(selected.startsWith("PLACE:")){
        try{const pack=await loadCountryPack("NG"),place=(pack.activePlaceRecords||pack.records).find(x=>String(x.id)===selected.slice(6));if(place)openPlace(c,s,place);else toast("That populated-place record is not in the current snapshot.");}
        catch(error){toast("Nigeria place data could not be loaded.");}
        return;
      }
      if(selected.startsWith("CSCPLACE:")){
        try{const pack=await loadCountryPack("NG"),row=(pack.activeCSCPlaceRecords||pack.csc?.cities||[]).find(x=>String(x.id)===selected.slice(9));if(row)openPlace(c,s,makeCSCPlace(c,row,pack.csc.sourceVersion));else toast("Supplementary place record not found.");}
        catch(error){toast("Supplementary Nigeria places could not be loaded.");}
        return;
      }
      openState(c,s);return;
    }
    if(!stateId){openCountry(c);return;}
    try{
      const pack=await loadCountryPack(c.alpha2);
      if(stateId==="__all__"){
        if(selected.startsWith("PLACE:")){
          const place=(pack.activePlaceRecords||pack.records||[]).find(row=>String(row.id)===selected.slice(6));
          if(place)openPlace(c,null,place);else toast("Place record not found in the current gazetteer.");
        }else if(selected.startsWith("CSCPLACE:")){
          const row=(pack.activeCSCPlaceRecords||pack.csc?.cities||[]).find(item=>String(item.id)===selected.slice(9));
          if(row)openPlace(c,null,makeCSCPlace(c,row,pack.csc.sourceVersion));else toast("Supplementary place record not found.");
        }else openCountry(c);
        return;
      }
      const d=getAdmin1Divisions(pack).find(x=>x.code===stateId);
      if(!d){openCountry(c);return;}
      const s={id:d.code,code:d.code,name:d.name,geonameId:d.geonameId||null};
      if(selected.startsWith("PLACE:")){
        const place=(pack.activePlaceRecords||pack.records).find(x=>String(x.id)===selected.slice(6));
        if(place)openPlace(c,s,place);else toast("Place record not found in the current gazetteer.");
      }else if(selected.startsWith("CSCPLACE:")){
        const row=(pack.activeCSCPlaceRecords||pack.csc?.cities||[]).find(x=>String(x.id)===selected.slice(9));
        if(row)openPlace(c,s,makeCSCPlace(c,row,pack.csc.sourceVersion));else toast("Supplementary place record not found.");
      }else if(selected.startsWith("CSCCOUNTY:")){
        const row=(pack.csc?.counties||[]).find(x=>String(x.id)===selected.slice(9));
        if(row)openAdminDivision(c,s,cscDivision(row,"county"));else toast("Supplementary administrative record not found.");
      }else if(selected.startsWith("ADMIN2:")){
        const area=(pack.divisions||[]).find(x=>x.level===2&&x.code===selected.slice(7));
        if(area)openPlace(c,s,{id:area.geonameId||area.code,name:area.name,asciiName:area.asciiName,featureClass:"A",featureCode:"ADM2",admin1Code:d.code,admin1Name:d.name,admin2Name:area.name});
      }else openState(c,s);
    }catch(error){toast("This country's location data could not be loaded.");}
  });
}
function buildIndex(){
  S.index=[];
  S.countries.forEach(c=>S.index.push({type:"country",id:c.alpha2,name:c.name,sub:(c.region||"Region unassigned")+" · "+(c.unMember?"UN member state":c.independent?"Independent state":"Country / area"),flag:c.flag,country:c,keys:[c.official,...(c.aliases||[])].filter(Boolean).join(" ")}));
  [...new Set(S.countries.map(c=>c.region).filter(Boolean))].forEach(r=>S.index.push({type:"continent",id:r,name:r,sub:"Continent / geographic region",flag:"🌐",keys:"continent region"}));
  const ng=country("NG");
  S.ng.states.forEach(s=>{
    S.index.push({type:"state",id:s.id,name:s.name,sub:s.capital+" · Nigeria",flag:"🇳🇬",country:ng,state:s,keys:s.name+" "+s.capital+" Nigeria state"});
    if(s.capital)S.index.push({type:"city",id:s.id+"-capital",name:s.capital,sub:"State capital · "+s.name+", Nigeria",flag:"📍",country:ng,state:s,keys:s.capital+" city capital "+s.name+" Nigeria"});
    s.lgas.forEach(l=>{
      S.index.push({type:"lga",id:l.id,name:l.name,sub:"Local Government Area · "+s.name+", Nigeria",flag:"⌖",country:ng,state:s,lga:l,keys:l.name+" "+s.name+" Nigeria LGA"});
      (l.wards||[]).forEach(w=>S.index.push({type:"ward",id:w.id,name:w.name,sub:"Ward / community · "+l.name+", "+s.name,flag:"•",country:ng,state:s,lga:l,ward:w,keys:w.name+" "+l.name+" "+s.name+" Nigeria ward"}));
    });
  });
  S.places.forEach(p=>{
    const s=S.ng.states.find(x=>p.state && x.name.toLowerCase().trim()===p.state.toLowerCase().trim());
    const place={...p,admin1Name:p.state||null,admin2Name:p.lga||null,source:"GeoNames",featureClass:"P"};
    S.index.push({type:"world-place",id:String(p.id||p.name),name:p.name,asciiName:p.asciiName||p.name,sub:"Nigeria populated place · "+(p.state||"Nigeria")+(p.lga?", "+p.lga:""),flag:"📍",country:ng,state:s,place,keys:[p.asciiName,p.state,p.lga,p.featureCode].filter(Boolean).join(" ")});
  });
}
function scoreSearchItem(x,rawQuery){
  const q=searchNormalized(rawQuery);
  if(q){
    const name=searchNormalized(x.name),ascii=searchNormalized(x.asciiName||""),keys=searchNormalized(x.keys||""),sub=searchNormalized(x.sub||"");
    if(name===q||ascii===q)return 120;
    if(name.startsWith(q)||ascii.startsWith(q))return 100;
    if(name.includes(q)||ascii.includes(q))return 78;
    if(keys.includes(q))return 52;
    if(sub.includes(q))return 34;
    return 0;
  }
  // Keep native-script names searchable when they have no ASCII transliteration.
  const nativeQuery=folded(rawQuery);
  if(!nativeQuery)return 0;
  const nativeName=folded(x.name),nativeAscii=folded(x.asciiName||""),nativeKeys=folded(x.keys||""),nativeSub=folded(x.sub||"");
  if(nativeName===nativeQuery||nativeAscii===nativeQuery)return 120;
  if(nativeName.startsWith(nativeQuery)||nativeAscii.startsWith(nativeQuery))return 100;
  if(nativeName.includes(nativeQuery)||nativeAscii.includes(nativeQuery))return 78;
  if(nativeKeys.includes(nativeQuery))return 52;
  if(nativeSub.includes(nativeQuery))return 34;
  return 0;
}
function worldRecordCandidate(row){
  const c=country(row.countryCode);
  if(!c)return null;
  if(row.source==="GeoNames alternateNamesV2"){
    const primary=worldRecordCandidate({
      ...row,
      id:row.geonameId,
      name:row.primaryName||row.name,
      asciiName:row.primaryAsciiName||row.primaryName||row.name,
      source:"GeoNames"
    });
    if(!primary)return null;
    const language=String(row.language||"");
    const primaryName=row.primaryName||primary.name;
    const isPrimaryScript=language==="und";
    return {
      ...primary,
      name:row.name,
      asciiName:row.asciiName||row.name,
      sub:(isPrimaryScript?"Primary local-script name":"Alternate name · "+language)+
        " · "+primaryName+" · "+primary.sub,
      keys:[primary.keys,row.language,row.name,row.primaryName].filter(Boolean).join(" "),
      aliasLanguage:language,
      place:primary.place?{...primary.place,aliasName:row.name,aliasLanguage:language}:primary.place
    };
  }
  if(row.source==="Countries States Cities Database"){
    const recordType=String(row.recordType||"").toLowerCase();
    const embeddedAdmin=/^adm([1-5])$/i.exec(String(row.type||""));
    const level=Number(row.level)||Number(embeddedAdmin&&embeddedAdmin[1])||(recordType==="state"?1:2);
    const fallbackState=row.stateName?{
      id:"CSC:"+String(row.stateId||""),
      code:String(row.stateCode||("CSC:"+String(row.stateId||""))),
      name:row.stateName,
      cscId:row.stateId||null,
      cscStateCode:row.stateCode||null,
      externalSource:"Countries States Cities Database"
    }:null;
    const state=fallbackState && c.alpha2==="NG" && S.ng
      ? (S.ng.states.find(item=>folded(item.name).replace(/\s+state$/,"")===folded(row.stateName).replace(/\s+state$/,"")) || fallbackState)
      : fallbackState;
    if(recordType==="state" && level===1){
      const selectedState={
        id:"CSC:"+String(row.id),
        code:"CSC:"+String(row.id),
        name:row.name,
        cscId:row.id,
        cscStateCode:row.stateCode||null,
        iso3166_2:row.iso3166_2||null,
        sourceStateCode:row.stateCode||null,
        externalSource:"Countries States Cities Database"
      };
      return {
        type:"world-state",id:"CSC:S:"+row.id,name:row.name,asciiName:row.asciiName||row.name,
        sub:"CSC · "+(row.type||"first-level division")+" · "+c.name,flag:"⌖",country:c,state:selectedState,
        keys:[row.native,row.iso3166_2,row.type].filter(Boolean).join(" "),population:row.population||0
      };
    }
    if(recordType==="state" || recordType==="county" || embeddedAdmin){
      const kind=recordType==="county"?"county":recordType==="state"?"state":"city-administrative";
      const division={
        level,code:"CSC:"+String(row.id),name:row.name,asciiName:row.asciiName||row.name,
        externalSource:"Countries States Cities Database",recordType:kind,cscId:row.id,
        stateId:row.stateId||null,stateCode:row.stateCode||null,stateName:row.stateName||null,
        parentId:row.parentId||null,sourceVersion:row.sourceVersion||null,
        type:row.type||null,typeLocal:row.typeLocal||null,native:row.native||null,
        countyId:row.countyId||null,countyName:row.countyName||null
      };
      return {
        type:"world-admin",id:"CSC:"+recordType+":"+row.id,name:row.name,asciiName:row.asciiName||row.name,
        sub:"CSC · ADM"+level+" · "+(row.typeLocal||row.type||"administrative area")+" · "+c.name,
        flag:"⌖",country:c,state,division,
        keys:[row.native,row.type,row.typeLocal,row.stateName,row.countyName,row.keys].filter(Boolean).join(" "),population:row.population||0
      };
    }
    const place={
      id:"CSC:"+String(row.id),sourceId:row.id,name:row.name,asciiName:row.asciiName||row.name,
      featureClass:"P",featureCode:row.type||"settlement",
      admin1Name:row.stateName||null,admin2Name:row.countyName||null,
      population:row.population||0,lat:row.latitude,lon:row.longitude,
      historical:false,native:row.native||null,timezone:row.timezone||null,
      source:"Countries States Cities Database",sourceVersion:row.sourceVersion||null,
      wikiDataId:row.wikiDataId||null
    };
    return {
      type:"world-csc-place",id:"CSC:C:"+row.id,name:row.name,asciiName:row.asciiName||row.name,
      sub:"CSC · "+(row.typeLocal||row.type||"populated place")+(row.stateName?" · "+row.stateName:"")+" · "+c.name,
      flag:"📍",country:c,state,place,
      keys:[row.native,row.type,row.typeLocal,row.stateName,row.countyName,row.keys].filter(Boolean).join(" "),
      population:row.population||0
    };
  }
  const match=/^ADM([1-5])$/.exec(row.featureCode||"");
  if(row.source==="geoBoundaries gbOpen" && match && Number(match[1])>1){
    const level=Number(match[1]);
    return {
      type:"world-admin",
      id:String(row.id),
      name:row.name,
      asciiName:row.asciiName||row.name,
      sub:"geoBoundaries · ADM"+level+" · "+c.name,
      flag:"⌖",
      country:c,
      state:null,
      division:{
        level,
        code:"GB:"+String(row.id),
        name:row.name,
        asciiName:row.asciiName||row.name,
        geonameId:null,
        externalSource:"geoBoundaries gbOpen",
        boundaryID:row.boundaryID,
        boundaryCanonical:row.boundaryCanonical,
        boundaryType:row.boundaryType,
        boundarySource:row.boundarySource,
        boundarySourceURL:row.boundarySourceURL,
        boundaryLicense:row.boundaryLicense,
        boundaryYearRepresented:row.boundaryYearRepresented
      },
      keys:[row.asciiName,row.boundaryCanonical,row.boundaryType].filter(Boolean).join(" "),
      population:0
    };
  }
  const adminLevel=row.featureClass==="A"&&match?Number(match[1]):0;
  const isAdmin1=adminLevel===1;
  const codes=[row.admin1Code||"",row.admin2Code||"",row.admin3Code||"",row.admin4Code||"",row.admin5Code||""];
  const divisionCode=codes.slice(0,adminLevel).filter(Boolean).join(".");
  const parentCode=codes.slice(0,Math.max(0,adminLevel-1)).filter(Boolean).join(".");
  let state=null;
  if(row.admin1Name){
    if(c.alpha2==="NG" && S.ng){
      const key=folded(row.admin1Name).replace(/\s+state$/,"");
      state=S.ng.states.find(x=>folded(x.name)===key)||{id:row.admin1Code||row.id,name:row.admin1Name,code:row.admin1Code||"",countryCode:row.countryCode};
    }else{
      state={id:row.admin1Code||row.id,name:row.admin1Name,code:row.admin1Code||"",countryCode:row.countryCode};
    }
  }
  const division=adminLevel>1?{level:adminLevel,code:divisionCode,shortCode:codes[adminLevel-1]||"",parentCode,name:row.name,asciiName:row.asciiName,geonameId:row.id}:null;
  const type=isAdmin1?"world-state":adminLevel>1?"world-admin":"world-place";
  const sub=[row.featureCode||"Geographic record",row.admin1Name,row.admin2Name,c.name].filter(Boolean).join(" · ");
  return {
    type,id:String(row.id),name:row.name,asciiName:row.asciiName,sub,
    flag:adminLevel?"⌖":"📍",country:c,state,division,place:row,
    keys:[row.asciiName,row.admin1Name,row.admin2Name,row.featureCode].filter(Boolean).join(" "),
    population:row.population||0
  };
}
function searchResults(query){
  const q=folded(query);if(!q)return [];
  const bucket=searchBucket(query);
  const global=(S.searchShards[bucket]||[]).map(worldRecordCandidate).filter(Boolean);
  const boundary=(S.boundarySearchShards[bucket]||[]).map(worldRecordCandidate).filter(Boolean);
  const csc=(S.cscSearchShards[bucket]||[]).map(worldRecordCandidate).filter(Boolean);
  const aliases=(S.aliasSearchShards[bucket]||[]).map(worldRecordCandidate).filter(Boolean);
  const candidates=S.index.concat(global,boundary,csc,aliases);
  const seen=new Set();
  return candidates.map(x=>({...x,score:scoreSearchItem(x,query)}))
    .filter(x=>x.score>0)
    .sort((a,b)=>b.score-a.score || (b.population||0)-(a.population||0) || a.name.localeCompare(b.name))
    .filter(x=>{const key=x.type+":"+x.id+":"+((x.country&&x.country.alpha2)||"");if(seen.has(key))return false;seen.add(key);return true;})
    .slice(0,14);
}
function chooseResult(x){
  $("searchResults").classList.remove("open");$("globalSearch").value="";
  if(x.type==="country")openCountry(x.country);
  else if(x.type==="continent")openRegion(x.name);
  else if(x.type==="state")openState(x.country,x.state);
  else if(x.type==="city")openCapital(x.country,x.state);
  else if(x.type==="lga")openLga(x.country,x.state,x.lga);
  else if(x.type==="ward")openWard(x.country,x.state,x.lga,x.ward);
  else if(x.type==="place")openPlace(x.country,x.state,x.place);
  else if(x.type==="world-state"){
    if(x.country.alpha2==="NG"){
      const matched=S.ng?.states.find(s=>folded(s.name)===folded(x.name).replace(/\s+state$/,"") || folded(s.name)===folded(x.state?.name||"").replace(/\s+state$/,""));
      if(matched)openState(x.country,matched);else openState(x.country,x.state);
    }else{
      if(x.state)openState(x.country,x.state);
      else openCountry(x.country);
    }
  }
  else if(x.type==="world-place")openPlace(x.country,x.state,x.place);
  else if(x.type==="world-csc-place")openPlace(x.country,x.state,x.place);
  else if(x.type==="world-admin")openAdminDivision(x.country,x.state,x.division);
}
function resultLabel(type){
  return ({country:"Country / area",continent:"Region",state:"State",city:"City",lga:"LGA",ward:"Ward",place:"Populated place","world-state":"State / province","world-place":"Location","world-admin":"Administrative area","world-csc-place":"City / town / locality"})[type]||"Location";
}
function renderSearchBox(query,isLoading=false){
  const box=$("searchResults"),q=folded(query),arr=searchResults(query);
  S.searchCandidates=arr;
  if(!shouldSearchIndexes(query) && !arr.length){
    box.innerHTML='<div class="search-result"><span class="result-title">Search the whole world</span><span class="result-sub">Type at least 3 letters or 2 native-script characters to search the location indexes.</span></div>';
  }else if(arr.length){
    box.innerHTML=arr.map((x,i)=>'<button class="search-result" data-result-index="'+i+'"><span><span class="result-title">'+esc(x.flag||"")+' '+esc(x.name)+'</span><span class="result-sub">'+esc(x.sub)+'</span></span><span class="result-tag">'+(x.aliasLanguage?(x.aliasLanguage==="und"?"Primary name":"Alternate name"):resultLabel(x.type))+'</span></button>').join("");
  }else if(isLoading){
    box.innerHTML='<div class="search-result"><span class="result-title">Searching worldwide locations…</span><span class="result-sub">Matches will appear as each place index loads.</span></div>';
  }else{
    box.innerHTML='<div class="search-result">No matching location in the available gazetteer. Try another spelling or search a country first.</div>';
  }
  box.classList.add("open");
}
function setupSearch(){
  const input=$("globalSearch"),box=$("searchResults");
  let sequence=0;
  const isCurrent=(ticket,q)=>ticket===sequence&&input.value.trim()===q;
  function loadIndexes(q,ticket){
    const showMatches=()=>{if(isCurrent(ticket,q)&&searchResults(q).length)renderSearchBox(q,true);};
    return Promise.allSettled([
      loadSearchShard(q).then(showMatches).catch(error=>console.info("Global place index unavailable for this prefix",error)),
      loadBoundarySearchShard(q).then(showMatches).catch(error=>console.info("Administrative index unavailable for this prefix",error)),
      loadCSCSearchShard(q).then(showMatches).catch(error=>console.info("Supplementary city index unavailable for this prefix",error)),
      loadAliasSearchShard(q).then(showMatches).catch(error=>console.info("Multilingual name index unavailable for this prefix",error))
    ]);
  }
  async function updateResults(){
    const q=input.value.trim(),ticket=++sequence;
    if(!q){box.classList.remove("open");return;}
    const needsIndexes=shouldSearchIndexes(q);
    renderSearchBox(q,needsIndexes&&searchResults(q).length===0);
    if(needsIndexes){await loadIndexes(q,ticket);if(isCurrent(ticket,q))renderSearchBox(q,false);}
  }
  input.addEventListener("input",updateResults);
  const runFirstResult=async()=>{
    const q=input.value.trim();if(!q){input.focus();return;}
    let results=searchResults(q);
    if(results.length&&results[0].score>=120){chooseResult(results[0]);return;}
    if(shouldSearchIndexes(q)){
      const ticket=sequence;
      box.innerHTML='<div class="search-result"><span class="result-title">Finding the best match…</span><span class="result-sub">Checking place and administrative indexes.</span></div>';
      box.classList.add("open");
      await loadIndexes(q,ticket);
      if(input.value.trim()!==q)return;
      results=searchResults(q);
    }
    if(results.length)chooseResult(results[0]);else toast("No matching location found in the available gazetteer.");
  };
  input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();runFirstResult();}if(e.key==="Escape")box.classList.remove("open");});
  $("globalSearchButton")?.addEventListener("click",runFirstResult);
  box.addEventListener("click",e=>{
    const button=e.target.closest("[data-result-index]");
    if(button){const item=S.searchCandidates[Number(button.dataset.resultIndex)];if(item)chooseResult(item);}
  });
  document.addEventListener("click",e=>{if(!e.target.closest(".global-finder-inner"))box.classList.remove("open");});
}
function renderHistory(){
  const n=$("historyList");if(!S.chats.length){n.innerHTML='<div class="history-empty">Your conversations will appear here once you start researching.</div>';return;}
  n.innerHTML=[...S.chats].sort((a,b)=>b.updated-a.updated).map(c=>'<div class="history-row"><button class="history-item '+(c.id===S.activeChat?"active":"")+'" data-open-chat="'+esc(c.id)+'"><span>◷</span><span class="history-title">'+esc(c.title)+'</span></button><button class="history-delete" data-delete-chat="'+esc(c.id)+'" aria-label="Delete conversation">×</button></div>').join("");
}
function persistChats(){save("atlas-conversations",S.chats);save("atlas-active-chat",S.activeChat);}
function activeChat(){return S.chats.find(c=>c.id===S.activeChat);}
function appendMessage(role,text,scroll=true){
  const row=document.createElement("div");row.className="chat-message "+role;
  if(role!=="user"){const av=document.createElement("div");av.className="message-avatar";av.textContent="✳";row.append(av);}
  const body=document.createElement("div");body.className="message-body";
  const label=document.createElement("div");label.className="message-label";label.textContent=role==="user"?"YOU":"ATLAS AI · PREVIEW";
  const bubble=document.createElement("div");bubble.className="message-text";bubble.textContent=text;
  body.append(label,bubble);row.append(body);$("conversation").append(row);if(scroll)row.scrollIntoView({behavior:"smooth",block:"nearest"});
}
function clearChatView(){$("conversation").innerHTML="";$("chatWelcome").classList.remove("hidden");}
function closeSidebar(){$("chatSidebar").closest(".chat-app").classList.remove("sidebar-open");}
function newChat(){S.activeChat=null;persistChats();clearChatView();renderHistory();if(matchMedia("(max-width:780px)").matches)closeSidebar();$("chatInput").focus();}
function openChat(id){
  const c=S.chats.find(x=>x.id===id);if(!c)return;S.activeChat=id;persistChats();$("chatWelcome").classList.add("hidden");$("conversation").innerHTML="";
  c.messages.forEach(m=>appendMessage(m.role,m.text,false));renderHistory();if(matchMedia("(max-width:780px)").matches)closeSidebar();
}
function sendChat(question,place){
  const q=question.trim();if(!q)return;let c=activeChat();
  if(!c){c={id:"chat-"+Date.now(),title:q.slice(0,48)+(q.length>48?"…":""),updated:Date.now(),messages:[]};S.chats.push(c);S.activeChat=c.id;}
  const text=place.trim()?q+"\n\nResearch location: "+place.trim():q;c.messages.push({role:"user",text});
  $("chatWelcome").classList.add("hidden");appendMessage("user",text);
  const answer="Your question has been added to this research conversation. The live legal research service and verified legal-document index are not connected yet, so I will not guess whether a law exists or invent constitutional wording. Once connected, Atlas AI will identify the jurisdiction, retrieve official legal sources, check effective dates and amendments, and answer with links to the relevant provisions.";
  c.messages.push({role:"assistant",text:answer});appendMessage("assistant",answer);c.updated=Date.now();persistChats();renderHistory();
  $("chatInput").value="";$("chatLocation").value="";$("chatInput").style.height="auto";
}
function setupAI(){
  S.chats=load("atlas-conversations",[]);S.activeChat=load("atlas-active-chat",null);renderHistory();
  $("sidebarOpen").onclick=()=>$("chatSidebar").closest(".chat-app").classList.add("sidebar-open");
  $("sidebarClose").onclick=closeSidebar;$("sidebarScrim").onclick=closeSidebar;
  $("newChatButton").onclick=newChat;$("newChatTop").onclick=newChat;
  $("historyList").onclick=e=>{
    const open=e.target.closest("[data-open-chat]"),del=e.target.closest("[data-delete-chat]");
    if(open)openChat(open.dataset.openChat);
    if(del){S.chats=S.chats.filter(c=>c.id!==del.dataset.deleteChat);if(S.activeChat===del.dataset.deleteChat)S.activeChat=null;persistChats();renderHistory();if(!S.activeChat)clearChatView();}
  };
  $("chatForm").onsubmit=e=>{e.preventDefault();sendChat($("chatInput").value,$("chatLocation").value);};
  $("chatInput").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();$("chatForm").requestSubmit();}};
  $("chatInput").oninput=e=>{e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,145)+"px";};
  document.querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>{$("chatInput").value=b.dataset.prompt;$("chatInput").focus();});
}
function setTheme(t){
  S.theme=t;const actual=t==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):t;
  document.documentElement.dataset.theme=actual;$("themeButton").textContent=t==="dark"?"☾":t==="light"?"☀":"◐";$("themeButton").title="Appearance: "+t+" · Click to change";
}
function setupTheme(){
  S.theme=load("atlas-theme","system");setTheme(S.theme);
  $("themeButton").onclick=()=>{S.theme=S.theme==="system"?"dark":S.theme==="dark"?"light":"system";save("atlas-theme",S.theme);setTheme(S.theme);toast("Appearance set to "+S.theme);};
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change",()=>{if(S.theme==="system")setTheme("system");});
}
function setupTabs(){
  document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>b.dataset.tab==="home"?home():ai());
  $("brandHome").onclick=e=>{e.preventDefault();home();};
  window.addEventListener("popstate",()=>location.hash==="#ai"?ai():home());
}
async function init(){
  setupTabs();setupTheme();setupAI();
  try{
    const loaded=await Promise.all([
      fetch("./data/world-jurisdictions.json").then(r=>{if(!r.ok)throw Error("World data unavailable");return r.json();}),
      fetch("./data/nigeria-administrative-divisions.json").then(r=>{if(!r.ok)throw Error("Nigeria data unavailable");return r.json();}),
      fetch("./data/legal/registry.json").then(r=>r.ok?r.json():{schemaVersion:1,jurisdictions:[]}).catch(()=>({schemaVersion:1,jurisdictions:[]})),
      fetch("./data/nigeria-populated-places.json").then(r=>r.ok?r.json():null).catch(()=>null),
      fetch("./data/legal/constitution-catalog.json").then(r=>r.ok?r.json():{schemaVersion:1,entries:[],discoverySources:[]}).catch(()=>({schemaVersion:1,entries:[],discoverySources:[]}))
    ]);
    S.countries=loaded[0];S.ng=loaded[1];S.legalRegistry=loaded[2]||{schemaVersion:1,jurisdictions:[]};
    S.places=Array.isArray(loaded[3]?.records)?loaded[3].records:[];
    S.constitutionCatalog=loaded[4]||{schemaVersion:1,entries:[],discoverySources:[]};
    try{
      const manifestResponse=await fetch("./data/place-search/manifest.json");
      if(manifestResponse.ok)S.worldManifest=await manifestResponse.json();
    }catch(manifestError){console.info("Worldwide gazetteer manifest is not published yet.",manifestError);}
    buildIndex();setupPicker();setupSearch();
    const globalCount=S.worldManifest?.populatedPlaces;
    $("coverageCount").textContent=S.countries.length+" country / area entries"+(globalCount?" · "+Number(globalCount).toLocaleString()+" worldwide populated places":" · worldwide place index loading");
    $("pickerHint").textContent=globalCount
      ?"Choose a country, then a state or local area. Global search can also find places anywhere."
      :"Country directory is ready. The full worldwide place index will appear after its first data refresh.";
  }catch(e){console.error(e);$("coverageCount").textContent="Location directory unavailable";$("pickerHint").textContent="Refresh the app or check your connection to load location data.";toast("Could not load the location directory.");}
}
init();
if("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" })
      .then(registration => registration.update())
      .catch(error => console.warn("App cache update unavailable", error));
  });
}
