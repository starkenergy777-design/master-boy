export function gelAmount(value:string|number|bigint):string {
  if(!/^-?\d+$/.test(String(value)))return '—';
  const number=BigInt(value),abs=number<0n?-number:number;
  return (number<0n?'-':'')+String(abs/100n)+'.'+String(abs%100n).padStart(2,'0');
}

const tbilisi = new Intl.DateTimeFormat('en-CA', { timeZone:'Asia/Tbilisi', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit',hourCycle:'h23' });
export function tbilisiInputValue(value?:string):string {
  if(!value||!Number.isFinite(Date.parse(value)))return '';
  const parts=Object.fromEntries(tbilisi.formatToParts(new Date(value)).map(part=>[part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
export function tbilisiDate(value:string):string|null {
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value))return null;
  const date=new Date(value+':00+04:00');
  if(!Number.isFinite(date.getTime()))return null;
  const iso=date.toISOString();
  return tbilisiInputValue(iso)===value?iso:null;
}
