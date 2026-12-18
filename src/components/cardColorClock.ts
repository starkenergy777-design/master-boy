import {useEffect,useState} from 'react';
export function activeCardColor(until?:string,now=Date.now()){return !!until&&Date.parse(until)>now;}
export function useCardColorClock(rows:{highlightUntil?:string}[]){
 const [now,setNow]=useState(Date.now);
 const next=rows.reduce((min,r)=>{const ms=Date.parse(r.highlightUntil??'');return ms>now?Math.min(min,ms):min},Infinity);
 useEffect(()=>{if(!Number.isFinite(next))return;const t=setTimeout(()=>setNow(Date.now()),Math.max(10,Math.min(next-Date.now()+10,2147483647)));return()=>clearTimeout(t);},[next,now]);
 return Math.max(now,Date.now());
}
