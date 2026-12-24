/* Custom adhkar: user groups + dhikr placed in any category at any
 * position. Pure logic, persisted as ONE light settings value
 * (`custom_adhkar`) so it is backup- and sync-light-ready. */
export const CUSTOM_ADHKAR_KEY = 'custom_adhkar';
export const CUSTOM_SCENES = ['morning','evening','sleeping','food','prayer','tasbih'];
/* Large premium background library: every entry is a layered SVG scene
 * variant (sky/dunes/mosque/palms/arches) rendered by AdhkarScenes —
 * no heavyweight assets, crisp at any size, works offline. */
export const ADHKAR_BACKGROUNDS = [
  ['dawn-gold','فجر ذهبي','morning'],['dawn-rose','فجر وردي','morning'],['sunrise-dunes','شروق الكثبان','morning'],['morning-mist','ضباب الصباح','morning'],
  ['dusk-violet','غسق بنفسجي','evening'],['maghrib-fire','مغرب ناري','evening'],['twilight-sea','شفق البحر','evening'],['evening-palms','نخيل المساء','evening'],
  ['night-deep','ليل عميق','sleeping'],['night-crescent','هلال الليل','sleeping'],['night-rooftops','أسطح الليل','sleeping'],['starfield','سماء النجوم','sleeping'],
  ['emerald-mihrab','محراب زمردي','prayer'],['golden-arch','قوس ذهبي','prayer'],['mosque-lanterns','فوانيس المسجد','food'],['ivory-manuscript','مخطوط عاجي','food'],
  ['desert-dawn','فجر الصحراء','tasbih'],['oasis','واحة','tasbih'],['royal-indigo','نيلي ملكي','evening'],['rose-sand','رمل وردي','morning'],
  ['teal-night','ليل فيروزي','sleeping'],['olive-grove','بستان الزيتون','food'],['midnight-geometric','هندسي منتصف الليل','prayer'],['champagne','شمبينيا','tasbih'],
].map(([id,label,scene])=>({id,label,scene}));
export const backgroundById=(id)=>ADHKAR_BACKGROUNDS.find(b=>b.id===id)||ADHKAR_BACKGROUNDS[0];
const uid=(p)=>`${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,8)}`;
const str=(v,max=4000)=>typeof v==='string'?v.slice(0,max):'';
const pos=(v)=>{const n=Math.floor(Number(v));return Number.isFinite(n)?Math.max(0,Math.min(10000,n)):10000;};
export function emptyCustomAdhkar(){return{version:1,groups:[],items:[]};}
export function normalizeCustomAdhkar(raw){
  const out=emptyCustomAdhkar(); if(!raw||typeof raw!=='object')return out;
  const gids=new Set();
  for(const g of Array.isArray(raw.groups)?raw.groups:[]){
    const id=str(g?.id,80),name=str(g?.name,80).trim(); if(!id||!name||gids.has(id))continue; gids.add(id);
    out.groups.push({id,name,scene:CUSTOM_SCENES.includes(g.scene)?g.scene:'tasbih',background:backgroundById(g.background).id,createdAt:Number(g.createdAt)||0,updatedAt:Number(g.updatedAt)||0});
  }
  const iids=new Set();
  for(const it of Array.isArray(raw.items)?raw.items:[]){
    const id=str(it?.id,80),text=str(it?.adhkar??it?.text).trim(); if(!id||!text||iids.has(id))continue; iids.add(id);
    const seen=new Set(),placements=[];
    for(const p of Array.isArray(it.placements)?it.placements:[]){
      const category=str(p?.category,100); if(!category||seen.has(category))continue; seen.add(category);
      placements.push({category,position:pos(p.position)});
    }
    if(!placements.length)continue;
    const rep=Math.floor(Number(it.repetition??it.count));
    out.items.push({id,adhkar:text,repetition:Number.isFinite(rep)?Math.max(1,Math.min(100000,rep)):1,source:str(it.source,500),description:str(it.description,1000),background:it.background?backgroundById(it.background).id:'',placements,createdAt:Number(it.createdAt)||0,updatedAt:Number(it.updatedAt)||0});
  }
  return out;
}
export function createGroup(custom,{name,scene='tasbih',background=''}={}){
  const c=normalizeCustomAdhkar(custom),n=str(name,80).trim(); if(!n)return c;
  const now=Date.now(); c.groups.push({id:uid('group'),name:n,scene:CUSTOM_SCENES.includes(scene)?scene:backgroundById(background).scene,background:backgroundById(background||undefined).id,createdAt:now,updatedAt:now}); return c;
}
export function updateGroup(custom,id,patch={}){
  const c=normalizeCustomAdhkar(custom),g=c.groups.find(x=>x.id===id); if(!g)return c;
  if(str(patch.name,80).trim())g.name=str(patch.name,80).trim();
  if(patch.background){g.background=backgroundById(patch.background).id;g.scene=backgroundById(patch.background).scene;}
  else if(CUSTOM_SCENES.includes(patch.scene))g.scene=patch.scene;
  g.updatedAt=Date.now(); return c;
}
export function deleteGroup(custom,id){
  const c=normalizeCustomAdhkar(custom),key=`custom:${id}`;
  c.groups=c.groups.filter(g=>g.id!==id);
  c.items=c.items.map(it=>({...it,placements:it.placements.filter(p=>p.category!==key)})).filter(it=>it.placements.length);
  return c;
}
/* position is 0-based merged index the user wants (UI shows 1-based). */
export function upsertItem(custom,{id='',adhkar='',repetition=1,source='',description='',background='',category='',position=10000}={}){
  const c=normalizeCustomAdhkar(custom),text=str(adhkar).trim(); if(!text||!category)return c;
  const now=Date.now(),rep=Math.max(1,Math.min(100000,Math.floor(Number(repetition))||1));
  let it=c.items.find(x=>x.id===id);
  if(!it){it={id:uid('dhikr'),adhkar:text,repetition:rep,source:'',description:'',background:'',placements:[],createdAt:now,updatedAt:now};c.items.push(it);}
  Object.assign(it,{adhkar:text,repetition:rep,source:str(source,500),description:str(description,1000),background:background?backgroundById(background).id:'',updatedAt:now});
  const p=it.placements.find(x=>x.category===category);
  if(p)p.position=pos(position); else it.placements=[{category,position:pos(position)}];
  return c;
}
export function deleteItem(custom,id){const c=normalizeCustomAdhkar(custom);c.items=c.items.filter(i=>i.id!==id);return c;}
export function removePlacement(custom,id,category){
  const c=normalizeCustomAdhkar(custom);
  c.items=c.items.map(it=>it.id===id?{...it,placements:it.placements.filter(p=>p.category!==category)}:it).filter(it=>it.placements.length);
  return c;
}
/* Merge built-in categories + custom groups, inserting custom dhikr at
 * the exact requested merged position (clamped), stable for ties. */
export function mergeCategories(azkar,customRaw){
  const custom=normalizeCustomAdhkar(customRaw);
  const cats=(azkar||[]).map(cat=>({...cat,array:(cat.array||[]).map((z,i)=>({...z,_builtinIndex:i})),custom:false}));
  for(const g of custom.groups)cats.push({key:`custom:${g.id}`,category:g.name,scene:g.scene,background:g.background,array:[],custom:true,groupId:g.id});
  for(const cat of cats){
    const mine=custom.items.flatMap(it=>it.placements.filter(p=>p.category===cat.key).map(p=>({it,p})))
      .sort((a,b)=>a.p.position-b.p.position||a.it.createdAt-b.it.createdAt);
    for(const {it,p} of mine){
      const at=Math.max(0,Math.min(cat.array.length,p.position));
      cat.array.splice(at,0,{id:it.id,adhkar:it.adhkar,repetition:it.repetition,source:it.source,description:it.description,background:it.background,_custom:true,_customId:it.id});
    }
  }
  return cats;
}
/* Drag reorder inside one category: mergedItems is the pre-move merged
 * list; after moving, every custom placement gets its merged index. */
export function reorderInCategory(customRaw,category,mergedItems,itemId,targetIndex){
  const c=normalizeCustomAdhkar(customRaw),list=[...(mergedItems||[])];
  const from=list.findIndex(z=>z._customId===itemId); if(from<0)return c;
  const [moved]=list.splice(from,1);
  list.splice(Math.max(0,Math.min(list.length,Math.floor(Number(targetIndex))||0)),0,moved);
  list.forEach((z,i)=>{if(!z._customId)return;const it=c.items.find(x=>x.id===z._customId);const p=it?.placements.find(x=>x.category===category);if(p)p.position=i;});
  return c;
}
export const customStats=(customRaw)=>{const c=normalizeCustomAdhkar(customRaw);return{groups:c.groups.length,items:c.items.length,placements:c.items.reduce((n,i)=>n+i.placements.length,0)};};
