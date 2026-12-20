import {stripWebPMetadata} from '../restaurants/compressDishPhoto.js';

const PREFIX='data:image/webp;base64,';
export const LOGO_EDGE=256;
export const LOGO_BYTES_LIMIT=24*1024;
const MAX_INPUT=20_000_000, MAX_PIXELS=40_000_000;

export function organizerLogoUrl(value:unknown):string|null {
  if(typeof value!=='string'||value.length>PREFIX.length+LOGO_BYTES_LIMIT/3*4||!value.startsWith(PREFIX))return null;
  const data=value.slice(PREFIX.length);
  if(data.length<36||!/^UklGR[A-Za-z0-9+/]+={0,2}$/.test(data)||data.length%4!==0)return null;
  try{
    const header=atob(data.slice(0,16));
    const size=header.charCodeAt(4)+header.charCodeAt(5)*256+header.charCodeAt(6)*65536+header.charCodeAt(7)*16777216;
    if(header.slice(0,4)!=='RIFF'||header.slice(8)!=='WEBP'||size+8!==data.length/4*3-(data.endsWith('==')?2:data.endsWith('=')?1:0))return null;
  }catch{return null;}
  return value;
}

export function publicOrganizerLogoUrl(value:unknown,id:string):string|null {
  return /^[a-z0-9_-]{1,64}$/i.test(id)&&value==='/api/v1/events/listings/'+id+'/logo'?value:null;
}

async function decodeLogo(file:File) {
  if(typeof createImageBitmap==='function'){
    const bitmap=await createImageBitmap(file);
    return {image:bitmap as CanvasImageSource,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()};
  }
  const url=URL.createObjectURL(file), img=new Image();
  const close=()=>{img.removeAttribute('src');URL.revokeObjectURL(url);};
  try{
    await new Promise<void>((resolve,reject)=>{
      img.onload=()=>resolve();img.onerror=()=>reject(new Error('Invalid image'));img.src=url;
    });
    return {image:img as CanvasImageSource,width:img.naturalWidth,height:img.naturalHeight,close};
  }catch(e){close();throw e;}
}

/** Keeps the mark whole, centered and upright. Only the bounded WebP is saved. */
export async function compressOrganizerLogo(file:File):Promise<string>{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||!file.size||file.size>MAX_INPUT)throw new Error('Unsupported logo');
  const source=await decodeLogo(file), canvas=document.createElement('canvas');
  try{
    if(!source.width||!source.height||source.width*source.height>MAX_PIXELS)throw new Error('Invalid dimensions');
    canvas.width=canvas.height=LOGO_EDGE;
    const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Could not prepare logo');
    ctx.imageSmoothingQuality='high';
    const ratio=LOGO_EDGE/Math.max(source.width,source.height);
    const width=Math.max(1,Math.round(source.width*ratio)),height=Math.max(1,Math.round(source.height*ratio));
    ctx.drawImage(source.image,Math.floor((LOGO_EDGE-width)/2),Math.floor((LOGO_EDGE-height)/2),width,height);
    for(const quality of [0.88,0.74,0.60,0.46,0.30,0.17,0.05]){
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality));
      if(!blob||blob.type!=='image/webp')throw new Error('No WebP encoder');
      if(blob.size>LOGO_BYTES_LIMIT+4096)continue;
      const stripped=await stripWebPMetadata(blob);
      if(stripped.size>LOGO_BYTES_LIMIT)continue;
      const bytes=new Uint8Array(await stripped.arrayBuffer());
      const base64=btoa(String.fromCharCode(...bytes));
      const result=organizerLogoUrl(PREFIX+base64);
      if(result)return result;
    }
    throw new Error('Logo exceeds upload limit');
  }finally{
    source.close();canvas.width=canvas.height=0;
  }
}
