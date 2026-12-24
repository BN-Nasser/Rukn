import React, { useEffect, useMemo, useState } from 'react';
import { Plus, FolderPlus, Pencil, Trash2, GripVertical, X, Check, Image as ImageIcon } from 'lucide-react';
import { AdhkarScene } from './AdhkarScenes';
import {
  ADHKAR_BACKGROUNDS, backgroundById, createGroup, updateGroup, deleteGroup,
  upsertItem, deleteItem, reorderInCategory, normalizeCustomAdhkar,
} from '../lib/custom-adhkar';
import { cachedBackgroundUrl, prefetchBackground } from '../lib/adhkar-backgrounds';

const num=(n)=>String(n).replace(/\d/g,d=>'٠١٢٣٤٥٦٧٨٩'[d]);

export function BackgroundArt({background,kind}){
  const bg=background?backgroundById(background):null;
  const [full,setFull]=useState('');
  useEffect(()=>{let live=true,url=''; if(bg)cachedBackgroundUrl(bg.id).then(u=>{url=u;if(live)setFull(u);});
    return ()=>{live=false;if(url)URL.revokeObjectURL(url);};},[bg?.id]);
  return <><AdhkarScene kind={bg?.scene||kind}/>{bg?<span className={`adhkar-bg-tint bg-${bg.id}`} aria-hidden/>:null}
    {full?<img className="adhkar-bg-full" src={full} alt="" aria-hidden/>:null}</>;
}
export function BackgroundPicker({value,onChange,allowNone=false}){
  return <div className="bg-picker" role="radiogroup" aria-label="خلفية premium">
    {allowNone?<button type="button" className={`bg-pick bg-pick-none${!value?' is-selected':''}`} onClick={()=>onChange('')}><span>بدون خلفية خاصة</span>{!value?<Check size={16}/>:null}</button>:null}
    {ADHKAR_BACKGROUNDS.map(bg=><button type="button" key={bg.id} role="radio" aria-checked={value===bg.id}
      className={`bg-pick${value===bg.id?' is-selected':''}`} onClick={()=>{prefetchBackground(bg.id);onChange(bg.id);}}>
      <BackgroundArt background={bg.id}/><span className="bg-pick-label">{bg.label}</span>{value===bg.id?<Check className="bg-pick-check" size={16}/>:null}
    </button>)}
  </div>;
}

export default function CustomAdhkarManager({categories,customRaw,onChange,toast}){
  const custom=useMemo(()=>normalizeCustomAdhkar(customRaw),[customRaw]);
  const [catKey,setCatKey]=useState('morning');
  const [form,setForm]=useState(null); // item form
  const [groupForm,setGroupForm]=useState(null);
  const [dragId,setDragId]=useState('');
  const cat=categories.find(c=>c.key===catKey)||categories[0];
  const save=(next,msg)=>{onChange(next); if(msg)toast?.(msg);};
  const openAdd=(category=cat?.key||'morning')=>{
    const target=categories.find(c=>c.key===category);
    setForm({id:'',adhkar:'',repetition:1,source:'',description:'',background:'',category,position:(target?.array.length||0)+1});
  };
  const openEdit=(z)=>{
    const it=custom.items.find(i=>i.id===z._customId); if(!it)return;
    const p=it.placements.find(x=>x.category===cat.key)||it.placements[0];
    const idx=cat.array.findIndex(x=>x._customId===it.id);
    setForm({id:it.id,adhkar:it.adhkar,repetition:it.repetition,source:it.source,description:it.description,background:it.background,category:p.category,position:idx+1});
  };
  const submitItem=(e)=>{e.preventDefault(); if(!form.adhkar.trim())return;
    save(upsertItem(custom,{...form,position:Math.max(0,Number(form.position||1)-1)}),form.id?'اتعدل الذكر':'اتضاف الذكر');
    setCatKey(form.category); setForm(null);};
  const submitGroup=(e)=>{e.preventDefault(); if(!groupForm.name.trim())return;
    if(groupForm.id)save(updateGroup(custom,groupForm.id,groupForm),'اتعدلت المجموعة');
    else {const next=createGroup(custom,groupForm); save(next,'اتعملت المجموعة'); setCatKey(`custom:${next.groups[next.groups.length-1].id}`);}
    setGroupForm(null);};
  const targetCat=form?categories.find(c=>c.key===form.category):null;
  return <section className="custom-adhkar" aria-label="أذكاري المخصصة">
    <div className="custom-adhkar-head">
      <div><h2>أذكاري المخصصة</h2><p>ضيف ذكر في أي فئة وبأي ترتيب، أو اعمل مجموعتك الخاصة بخلفيتها.</p></div>
      <div className="custom-adhkar-actions">
        <button className="btn btn-primary" onClick={()=>openAdd()}><Plus size={17}/> إضافة ذكر</button>
        <button className="btn btn-ghost" onClick={()=>setGroupForm({id:'',name:'',background:'dawn-gold'})}><FolderPlus size={17}/> مجموعة جديدة</button>
      </div>
    </div>
    <div className="custom-cat-tabs" role="tablist" aria-label="فئات الأذكار">
      {categories.map(c=><button key={c.key} role="tab" aria-selected={cat?.key===c.key} className={cat?.key===c.key?'is-active':''} onClick={()=>setCatKey(c.key)}>{c.category} <span>{num(c.array.length)}</span></button>)}
    </div>
    {cat?.custom?<div className="custom-group-bar">
      <span><ImageIcon size={16}/> خلفية المجموعة: {backgroundById(cat.background).label}</span>
      <button className="btn btn-ghost btn-sm" onClick={()=>setGroupForm({id:cat.groupId,name:cat.category,background:cat.background})}><Pencil size={15}/> تعديل المجموعة والخلفية</button>
      <button className="btn btn-ghost btn-sm danger" onClick={()=>{if(window.confirm(`حذف مجموعة «${cat.category}» وأذكارها الخاصة؟`)){save(deleteGroup(custom,cat.groupId),'اتحذفت المجموعة');setCatKey('morning');}}}><Trash2 size={15}/> حذف</button>
    </div>:null}
    <ol className="custom-list">
      {(cat?.array||[]).map((z,i)=><li key={`${z._customId||'b'}-${i}`} className={z._custom?'is-custom':''}
        onDragOver={e=>{if(dragId)e.preventDefault();}}
        onDrop={e=>{e.preventDefault(); if(dragId)save(reorderInCategory(custom,cat.key,cat.array,dragId,i),'اتغير الترتيب'); setDragId('');}}>
        <span className="custom-pos">{num(i+1)}</span>
        {z._custom?<span className="custom-grip" draggable title="اسحب لتغيير الترتيب" aria-label="اسحب لتغيير الترتيب"
          onDragStart={()=>setDragId(z._customId)} onDragEnd={()=>setDragId('')}><GripVertical size={18}/></span>:<span className="custom-grip is-locked"/>}
        <span className="custom-text ayah-font">{z.adhkar}</span>
        {z.repetition>1?<span className="chip">×{num(z.repetition)}</span>:null}
        {z._custom?<><span className="chip chip-gold">ذكري</span>
          <button className="icon-btn" aria-label="تعديل الذكر" onClick={()=>openEdit(z)}><Pencil size={16}/></button>
          <button className="icon-btn danger" aria-label="حذف الذكر" onClick={()=>{if(window.confirm('حذف هذا الذكر؟'))save(deleteItem(custom,z._customId),'اتحذف الذكر');}}><Trash2 size={16}/></button></>:null}
      </li>)}
      {!cat?.array.length?<li className="custom-empty">المجموعة فاضية لسه — ضيف أول ذكر فيها.</li>:null}
    </ol>
    <button className="btn btn-ghost custom-add-here" onClick={()=>openAdd(cat.key)}><Plus size={16}/> إضافة ذكر في «{cat?.category}»</button>

    {form?<div className="custom-modal-backdrop" role="dialog" aria-modal="true" aria-label={form.id?'تعديل ذكر':'إضافة ذكر'}>
      <form className="custom-modal" onSubmit={submitItem}>
        <div className="custom-modal-head"><h3>{form.id?'تعديل الذكر':'إضافة ذكر'}</h3><button type="button" className="icon-btn" aria-label="إغلاق" onClick={()=>setForm(null)}><X size={18}/></button></div>
        <label>نص الذكر<textarea required rows={4} value={form.adhkar} onChange={e=>setForm({...form,adhkar:e.target.value})} placeholder="اكتب الذكر أو الدعاء…"/></label>
        <div className="custom-form-grid">
          <label>عدد التكرار<input type="number" min="1" max="100000" value={form.repetition} onChange={e=>setForm({...form,repetition:e.target.value})}/></label>
          <label>الفئة أو المجموعة<select value={form.category} onChange={e=>{const c=categories.find(x=>x.key===e.target.value);setForm({...form,category:e.target.value,position:(c?.array.length||0)+1});}}>
            {categories.map(c=><option key={c.key} value={c.key}>{c.category}</option>)}</select></label>
          <label>يظهر في الترتيب رقم<input type="number" min="1" max={(targetCat?.array.length||0)+1} value={form.position} onChange={e=>setForm({...form,position:e.target.value})}/>
            <small>من {num((targetCat?.array.length||0)+1)} — مش لازم في الآخر</small></label>
          <label>المصدر (اختياري)<input value={form.source} onChange={e=>setForm({...form,source:e.target.value})} placeholder="مثال: رواه مسلم"/></label>
        </div>
        <label>فضل أو وصف (اختياري)<input value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
        <div><span className="custom-field-label"><ImageIcon size={16}/> خلفية الذكر</span><BackgroundPicker allowNone value={form.background} onChange={background=>setForm({...form,background})}/></div>
        <div className="custom-modal-actions"><button type="button" className="btn btn-ghost" onClick={()=>setForm(null)}>إلغاء</button><button className="btn btn-primary">{form.id?'حفظ التعديل':'إضافة الذكر'}</button></div>
      </form></div>:null}

    {groupForm?<div className="custom-modal-backdrop" role="dialog" aria-modal="true" aria-label="مجموعة أذكار">
      <form className="custom-modal" onSubmit={submitGroup}>
        <div className="custom-modal-head"><h3>{groupForm.id?'تعديل المجموعة':'مجموعة جديدة'}</h3><button type="button" className="icon-btn" aria-label="إغلاق" onClick={()=>setGroupForm(null)}><X size={18}/></button></div>
        <label>اسم المجموعة<input required value={groupForm.name} onChange={e=>setGroupForm({...groupForm,name:e.target.value})} placeholder="مثال: أذكار قبل الامتحان"/></label>
        <div><span className="custom-field-label"><ImageIcon size={16}/> خلفية المجموعة — مكتبة premium</span>
          <BackgroundPicker value={groupForm.background} onChange={background=>setGroupForm({...groupForm,background})}/></div>
        <div className="custom-modal-actions"><button type="button" className="btn btn-ghost" onClick={()=>setGroupForm(null)}>إلغاء</button><button className="btn btn-primary">{groupForm.id?'حفظ':'إنشاء المجموعة'}</button></div>
      </form></div>:null}
  </section>;
}
