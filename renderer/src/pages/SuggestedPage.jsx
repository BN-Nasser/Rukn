import React,{useMemo,useState} from 'react';
import {Calculator,Check,Heart,MapPin,Mic,Minus,Plane,Plus,RotateCcw,Search,Sparkles,BookOpen,HandHeart} from 'lucide-react';
import {PRAYERS,NAMES,STORIES,HAJJ,zakat,qadaPlan,normalizeQada} from '../lib/suggested';
import {fidyaCalc,zakatFitrCalc} from '../lib/remaining-features';
import {navigate} from '../lib/router';
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const fmt=n=>Math.round(n).toLocaleString('ar-EG');
export default function SuggestedPage(){
 const initial=new URLSearchParams(window.location.hash.split('?')[1]||'').get('tab')||'qada';
 const [tab,setTab]=useState(initial);
 const [qada,setQada]=useState(()=>normalizeQada(load('rukn-qada',{})));
 const [perDay,setPerDay]=useState(5);
 const [z,setZ]=useState({cash:'',goldGrams:'',goldPrice:'',silverGrams:'',silverPrice:'',trade:'',debts:''});
 const [fav,setFav]=useState(()=>load('rukn-names-fav',[]));
 const [nameQ,setNameQ]=useState('');
 const [story,setStory]=useState(0);
 const [hajj,setHajj]=useState(()=>load('rukn-hajj',[]));
 const [travel,setTravel]=useState(()=>load('rukn-travel',false));
 const [voice,setVoice]=useState(''); const [listening,setListening]=useState(false);
 const [fidya,setFidya]=useState({days:'',costPerDay:''});
 const [fitr,setFitr]=useState({persons:1,kgPerPerson:2.5,pricePerKg:''});
 const fidyaR=fidyaCalc(fidya), fitrR=zakatFitrCalc(fitr);
 const plan=qadaPlan(qada,perDay), zr=useMemo(()=>zakat(z),[z]);
 const updateQada=(p,d)=>{const v=normalizeQada({...qada,[p]:(qada[p]||0)+d});setQada(v);save('rukn-qada',v)};
 const toggle=(list,set,key,v)=>{const n=list.includes(v)?list.filter(x=>x!==v):[...list,v];set(n);save(key,n)};
 const listen=()=>{const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){setVoice('البحث الصوتي غير مدعوم في هذا الجهاز — اكتب بحثك هنا');return}
  const r=new SR();r.lang='ar-EG';r.interimResults=true;setListening(true);
  r.onresult=e=>{const t=[...e.results].map(x=>x[0].transcript).join(' ');setVoice(t);if(e.results[e.results.length-1].isFinal)navigate('/search?q='+encodeURIComponent(t))};
  r.onend=()=>setListening(false);r.onerror=()=>{setListening(false);setVoice('تعذر سماع الصوت، جرّب تاني أو اكتب')};r.start()};
 const tabs=[['qada','قضاء الصلوات',RotateCcw],['zakat','الزكاة',Calculator],['names','أسماء الله الحسنى',Sparkles],['stories','قصص الأنبياء',BookOpen],['hajj','الحج والعمرة',Heart],['travel','وضع السفر',Plane],['voice','بحث صوتي',Mic]];
 return <div className="page suggested-page">
  <div className="page-header page-header-premium"><h1 className="page-title">رفيق اليوم</h1><p className="page-sub">أدوات يومية premium: قضاء، زكاة، أسماء حسنى، قصص، حج وسفر وبحث بصوتك — محليًا وبخصوصية</p></div>
  <div className="suggested-tabs">{tabs.map(([id,label,Icon])=><button key={id} className={tab===id?'active':''} onClick={()=>setTab(id)}><Icon size={18}/>{label}</button>)}</div>

  {tab==='qada'&&<section className="suggested-hero"><div><span>المتبقي عليك</span><strong>{fmt(plan.total)}</strong><small>صلاة · تخلص في {fmt(plan.days)} يوم بمعدل {perDay} يوميًا</small>
   <label>هدف يومي <input type="number" min="1" value={perDay} onChange={e=>setPerDay(e.target.value)}/></label>
   <button className="btn" onClick={()=>PRAYERS.forEach(p=>updateQada(p,1))}><Plus size={16}/> أضف يومًا كاملًا</button></div>
   <div className="suggested-grid">{PRAYERS.map(p=><article key={p}><h3>{p}</h3><b>{fmt(qada[p])}</b><div><button aria-label={`إنقاص ${p}`} onClick={()=>updateQada(p,-1)}><Minus/></button><button aria-label={`زيادة ${p}`} onClick={()=>updateQada(p,1)}><Plus/></button><button className="done" onClick={()=>updateQada(p,-1)}><Check/> قضيتها</button></div></article>)}</div></section>}

  {tab==='zakat'&&<section className="suggested-two"><div className="suggested-card"><h2><Calculator/> حاسبة الزكاة</h2>
   {[['cash','النقود والمدخرات'],['goldGrams','الذهب (جرام)'],['goldPrice','سعر جرام الذهب اليوم'],['silverGrams','الفضة (جرام)'],['silverPrice','سعر جرام الفضة'],['trade','عروض التجارة'],['debts','ديون مستحقة عليك']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" value={z[k]} onChange={e=>setZ({...z,[k]:e.target.value})} placeholder="0"/></label>)}
   <p className="suggested-note">النصاب هنا بقيمة 85 جرام ذهب، والزكاة 2.5٪ بعد حولان الحول. للحالات الخاصة اسأل أهل العلم.</p></div>
   <div className="suggested-result"><span>صافي المال</span><strong>{fmt(zr.net)}</strong><span>النصاب</span><b>{zr.nisab?fmt(zr.nisab):'أدخل سعر الذهب'}</b><span>الزكاة المستحقة</span><strong className="gold">{fmt(zr.due)}</strong><small>{zr.eligible?'بلغ المال النصاب':'لم يبلغ النصاب بعد'}</small></div>
   <div className="fidya-fitr-grid" style={{gridColumn:'1 / -1'}}>
    <div className="suggested-card"><h2><HandHeart/> حاسبة الفدية</h2>
     {[['days','عدد أيام الصيام الفائتة'],['costPerDay','تكلفة إطعام مسكين عن اليوم الواحد (بعملتك)']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" value={fidya[k]} onChange={e=>setFidya({...fidya,[k]:e.target.value})} placeholder="0"/></label>)}
     <p className="suggested-note">الفدية إطعام مسكين عن كل يوم. أدخل تكلفة الإطعام عندك وهنحسب المجموع: <b className="gold">{fmt(fidyaR.total)}</b> عن {fmt(fidyaR.days)} يوم. حساب تقريبي لا يغني عن سؤال أهل العلم في حالتك.</p></div>
    <div className="suggested-card"><h2><HandHeart/> حاسبة زكاة الفطر</h2>
     {[['persons','عدد الأشخاص'],['kgPerPerson','كيلوجرام عن الشخص (صاع تقريبًا)'],['pricePerKg','سعر كيلو القوت الأساسي (اختياري)']].map(([k,l])=><label key={k}>{l}<input type="number" min="0" step="0.1" value={fitr[k]} onChange={e=>setFitr({...fitr,[k]:e.target.value})} placeholder="0"/></label>)}
     <p className="suggested-note">زكاة الفطر صاع من قوت البلد عن كل شخص، ويُقدَّر هنا بـ{fitrR.kgPerPerson} كجم قابل للتعديل. المجموع: <b className="gold">{fitrR.totalKg} كجم</b>{fitrR.totalMoney?<> أو ما يعادل <b className="gold">{fmt(fitrR.totalMoney)}</b> نقدًا</>:''}. الأصل إخراجها طعامًا عند جمهور أهل العلم، وبعضهم أجاز القيمة — اسأل أهل العلم في بلدك.</p></div>
   </div></section>}

  {tab==='names'&&<section><div className="search-shell mb-16"><Search className="search-icon"/><input className="input" style={{padding:'13px 48px'}} placeholder="ابحث في أسماء الله الحسنى…" value={nameQ} onChange={e=>setNameQ(e.target.value)}/></div>
   <div className="names-grid">{NAMES.map((n,i)=>({n,i})).filter(x=>x.n.includes(nameQ)).map(({n,i})=><button key={n} className={fav.includes(n)?'fav':''} onClick={()=>toggle(fav,setFav,'rukn-names-fav',n)}><small>{i+1}</small><b>{n}</b><Heart size={15}/></button>)}</div></section>}

  {tab==='stories'&&<section className="suggested-two"><div className="story-list">{STORIES.map((s,i)=><button key={s[0]} className={story===i?'active':''} onClick={()=>setStory(i)}>{s[0]}</button>)}</div>
   <article className="suggested-card story-card"><span>قصة وعبرة</span><h2>{STORIES[story][0]}</h2><p>{STORIES[story][1]}</p><blockquote>{STORIES[story][2]}</blockquote><button className="btn" onClick={()=>navigate('/search?q='+encodeURIComponent(STORIES[story][0]))}>اقرأ أكثر في المكتبة</button></article></section>}

  {tab==='hajj'&&<section className="suggested-two"><div className="suggested-card"><h2>مناسك الحج خطوة بخطوة</h2><div className="progress-line"><i style={{width:(hajj.length/HAJJ.length*100)+'%'}}/></div><p>{hajj.length} من {HAJJ.length} خطوات</p>
   {HAJJ.map((h,i)=><label key={h} className="check-row"><input type="checkbox" checked={hajj.includes(h)} onChange={()=>toggle(hajj,setHajj,'rukn-hajj',h)}/><span>{i+1}. {h}</span></label>)}</div>
   <div className="suggested-card"><h2>العمرة</h2><ol className="premium-list"><li>الإحرام من الميقات</li><li>الطواف حول الكعبة سبعة أشواط</li><li>ركعتا الطواف</li><li>السعي بين الصفا والمروة</li><li>الحلق أو التقصير</li></ol><p className="suggested-note">دليل تنظيمي مختصر، وترجع في الأحكام التفصيلية لأهل العلم.</p></div></section>}

  {tab==='travel'&&<section className="suggested-hero"><div><Plane size={42}/><h2>وضع السفر {travel?'مفعّل':'متوقف'}</h2><p>تذكير بقصر الرباعية وجمع الصلوات عند الحاجة، مع روابط سريعة للقبلة والمساجد الحلال حولك.</p>
   <button className="btn" onClick={()=>{setTravel(!travel);save('rukn-travel',!travel)}}>{travel?'إيقاف وضع السفر':'تفعيل وضع السفر'}</button></div>
   <div className="suggested-grid"><button onClick={()=>navigate('/qibla')}><MapPin/> اتجاه القبلة</button><button onClick={()=>navigate('/maps')}><MapPin/> مساجد ومطاعم حلال</button><button onClick={()=>navigate('/prayer')}><RotateCcw/> مواقيت الصلاة</button><button onClick={()=>navigate('/adhkar')}><HandHeart/> أذكار السفر</button></div></section>}

  {tab==='voice'&&<section className="voice-box"><button className={listening?'listening':''} onClick={listen} aria-label="ابدأ البحث الصوتي"><Mic size={44}/></button>
   <h2>{listening?'بنسمَعك… اتكلم':'ابحث بصوتك عن آية أو موضوع'}</h2><p>قول مثلًا: أحكام الزكاة، أو غزوة بدر، وهنفتح النتائج فورًا.</p>
   <div className="voice-row"><input value={voice} onChange={e=>setVoice(e.target.value)} placeholder="أو اكتب هنا…"/><button className="btn" onClick={()=>voice.trim()&&navigate('/search?q='+encodeURIComponent(voice))}>ابحث</button></div></section>}
 </div>
}
