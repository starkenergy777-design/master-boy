import {georgiaRegionBoundaries} from './georgia-region-boundaries.js';
export function rentalRegionContains(region:string,latitude:number,longitude:number):boolean {
 const polygon=georgiaRegionBoundaries[region];
 if(!polygon||!Number.isFinite(latitude)||!Number.isFinite(longitude)||latitude<40.5||latitude>44||longitude<39.5||longitude>47) return false;
 const x=longitude,y=latitude;
 function inside(ring:number[][]) {
  let result=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
   const [a,b]=ring[i],[c,d]=ring[j];
   if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)result=!result;
  }
  return result;
 }
 if(inside(polygon[0])&&!polygon.slice(1).some(inside))return true;
 // A limited 1 km tolerance avoids rejecting homes near simplified borders,
 // coastlines or small GPS rounding differences. Never accept a far-away region.
 const scale=Math.cos(y*Math.PI/180);
 const toleranceKm=1;
 for(const ring of polygon)for(let i=1;i<ring.length;i++){
  const [ax,ay]=ring[i-1],[bx,by]=ring[i];
  const dx=(bx-ax)*scale,dy=by-ay,px=(x-ax)*scale,py=y-ay;
  const t=Math.max(0,Math.min(1,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
  if(Math.hypot(px-t*dx,py-t*dy)*111.2<=toleranceKm)return true;
 }
 return false;
}
