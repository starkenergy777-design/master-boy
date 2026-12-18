import {activeCardColor,useCardColorClock} from './cardColorClock.js';
import React,{useEffect,useState} from 'react';
import {api} from '../api.js';
import type {CraftsmanPublic,Language} from '../types.js';
export function MobileHomeTop15({lang,onSelect}:{lang:Language;onSelect:(c:CraftsmanPublic)=>void}){
  const [cards,setCards]=useState<CraftsmanPublic[]>([]);
  useEffect(()=>{let serial=0;let alive=true,timer:ReturnType<typeof setTimeout>;const controller=new AbortController();
    const load=async()=>{const version=++serial;try{const r=await api.request<{cards:CraftsmanPublic[];refreshAt:string;serverNow:string}>('/public/home-top15',{signal:controller.signal,cache:'no-store'});
      if(alive&&version===serial){setCards(Array.isArray(r.cards)?r.cards.slice(0,6):[]);const delay=Date.parse(r.refreshAt)-Date.parse(r.serverNow);timer=setTimeout(load,Number.isFinite(delay)?Math.max(1000,Math.min(delay,3600000)):60000);}}
      catch{if(alive&&version===serial){setCards([]);timer=setTimeout(load,60000);}}};
    const visible=()=>{if(document.visibilityState==='visible'){clearTimeout(timer);void load();}};void load();document.addEventListener('visibilitychange',visible);
    return()=>{alive=false;controller.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',visible);};
  },[lang]);
  const colorNow=useCardColorClock(cards);
  if(!cards.length)return null;
  return <section className="mb-mobile-home-top15" aria-label="TOP 15"><h2>TOP 15</h2><div className="mb-home-featured-grid">{cards.map(c=><button type="button" key={c.id} onClick={()=>onSelect(c)} className="mb-home-featured-card" data-top15-color={activeCardColor(c.highlightUntil,colorNow)?'on':undefined}>
    {c.primaryPhotoUrl?<img src={c.primaryPhotoUrl} alt="" width={36} height={36} loading="lazy"/>:<span aria-hidden="true" className="mb-home-featured-avatar">{c.name.slice(0,1)}</span>}
    <span className="min-w-0"><strong>{c.name}</strong><span>{c.professionName}</span><span>{c.cityName}</span></span>
  </button>)}</div></section>;
}
