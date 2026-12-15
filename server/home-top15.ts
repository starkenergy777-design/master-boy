// Stable hourly batches visit every eligible account before restarting a cycle.
// Only the last short batch is padded, without duplicate cards in that batch.
export function hourlyFour<T extends {id:string}>(values:T[],hour:number):T[]{
  const list=[...new Map(values.map(v=>[v.id,v])).values()].sort((a,b)=>a.id.localeCompare(b.id));
  if(list.length<=4)return list;
  const start=(hour%Math.ceil(list.length/4))*4,picked=list.slice(start,start+4);
  const hash=(id:string)=>{let h=2166136261;for(const ch of id+':'+hour)h=Math.imul(h^ch.charCodeAt(0),16777619);return h>>>0;};
  return picked.concat(list.filter(v=>!picked.some(p=>p.id===v.id)).sort((a,b)=>hash(a.id)-hash(b.id)||a.id.localeCompare(b.id)).slice(0,4-picked.length));
}
