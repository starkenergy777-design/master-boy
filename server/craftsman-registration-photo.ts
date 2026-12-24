import {inspectWebP} from './photos/webp.js';

const prefix='data:image/webp;base64,';
const maxBytes=24*1024;
export function craftsmanRegistrationImage(value:unknown):Buffer|null{
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>prefix.length+4*Math.ceil(maxBytes/3))return null;
 const base64=value.slice(prefix.length),bytes=Buffer.from(base64,'base64');
 if(bytes.length>maxBytes||bytes.toString('base64')!==base64)return null;
 try{const {width,height}=inspectWebP(bytes);return width===256&&height===256?bytes:null;}catch{return null;}
}
export function publicCraftsmanPhotoUrl(value:string,craftsmanId:string,photoId:string){
 return value.startsWith(prefix)?'/api/v1/craftsmen/'+encodeURIComponent(craftsmanId)+'/profile-photo/'+encodeURIComponent(photoId):value;
}
