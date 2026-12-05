export const PUBLIC_JARVIS_MESSAGE_TTL_MS=5*60*1000;
export type PublicJarvisQuota={limit:number;remaining:number;resetAt:string;serverNow:string};
export type PublicJarvisQuotaWindow=PublicJarvisQuota&{deadline:number;observedAt:number};
export function acceptPublicJarvisQuota(current:PublicJarvisQuotaWindow|null,value:PublicJarvisQuota,now=Date.now()):PublicJarvisQuotaWindow|null {
  if(current&&current.deadline<=now)current=null;
  const reset=Date.parse(value?.resetAt),observedAt=Date.parse(value?.serverNow);
  if(value?.limit!==4||!Number.isInteger(value.remaining)||value.remaining<0||value.remaining>4||!Number.isFinite(reset)||!Number.isFinite(observedAt)||reset<=observedAt)return null;
  if(current&&(reset<Date.parse(current.resetAt)||value.resetAt===current.resetAt&&observedAt<current.observedAt))return current;
  const deadline=now+Math.min(24*60*60*1000,reset-observedAt);
  return {...value,observedAt,deadline:current?.resetAt===value.resetAt?Math.min(current.deadline,deadline):deadline};
}
export function publicJarvisReplyDeadline(sentDeadline:number,expiresAt:string,serverNow:string,now=Date.now()){
  const expiry=Date.parse(expiresAt),server=Date.parse(serverNow);
  if(!Number.isFinite(expiry)||!Number.isFinite(server)||expiry<=server)return 0;
  return Math.min(sentDeadline,now+Math.min(PUBLIC_JARVIS_MESSAGE_TTL_MS,expiry-server));
}
