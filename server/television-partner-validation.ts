// Partner management has one strict, shared input contract. No bank or grant
// status is accepted from client-supplied legacy advertisement fields.
export function tvCompanyName(value:unknown):string|null{
 if(typeof value!=='string')return null;
 const name=value.trim();
 return name.length>=1&&name.length<=255&&!/[\u0000-\u001f\u007f]/.test(name)?name:null;
}
export function tvPhone(value:unknown):string|null{
 if(typeof value!=='string'||value.length>32)return null;
 const phone=value.trim();return /^\+[1-9]\d{7,14}$/.test(phone)?phone:null;
}
export function tvPhoneKey(value:unknown):string{
 if(typeof value!=='string')return '';
 const digits=value.replace(/\D/g,'');return /^5\d{8}$/.test(digits)?'995'+digits:digits;
}
export const validTvPassword=(v:unknown):v is string=>typeof v==='string'&&v.length>=12&&v.length<=128&&v.trim().length>=12;
export const validTvDays=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=1&&v<=3650;
export const validTvPrice=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1000000&&Math.abs(v*100-Math.round(v*100))<1e-7;
export function tvTargetUrl(v:unknown):string|null{
 if(typeof v!=='string'||v.length>2048||/[\u0000-\u001f\u007f]/.test(v))return null;
 if(!v.trim())return '';
 try{const url=new URL(v.trim());return url.protocol==='https:'&&!url.username&&!url.password&&url.href.length<=2048?url.href:null;}catch{return null;}
}
