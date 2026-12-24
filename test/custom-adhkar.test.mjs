import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
import {ADHKAR_BACKGROUNDS,createGroup,upsertItem,updateGroup,deleteGroup,deleteItem,mergeCategories,reorderInCategory,normalizeCustomAdhkar} from '../renderer/src/lib/custom-adhkar.js';
import {backgroundUrl,cachedBackgroundUrl} from '../renderer/src/lib/adhkar-backgrounds.js';
const azkar=[{key:'morning',category:'الصباح',array:[{adhkar:'أ',repetition:1},{adhkar:'ب',repetition:3},{adhkar:'ج',repetition:1}]},{key:'evening',category:'المساء',array:[{adhkar:'د',repetition:1}]}];
test('custom dhikr inserted at exact position in any category',()=>{
 let c=upsertItem(null,{adhkar:'ذكري',repetition:7,source:'مصدر',category:'morning',position:1,background:'dawn-gold'});
 let cats=mergeCategories(azkar,c);assert.deepEqual(cats[0].array.map(z=>z.adhkar),['أ','ذكري','ب','ج']);
 assert.equal(cats[0].array[1].repetition,7);assert.equal(cats[0].array[1].background,'dawn-gold');
 c=upsertItem(c,{id:c.items[0].id,adhkar:'ذكري المعدل',category:'evening',position:0});
 cats=mergeCategories(azkar,c);assert.equal(cats[0].array.length,3);assert.equal(cats[1].array[0].adhkar,'ذكري المعدل');
});
test('custom groups same merged card model + background + delete cleans placements',()=>{
 let c=createGroup(null,{name:'مجموعتي',background:'night-crescent'});const gid=c.groups[0].id;
 c=upsertItem(c,{adhkar:'دعاء',category:`custom:${gid}`,position:0});
 let cats=mergeCategories(azkar,c);const g=cats.find(x=>x.custom);
 assert.equal(g.category,'مجموعتي');assert.equal(g.background,'night-crescent');assert.equal(g.array[0].adhkar,'دعاء');
 c=updateGroup(c,gid,{name:'جديدة',background:'oasis'});assert.equal(c.groups[0].name,'جديدة');
 c=deleteGroup(c,gid);assert.equal(c.groups.length,0);assert.equal(c.items.length,0);
});
test('drag reorder renumbers custom placements in merged order',()=>{
 let c=upsertItem(null,{adhkar:'أول',category:'morning',position:0});
 c=upsertItem(c,{adhkar:'ثاني',category:'morning',position:3});
 let cats=mergeCategories(azkar,c);const id=c.items[1].id;
 c=reorderInCategory(c,'morning',cats[0].array,id,1);
 cats=mergeCategories(azkar,c);assert.deepEqual(cats[0].array.map(z=>z.adhkar),['أول','ثاني','أ','ب','ج']);
 c=deleteItem(c,id);assert.equal(c.items.length,1);
});
test('normalize rejects junk and clamps',()=>{
 const c=normalizeCustomAdhkar({groups:[{id:'g',name:'x',background:'nope'}],items:[{id:'i',adhkar:'ذ',repetition:999999,placements:[{category:'morning',position:-5}]}]});
 assert.equal(c.items[0].repetition,100000);assert.equal(c.items[0].placements[0].position,0);assert.ok(c.groups[0].background);
});
test('background library large, remote full art outside app, previews light',()=>{
 assert.ok(ADHKAR_BACKGROUNDS.length>=24);
 assert.equal(backgroundUrl('dawn-gold'),'https://bn-nasser.github.io/Rukn/assets/adhkar-bg/dawn-gold.webp');
 const root=path.join(import.meta.dirname,'..');
 /* Full WebP art lives on GitHub Pages (website/assets/adhkar-bg), uploaded as binary assets; app bundle must not contain it. */
 const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
 assert.ok(!JSON.stringify(pkg.build.files).includes('website'),'website assets must not ship in app');
});
test('remote background downloads once then cache',async()=>{
 let fetches=0;const store=new Map();
 const cachesImpl={open:async()=>({match:async u=>store.get(u)?.clone(),put:async(u,r)=>store.set(u,r)})};
 const fetchImpl=async()=>{fetches++;return new Response(new Blob(['webp'],{type:'image/webp'}),{status:200});};
 const a=await cachedBackgroundUrl('oasis',{fetchImpl,cachesImpl});assert.ok(a.startsWith('blob:'));
 const b=await cachedBackgroundUrl('oasis',{fetchImpl,cachesImpl});assert.ok(b.startsWith('blob:'));assert.equal(fetches,1);
});
