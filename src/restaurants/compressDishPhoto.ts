const MAX_BYTES = 100_000;
const MAX_EDGE = 800;
const MAX_INPUT_BYTES = 20_000_000;
const MAX_PIXELS = 40_000_000;

async function decodePhoto(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight,
      close: () => { img.removeAttribute('src'); URL.revokeObjectURL(url); } };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

// Canvas encoders can attach an ICC profile even when drawing into sRGB.
// Keep the actual pixels/alpha, but remove metadata before upload.
export async function stripWebPMetadata(blob:Blob):Promise<Blob> {
  const bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
  const fourCC=(at:number)=>String.fromCharCode(...bytes.subarray(at,at+4));
  if(bytes.length<20||fourCC(0)!=='RIFF'||fourCC(8)!=='WEBP'||view.getUint32(4,true)!==bytes.length-8)
    throw new Error('Invalid canvas WebP');
  const chunks:Uint8Array<ArrayBuffer>[]=[];
  let offset=12,length=12,changed=false;
  while(offset<bytes.length){
    if(offset+8>bytes.length)throw new Error('Invalid canvas WebP');
    const kind=fourCC(offset),size=view.getUint32(offset+4,true),end=offset+8+size+(size&1);
    if(end>bytes.length)throw new Error('Invalid canvas WebP');
    if(['ICCP','EXIF','XMP '].includes(kind)){
      changed=true;
    }else{
      const chunk=bytes.slice(offset,end);
      if(kind==='VP8X'){
        if(size!==10)throw new Error('Invalid canvas WebP');
        const flags=chunk[8]&~0x2c;
        if(flags!==chunk[8]){chunk[8]=flags;changed=true;}
      }
      chunks.push(chunk);length+=chunk.length;
    }
    offset=end;
  }
  if(!changed)return blob;
  const header=bytes.slice(0,12);
  new DataView(header.buffer).setUint32(4,length-8,true);
  return new Blob([header,...chunks],{type:'image/webp'});
}

/** Compress locally; never sends the original or the result over the network. */
export async function compressDishPhoto(file: File): Promise<Blob> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_INPUT_BYTES || !file.size) {
    throw new Error('Unsupported image or image exceeds 20 MB');
  }
  const bitmap = await decodePhoto(file);
  const canvas = document.createElement('canvas');
  try {
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > MAX_PIXELS) {
      throw new Error('Invalid image dimensions');
    }
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const ctx = canvas.getContext('2d', {colorSpace:'srgb'});
    if (!ctx) throw new Error('Image compression unavailable');
    for (const reduction of [1, 0.8, 0.64, 0.5]) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale * reduction));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale * reduction));
      ctx.drawImage(bitmap.source, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.75, 0.65, 0.55]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality));
        if (!blob || blob.type !== 'image/webp') throw new Error('WebP encoding unavailable');
        if (blob.size <= MAX_BYTES) return stripWebPMetadata(blob);
      }
    }
    throw new Error('Unable to compress image within 100 KB');
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
