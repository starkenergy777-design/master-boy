import { createHmac } from 'node:crypto';
export type SmsSpend = {at:number;phone:string;ip:string};
export const SMS_DAY_MS=86_400_000;
const phoneDelay=600_000;
const ipWindow=900_000;
// Conservative starting guardrail for both verification and password recovery.
export const SMS_DAILY_BUDGET=15;
export const SMS_MIN_BALANCE=5;
export function smsBucket(key:string, type:'phone'|'ip', value:string) {
  return createHmac('sha256',key).update(type+'\0'+value).digest('hex');
}
export function reserveSmsBudget(previous:SmsSpend[], phone:string, ip:string, now:number) {
  const history=previous.filter(x=>x.at>now-SMS_DAY_MS).sort((a,b)=>a.at-b.at);
  const perPhone=history.filter(x=>x.phone===phone);
  const recentIp=history.filter(x=>x.ip===ip&&x.at>now-ipWindow);
  const last=perPhone.at(-1);
  const nextAllowed=Math.max(
    last ? last.at+phoneDelay : 0,
    perPhone.length>=5 ? perPhone[perPhone.length-5].at+SMS_DAY_MS : 0,
    recentIp.length>=8 ? recentIp[recentIp.length-8].at+ipWindow : 0,
    history.length>=SMS_DAILY_BUDGET ? history[history.length-SMS_DAILY_BUDGET].at+SMS_DAY_MS : 0,
  );
  return nextAllowed>now
    ? {retryAfterSeconds:Math.ceil((nextAllowed-now)/1000),history}
    : {retryAfterSeconds:0,history:[...history,{at:now,phone,ip}]};
}
