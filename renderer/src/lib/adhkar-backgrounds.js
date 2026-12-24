/* Remote premium backgrounds: only light SVG previews ship in the app.
 * Full WebP art is downloaded on demand from GitHub Pages (outside the
 * app bundle) and kept in Cache Storage for offline use. */
export const BACKGROUND_BASE_URL='https://bn-nasser.github.io/Rukn/assets/adhkar-bg';
export const backgroundUrl=(id)=>`${BACKGROUND_BASE_URL}/${encodeURIComponent(id)}.webp`;
const CACHE='rukn-adhkar-backgrounds-v1';
export async function cachedBackgroundUrl(id,{fetchImpl=globalThis.fetch,cachesImpl=globalThis.caches}={}){
  if(!id)return '';
  const url=backgroundUrl(id);
  try{
    const cache=cachesImpl?await cachesImpl.open(CACHE):null;
    let res=cache?await cache.match(url):null;
    if(!res){res=await fetchImpl(url); if(!res?.ok)throw new Error(String(res?.status)); if(cache)await cache.put(url,res.clone());}
    const blob=await res.blob(); return URL.createObjectURL(blob);
  }catch{return '';} // preview SVG remains the graceful offline fallback
}
export const prefetchBackground=(id)=>cachedBackgroundUrl(id).then(u=>{if(u)URL.revokeObjectURL(u);});
