// Use the same format for registration and TOP 15. No bank lookup is performed.
export function craftsmanIban(value:unknown):string|null {
  if(typeof value!=='string'||value.length>64)return null;
  const iban=value.toUpperCase().replace(/\s/g,'');
  return /^GE\d{2}[A-Z0-9]{18}$/.test(iban)?iban:null;
}

const weekdays=['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
export function parseWorkRange(value:unknown){
  if(typeof value!=='string')return null;
  const parts=value.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)\s*[-–—]\s*([01]?\d|2[0-3]|24):([0-5]\d)$/);
  if(!parts || (+parts[3]===24 && +parts[4]!==0))return null;
  const start=+parts[1]*60 + +parts[2], end=+parts[3]*60 + +parts[4];
  return start===end?null:{start,end};
}
export function validWorkHours(hours:unknown){
  return !!hours && typeof hours==='object' && !Array.isArray(hours) &&
    Object.entries(hours).every(([key,value])=>weekdays.includes(key) &&
      (value===null || value==='' || !!parseWorkRange(value)));
}
const localTime=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Tbilisi',weekday:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function workStatus(hours:unknown,at=new Date()):'open'|'closed'|'unknown'{
  if(!hours||typeof hours!=='object'||!Object.keys(hours).length)return 'unknown';
  const schedule=hours as Record<string,unknown>;
  const parts=Object.fromEntries(localTime.formatToParts(at).map(p=>[p.type,p.value]));
  const day=parts.weekday.toLowerCase(),minute=Number(parts.hour)*60+Number(parts.minute);
  const previous=parseWorkRange(schedule[weekdays[(weekdays.indexOf(day)+6)%7]]);
  if(previous && previous.start>previous.end && minute<previous.end)return 'open';
  const value=schedule[day];
  if(value==null || value==='')return 'closed';
  const today=parseWorkRange(value);
  if(!today)return 'unknown';
  return minute>=today.start && (today.start>today.end || minute<today.end)?'open':'closed';
}
