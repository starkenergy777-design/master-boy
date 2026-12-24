import {rentalIntent} from './rental-agent-policy.js';
import {db} from './db.js';
import {storage} from './storage.js';
import {quoteTop15} from './top15-pricing.js';
import {getOwnedRestaurant} from './restaurants/owner.js';
import {quoteRestaurantTop15} from './restaurants/top15.js';
import {restaurantRegistrationFee} from './restaurants/registration-commerce.js';
import {restaurantColorFees} from './card-color.js';
import {craftWords,venueWords,priceWords,extraProduct,matchNames,estimate,exactFee,type Product} from './jarvis-consultation.js';
import type {Language} from './types.js';

type Owner={kind:Product;id:string};
export async function highlightFees(){
  const fees:Record<Product,number|null>={craftsman:null,restaurant:null};
  try{
    const {rows}=await storage.extensionDatabase().query('SELECT kind,amount_minor FROM masterboy_card_color.prices');
    for(const {kind,amount_minor} of rows){
      if((kind==='craftsman'||kind==='restaurant')&&amount_minor>0)fees[kind as Product]=exactFee([amount_minor]);
    }
  }catch{/* Unconfigured or unavailable is never free. */}
  return fees;
}
const gel=(row?:{currency:string;amountMinor:number})=>row?.currency==='GEL'?exactFee([row.amountMinor]):null;

export async function priceReply(message:string,lang:Language,owner?:Owner,previous=''){
  if(rentalIntent(message)||rentalIntent(previous)&&!venueWords.test(message)&&!craftWords.test(message))return null;
  if(/refund|dispute|charged|დამექვითა|ჩამომაჭრ|დამიბრუნ|დაბრუნებ|возврат|списали/i.test(message))return null;
  const cities=db.cities.filter(c=>c.isActive);
  const namedCities=matchNames(cities,message),namedJobs=matchNames(db.professions,message);
  const follow=priceWords.test(previous)&&message.length<80&&!/როგორ|მჭირდება|მომიძებნ|მაჩვენ|find|need|ищу|найди/i.test(message)
    &&(namedCities.length||namedJobs.length||venueWords.test(message)||craftWords.test(message));
  if(!priceWords.test(message)&&!follow)return null;
  if(/(?:invitation|referral|მოწვევ|რეფერალ|пригласи|реферал)/i.test(message)&&!owner)return null;
  if((extraProduct.test(message)||/დამატებ.{0,20}სპეციალობ|რეკლამის ფასი|advertising price/i.test(message))&&!/top\s*15|ტოპ\s*15|топ\s*15|რეგისტრ|регистрац|registration/i.test(message))return null;
  const subject=venueWords.test(message)||craftWords.test(message)||namedJobs.length?message:previous;
  const venue=venueWords.test(subject),craft=craftWords.test(subject)||!!namedJobs.length;
  const kinds:Product[]=venue&&craft?['craftsman','restaurant']:venue?['restaurant']:craft?['craftsman']:owner?[owner.kind]:['craftsman','restaurant'];
  const fees=await highlightFees();
  const output:string[]=[];
  for(const product of kinds){
    const restaurant=product==='restaurant';
    if(restaurant&&process.env.RESTAURANTS_ENABLED!=='true'){
      if(venue)output.push({ka:'რესტორნების სერვისი ამჟამად გამორთულია.',en:'Restaurant service is currently disabled.',ru:'Сервис ресторанов сейчас отключён.'}[lang]);
      continue;
    }
    const mine=owner?.kind===product?owner:undefined;
    const profile=!restaurant&&mine?[...db.craftsmen.values()].find(c=>c.userId===mine.id):undefined;
    const place=restaurant&&mine?await Promise.resolve().then(()=>getOwnedRestaurant(storage.extensionDatabase(),mine.id)).catch(()=>null):null;
    const cityId=profile?.cityId??place?.cityId;
    const priorCities=matchNames(cities,previous),priorJobs=matchNames(db.professions,previous);
    const areas=namedCities.length?namedCities:priorCities.length?priorCities:cityId?cities.filter(c=>c.id===cityId):cities;
    const jobs=namedJobs.length?namedJobs:priorJobs.length?priorJobs:profile?db.professions.filter(p=>p.id===profile.professionId):db.professions;
    const city=areas.length===1?areas[0]:undefined;
    const job=!restaurant&&jobs.length===1?jobs[0]:undefined;
    const area=[city?.name[lang],job?.name[lang]].filter(Boolean).join(' · ');
    let registration=restaurant?null:gel(db.listingPrice),color=fees[product];
    let top:number|null=null,personal:number|null|undefined=mine?null:undefined;
    let options:number[]|undefined;
    let months:number|undefined,active=false,full=false;
    if(!restaurant){
      const rates=areas.flatMap(c=>jobs.map(p=>gel(db.top15Prices.get(c.id+':'+p.id))));
      top=exactFee(rates);
      if(top===null&&rates.every((v):v is number=>v!==null))options=[...new Set(rates)].sort((a,b)=>a-b);
      if(city&&job){
        full=db.getTop15Availability(city.id,job.id).freeSlots<=0;
        if(profile&&mine&&city.id===profile.cityId&&job.id===profile.professionId){
          active=db.getActiveTop15Memberships(city.id,job.id).some(m=>m.craftsmanId===profile.id);
          const quote=await quoteTop15(city.id,job.id,mine.id).catch(()=>null);
          personal=gel(quote??undefined);
          months=quote?.durationMonths;
        }
      }
    }else{
      try{
        const pool=storage.extensionDatabase();
        const {rows}=await pool.query('SELECT city_id,amount_minor FROM masterboy_restaurant_top15.city_config');
        top=exactFee(areas.map(c=>rows.find(r=>r.city_id===c.id)?.amount_minor));
        registration=exactFee(await Promise.all(areas.map(c=>restaurantRegistrationFee(pool,c.id).catch(()=>null))));
        const colorRates=await restaurantColorFees(pool,areas.map(c=>c.id)).catch(()=>[]);
        color=exactFee(areas.map(c=>colorRates.find(r=>r.cityId===c.id)?.amountMinor));
        if(mine&&place&&city&&place.cityId===city.id){
          const q=await quoteRestaurantTop15(pool,mine.id,place.id);
          if(q.cityId===city.id){
            personal=gel(q);
            full=q.freeSlots<=0;
            active=!!q.currentOrder;
          }
        }
      }catch{/* Keep any verified standard price. Never infer a personal promotion. */}
    }
    output.push(estimate({product,area,options,registration,top,color,
      clarify:top===null&&(!city||(!restaurant&&!job)),personal,months,full,active},lang));
  }
  return output.join('\n\n')||null;
}
