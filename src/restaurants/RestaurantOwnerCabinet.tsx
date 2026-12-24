import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneDismiss, usePhoneView } from '../mobileBack.js';
import React, {useEffect,useRef,useState} from 'react';
import {api} from '../api.js';
import {AdministratorAssistant} from '../components/AdministratorAssistant.js';
import {ManagedPhotoPicker} from '../components/ManagedPhotoPicker.js';
import {managedPhotoMessages,uploadManagedPhoto} from '../photos/managedPhoto.js';
import type {Language} from '../types.js';
import {RestaurantOwnerTop15} from './RestaurantOwnerTop15.js';
import {RestaurantFields,venueFromForm} from './RestaurantOwnerRegistration.js';
import {dishPhotoPath,loadDishes,loadVenue,removeDish,saveDish,saveVenue,type Dish,type Venue,type UploadGrant} from './portalApi.js';
import {portalCopy} from './portalCopy.js';
import {apiError,buttonClass,inputClass,localizedStatus,managedDishPhoto,panelClass,parseTetri,primaryClass,type CatalogCity} from './portalUtils.js';

function DishPhoto({dish,lang,venueActive,onSaved}:{dish:Dish;lang:Language;venueActive:boolean;onSaved:(dish:Dish)=>void}) {
  const t=portalCopy[lang];
  const [blob,setBlob]=useState<Blob|null>(null),[preparing,setPreparing]=useState(false);
  const [progress,setProgress]=useState<number|null>(null),[error,setError]=useState(''),[preview,setPreview]=useState<string|null>(null);
  const busy=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    setPreview(null);
    if(dish.photoObjectKey) void api.request<{url:string}>(dishPhotoPath(dish.id).replace(/\/photo-upload$/,'/photo-view'),{signal:controller.signal}).then(({url})=>{
      if(!controller.signal.aborted && typeof url==='string' && new URL(url).protocol==='https:')setPreview(url);
    }).catch(()=>{});
    return ()=>controller.abort();
  },[dish.id,dish.photoObjectKey]);
  async function upload(){
    if(!blob||busy.current)return;
    busy.current=true;setProgress(0);setError('');
    try{
      const path=dishPhotoPath(dish.id);
      const grant=await api.request<UploadGrant>(path,{method:'POST',body:'{}'});
      await uploadManagedPhoto(grant,blob,setProgress);
      const result=await api.request<Dish|{dish:Dish}>(path,{method:'PUT',body:JSON.stringify({uploadId:grant.uploadId})});
      const updated='dish' in result?result.dish:result;
      if(!updated?.photoObjectKey)throw new Error('PHOTO_NOT_CONFIRMED');
      onSaved(updated);setBlob(null);
    }catch{setError(managedPhotoMessages[lang].failed);}
    finally{setProgress(null);busy.current=false;}
  }
  const photo=preview||(venueActive&&dish.isAvailable?managedDishPhoto(dish.photoObjectKey):null);
  return <div className="min-w-0 space-y-3 border-t border-slate-700 pt-3">
    <h3 className="text-lg font-bold">{t.photo}</h3>
    {photo&&<img src={photo} alt={t.savedPhoto} className="max-h-52 max-w-full rounded-lg object-contain" loading="lazy" decoding="async" referrerPolicy="no-referrer" />}
    <ManagedPhotoPicker lang={lang} value={blob} onChange={setBlob} onPendingChange={setPreparing} disabled={progress!==null} progress={progress}/>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
    <button type="button" onClick={upload} disabled={!blob||preparing||progress!==null} className={primaryClass}>{progress!==null?t.loading:t.save}</button>
  </div>;
}

function DishFields({initial,lang,disabled}:{initial?:Dish;lang:Language;disabled:boolean}) {
  const t=portalCopy[lang];
  return <fieldset disabled={disabled} className="min-w-0 space-y-3">
    <label className="block">{t.dish}<input name="name" maxLength={160} defaultValue={initial?.name} className={inputClass} required /></label>
    <label className="block">{t.description}<textarea name="description" maxLength={1000} rows={2} defaultValue={initial?.description} className={inputClass} /></label>
    <div className="grid grid-cols-1 gap-3 min-[390px]:grid-cols-2">
      <label className="min-w-0">{t.price}<input name="price" inputMode="decimal" defaultValue={initial?(initial.priceTetri/100).toFixed(2):''} className={inputClass} required /></label>
      <label className="min-w-0">{t.order}<input name="displayOrder" type="number" inputMode="numeric" min={0} max={10000} step={1} defaultValue={initial?.displayOrder??0} className={inputClass} required /></label>
    </div>
    <label className="flex items-center gap-2"><input type="checkbox" name="isAvailable" className="size-5" defaultChecked={initial?.isAvailable??true}/>{t.available}</label>
  </fieldset>;
}

export function RestaurantOwnerCabinet({cities,lang,onBack,onLogout}:{
  cities:CatalogCity[];lang:Language;onBack:()=>void;onLogout?:()=>void;
}) {
  const t=portalCopy[lang];
  const refreshVersion = usePageRefresh();
  const [tab,setTab]=usePhoneView<'venue'|'menu'|'top15'|'jarvis'>('restaurant-owner-tab','venue',{closeAtInitial:true});
  const [venue,setVenue]=useState<Venue|null>(null),[dishes,setDishes]=useState<Dish[]>([]);
  const [loading,setLoading]=useState(true),[reload,setReload]=useState(0),[photos,setPhotos]=useState(false);
  const [editing,setEditing]=useState<Dish|'new'|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  usePhoneDismiss(tab==='menu'&&!!editing, () => { if (busy) return false; setEditing(null); });
  const [venueVersion,setVenueVersion]=useState(0);
  const pending=useRef(false);
  const seenRefresh=useRef(refreshVersion);
  useEffect(()=>{
    const refreshing=seenRefresh.current!==refreshVersion;
    seenRefresh.current=refreshVersion;
    if(refreshing&&pending.current)return;
    const controller=new AbortController();
    if(!refreshing)setLoading(true);
    setError('');
    Promise.all([loadVenue(controller.signal),loadDishes(controller.signal)]).then(([v,d])=>{if(!controller.signal.aborted){setVenue(v);setDishes(d);}})
      .catch(error=>{if(!controller.signal.aborted)setError(apiError(error,t));})
      .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    void api.request<{enabled:boolean}>('/photos/availability',{signal:controller.signal}).then(x=>{if(!controller.signal.aborted)setPhotos(x.enabled===true);}).catch(()=>{});
    return ()=>controller.abort();
  },[reload,t,refreshVersion]);
  function updateDish(value:Dish){
    setDishes(list=>[...list.filter(d=>d.id!==value.id),value].sort((a,b)=>a.displayOrder-b.displayOrder));
    setEditing(prev=>prev&&prev!=='new'&&prev.id===value.id?value:prev);
  }
  async function write(run:()=>Promise<void>){
    if(pending.current)return;
    pending.current=true;setBusy(true);setSuccess('');setError('');
    try{await run();setSuccess(t.saved);}
    catch(error){setError(apiError(error,t));}
    finally{pending.current=false;setBusy(false);}
  }
  function submitVenue(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    let input;
    try{input=venueFromForm(new FormData(event.currentTarget),t);}catch(error){setError(error instanceof Error?error.message:t.invalidLocation);return;}
    void write(async()=>{setVenue(await saveVenue(input));setVenueVersion(v=>v+1);});
  }
  function submitDish(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    const values=new FormData(event.currentTarget),priceTetri=parseTetri(String(values.get('price')??''));
    if(priceTetri===null){setError(t.invalidPrice);return;}
    const id=editing&&editing!=='new'?editing.id:undefined;
    const input={name:String(values.get('name')??'').trim(),description:String(values.get('description')??'').trim(),priceTetri,isAvailable:values.has('isAvailable'),displayOrder:Number(values.get('displayOrder'))};
    void write(async()=>{const saved=await saveDish(input,id);updateDish(saved);setEditing(saved);});
  }
  return <section className="w-full min-w-0 space-y-4 p-3 text-base text-slate-100" aria-labelledby="restaurant-owner-heading">
    <div className="flex flex-wrap justify-between gap-2">
      <button type="button" className={buttonClass} onClick={onBack}>{t.back}</button>
      {onLogout&&<button type="button" className={buttonClass+' mb-logout-action'} onClick={onLogout}>{t.logout}</button>}
    </div>
    <h1 className="text-2xl font-bold" id="restaurant-owner-heading">{t.ownerCabinet}</h1>
    {error&&<p role="alert" className="text-rose-300">{error}</p>}
    {success&&<p role="status" className="text-emerald-300">{success}</p>}
    {loading?<p role="status">{t.loading}</p>:!venue?<button type="button" onClick={()=>setReload(n=>n+1)} className={buttonClass}>{t.reload}</button>:<>
      <p data-owner-business-kind={venue.businessKind??"UNCLASSIFIED"} className="font-semibold">{venue.businessKind==='RESTAURANT'?t.restaurantKind:venue.businessKind==='BAKERY'?t.bakeryKind:t.unclassifiedKind}</p>
      {venue.status==='ACTIVE'&&<p className="text-amber-300">{t.registrationNotice}</p>}
      <nav className="grid grid-cols-2 gap-2" aria-label={t.ownerCabinet}>{([['venue',t.restaurantSettings],['menu',t.dishes+' / '+t.photo],['top15',t.top15],['jarvis','Jarvis AI']] as const).map(([key,label])=><button type="button" key={key} aria-pressed={tab===key} data-cabinet-section={tab===key ? 'open' : undefined} disabled={busy} className={tab===key?primaryClass:buttonClass} onClick={()=>{setError('');setSuccess('');setTab(key);}}>{label}</button>)}</nav>
      <form hidden={tab!=='venue'} onSubmit={submitVenue} className={panelClass}>
        <h2 className="text-xl font-bold">{t.restaurantSettings}</h2>
        <p className="text-slate-200">{localizedStatus(venue.status,t)}</p>
        {venue.status==='DRAFT'&&<p className="text-slate-300">{t.review}</p>}
        <RestaurantFields key={venueVersion} initial={venue} cities={cities} lang={lang} disabled={busy||venue.status==='BLOCKED'} />
        <button type="submit" className={primaryClass} disabled={busy||venue.status==='BLOCKED'}>{t.save}</button>
      </form>
      <section hidden={tab!=='menu'} className={panelClass}>
        <h2 className="text-xl font-bold">{t.dishes} ({dishes.length}/50)</h2>
        {venue.status!=='BLOCKED'&&<button type="button" className={primaryClass} disabled={busy||dishes.length>=50} onClick={()=>setEditing('new')}>{t.addDish}</button>}
        {dishes.length===0&&<p>{t.noDishes}</p>}
        {editing&&venue.status!=='BLOCKED'&&<div className={panelClass} key={editing==='new'?'new':editing.id}>
          <form className="space-y-3" onSubmit={submitDish}>
            <DishFields initial={editing==='new'?undefined:editing} lang={lang} disabled={busy}/>
            <div className="flex flex-wrap gap-2"><button type="submit" className={primaryClass} disabled={busy}>{t.save}</button>
              <button type="button" className={buttonClass} disabled={busy} onClick={()=>setEditing(null)}>{t.cancel}</button></div>
          </form>
          {editing==='new'&&<p className="text-slate-300">{t.addPhotoAfter}</p>}
          {!photos&&editing!=='new'&&<p className="text-slate-300">{t.photoUnavailable}</p>}
          {photos&&editing!=='new'&&<DishPhoto dish={editing} lang={lang} venueActive={venue.status==='ACTIVE'} onSaved={updateDish}/>}
        </div>}
        {dishes.map(d=><article className="min-w-0 space-y-2 rounded-lg border border-slate-700 p-3 break-words" key={d.id}>
          <h3 className="text-lg font-semibold">{d.name}</h3>
          <p>{(d.priceTetri/100).toFixed(2)} GEL · {d.isAvailable?t.available:t.unavailable}</p>
          {venue.status!=='BLOCKED'&&<div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass} disabled={busy} onClick={()=>setEditing(d)}>{t.edit}</button>
            <button data-destructive="true" type="button" className={buttonClass} disabled={busy} onClick={()=>{if(window.confirm(t.removeConfirm))void write(async()=>{await removeDish(d.id);setDishes(list=>list.filter(item=>item.id!==d.id));setEditing(item=>item&&item!=='new'&&item.id===d.id?null:item);});}}>{t.remove}</button>
          </div>}
        </article>)}
      </section>
      <div hidden={tab!=='top15'}><RestaurantOwnerTop15 lang={lang} cityId={venue.cityId} active={venue.status==='ACTIVE'}/></div>
      <div hidden={tab!=='jarvis'}><AdministratorAssistant lang={lang} restaurantOwner/></div>
    </>}
  </section>;
}
