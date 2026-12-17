import {useEffect, useState} from 'react';
import {api} from './api.js';

export type CraftsmanPresence = {id:string; online:boolean; lastSeenAt:string|null};

export function useCraftsmanSitePresence(userId: string | undefined) {
  useEffect(()=>{
    if(!userId||!crypto.randomUUID)return;
    const viewId=crypto.randomUUID();
    const visible=()=>document.visibilityState==='visible'&&navigator.onLine;
    const publish=(active:boolean)=>{
      void api.request('/craftsmen/me/site-presence',{
        method:'POST',body:JSON.stringify({viewId,visible:active}), keepalive:true,
        signal:AbortSignal.timeout(8000),
      }).catch(()=>{});
    };
    const update=()=>publish(visible());
    const leave=()=>publish(false);
    update();
    const timer=setInterval(()=>{if(visible())publish(true);},20_000);
    document.addEventListener('visibilitychange',update);
    window.addEventListener('online',update);
    window.addEventListener('offline',leave);
    window.addEventListener('pageshow',update);
    window.addEventListener('pagehide',leave);
    return ()=>{
      clearInterval(timer);
      document.removeEventListener('visibilitychange',update);
      window.removeEventListener('online',update);
      window.removeEventListener('offline',leave);
      window.removeEventListener('pageshow',update);
      window.removeEventListener('pagehide',leave);
      leave();
    };
  },[userId]);
}

export function useCraftsmanPresenceCards(idsKey:string, userId:string, refreshVersion:number) {
  const [rows,setRows]=useState<Record<string,CraftsmanPresence>>({});
  useEffect(()=>{
    setRows({});
    if(!idsKey)return;
    const ids=idsKey.split(',');
    let live=true, inFlight=false;
    const abort=new AbortController();
    const refresh=async()=>{
      if(inFlight||document.visibilityState!=='visible'||!navigator.onLine)return;
      inFlight=true;
      try{
        const result:CraftsmanPresence[]=[];
        for(let i=0;i<ids.length;i+=50){
          if(!live)return;
          const batch=encodeURIComponent(ids.slice(i,i+50).join(','));
          result.push(...await api.request<CraftsmanPresence[]>(`/admin/craftsmen/presence?ids=${batch}`,{
            cache:'no-store',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(8000)]),
          }));
        }
        if(live&&document.visibilityState==='visible'&&navigator.onLine)setRows(Object.fromEntries(result.map(row=>[row.id,row])));
      }catch{if(live)setRows({});}finally{inFlight=false;}
    };
    const visibility=()=>{if(document.visibilityState==='visible')void refresh();else setRows({});};
    const offline=()=>setRows({});
    void refresh();
    const timer=setInterval(()=>void refresh(),15_000);
    document.addEventListener('visibilitychange',visibility);
    window.addEventListener('online',refresh);
    window.addEventListener('offline',offline);
    return ()=>{live=false;abort.abort();clearInterval(timer);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',refresh);window.removeEventListener('offline',offline);};
  },[idsKey,userId,refreshVersion]);
  return rows;
}
