// Invented examples only. This bundle has no production API client or credentials.
import type {Language,User} from '../types.js';
import {RESTAURANT_TOP15_TERMS_VERSION} from '../../server/restaurants/terms.js';
export const language=(['ka','ru','en'].includes(document.documentElement.lang)?document.documentElement.lang:'ka') as Language;
const localized={ka:{city:'თბილისი',trade:'სანტექნიკოსი',craft:'სადემონსტრაციო ხელოსანი',venue:'სადემონსტრაციო რესტორანი',dish:'ხაჭაპური',address:'სატესტო მისამართი',admin:'სადემონსტრაციო ადმინისტრატორი'},ru:{city:'Тбилиси',trade:'Сантехник',craft:'Демонстрационный мастер',venue:'Демонстрационный ресторан',dish:'Хачапури',address:'Пример адреса',admin:'Демонстрационный администратор'},en:{city:'Tbilisi',trade:'Plumber',craft:'Example craftsman',venue:'Example restaurant',dish:'Khachapuri',address:'Example address',admin:'Example administrator'}}[language];
const iso=(days:number)=>new Date(Date.now()+days*86400000).toISOString();
const phone='+995000000000';
export const city={id:'demo-city',name:localized.city,isActive:true,lat:41.7151,lng:44.8271};
export const cities=[city];
export const professions=[{id:'demo-profession',name:localized.trade}];
export const demoStaff:User={id:'demo-admin',roles:['ADMIN'],phone,status:'ACTIVE',adminSharePercent:5};
export const demoCraftUser:User={id:'demo-craft-user',roles:['CRAFTSMAN'],phone,status:'ACTIVE'};
const craft={id:'demo-craft',userId:demoCraftUser.id,name:localized.craft,description:'',phone,phoneVisible:true,workingHours:{},cityId:city.id,cityName:city.name,professionId:professions[0].id,professionName:professions[0].name,status:'ACTIVE',photos:[],createdAt:iso(-7),listingExpiresAt:iso(173),listing:{status:'ACTIVE',expiresAt:iso(173)}};
const venue={id:'demo-venue',businessKind:'RESTAURANT',cityId:city.id,name:localized.venue,address:localized.address,phone,latitude:city.lat,longitude:city.lng,description:'',status:'ACTIVE',createdAt:iso(-1)};
const dish={id:'demo-dish',name:localized.dish,description:'',priceTetri:1200,isAvailable:true,displayOrder:0,photoObjectKey:null};
const price={cityId:city.id,professionId:professions[0].id,amountMinor:500,currency:'GEL'};
const availability={...price,freeSlots:14,occupied:1,capacity:15,alreadyActive:false,specialOffer:null};
const analytics={totalCraftsmen:1,registeredCraftsmen:1,unblockedCraftsmen:1,blockedCraftsmen:0,activeCraftsmen:1,activeTop15Slots:0,totalRevenueGEL:0,totalDisputes:0,activeSessions:0,configLocked:false,configLockedUntil:null};
const sampleReads:Record<string,unknown>={
 '/cities':cities,'/professions':professions,
 '/craftsmen/me':{registered:true,craftsman:craft,top15FocusRequired:false,additionalProfessions:[]},
 '/craftsmen/me/listing':{status:'ACTIVE',cityId:city.id,professionId:professions[0].id,startsAt:iso(-7),expiresAt:iso(173),secondsRemaining:173*86400,price:{amountMinor:1500,currency:'GEL'}},
 '/top15/me/memberships':[],'/top15/price':price,'/top15/availability':availability,
 '/top15/providers':[{id:'demo-provider',name:'Bank of Georgia',code:'BOG',isActive:true}],
 '/payments/bog/pending':[],'/craftsmen/me/guided-result':null,
 '/craftsmen/me/referrals':{enabled:false},'/financial/payments':[],'/financial/cases':[],
 '/support/messages':{messages:[]},'/demo/merchant-disclosure':null,'/admin/craftsmen':{content:[craft],totalPages:1,strictAccessBlocks:true},
 '/admin/growth-analytics':{startedAt:iso(-1),days:7,counts:[],breakdown:[],trend:[],sourceBreakdown:[],supply:{craftsmen:1,craftNew:1,craftTop15:0,filled:1,total:1},craftOrders:[],restaurant:{active:1,new:1,top15:0,orders:{created:0,confirmed:0,pending:0,failed:0}},cities,professions},
 '/admin/analytics':analytics,'/admin/top15/prices':[price],'/admin/top15/members':[],
 '/admin/reports':{content:[]},'/admin/craftsmen/access-block-warnings':{profileIds:[]},
 '/admin/craftsmen/presence':[{id:craft.id,online:false,lastSeenAt:iso(-1)}],
 '/admin/staff-chat':{selfName:localized.admin,messages:[],hasMore:false,cycle:'1',resetAt:iso(7),serverNow:iso(0)},
 '/staff/referral-agent/proposals':[],'/admin/financial/cases':[],'/admin/restaurants':{restaurants:[{...venue,top15:null}],total:1,hasMore:false,statusCounts:{active:1,draft:0,blocked:0}},
 '/restaurants/me':venue,'/restaurants/me/dishes':[dish],'/photos/availability':{enabled:true},
 '/restaurants/me/top15':{cityId:city.id,amountMinor:3000,campaignId:null,freeSlots:14,paidCheckoutAvailable:true,termsVersion:RESTAURANT_TOP15_TERMS_VERSION,registrationGraceEndsAt:iso(6)},
};
const methods:Record<string,string>={
 getCities:'/cities',getProfessions:'/professions',getMyCraftsman:'/craftsmen/me',getMyMemberships:'/top15/me/memberships',
 getCraftsmanListing:'/craftsmen/me/listing',getPaymentProviders:'/top15/providers',getPendingBogPayments:'/payments/bog/pending',
 getTop15Price:'/top15/price',getTop15Availability:'/top15/availability',getMyFinancialPayments:'/financial/payments',getMyFinancialCases:'/financial/cases',
 getSupportMessages:'/support/messages',getMerchantDisclosure:'/demo/merchant-disclosure',getAdminCraftsmen:'/admin/craftsmen',getAdminTop15Prices:'/admin/top15/prices',getAdminTop15Members:'/admin/top15/members',
 getAnalytics:'/admin/analytics',getReports:'/admin/reports',getCraftsmanAccessBlockWarnings:'/admin/craftsmen/access-block-warnings',getAdminFinancialCases:'/admin/financial/cases'
};
const blocked={ka:'სადემონსტრაციო რეჟიმი — მოქმედება არ შესრულებულა.',ru:'Демонстрационный режим — действие не выполнено.',en:'Preview only — no action performed.'}[language];
export function demoBlocked():never {document.dispatchEvent(new Event('cabinet-demo-blocked'));throw new Error(blocked);}
async function request(path:string,options:RequestInit={}) {
 if(options.method&&options.method.toUpperCase()!=='GET'){
   if(path==='/admin/staff-chat/presence')return undefined; // local no-op, never publishes
   demoBlocked();
 }
 const key=path.split('?')[0];
 if(!Object.hasOwn(sampleReads,key))throw new Error(blocked);
 return structuredClone(sampleReads[key]);
}
// No fallback to fetch, storage, login, or the real client, including unknown methods.
export const api=new Proxy({request,getLanguage:()=>language},{
 get(target,prop){
   if(typeof prop!=='string')return undefined;
   if(Object.hasOwn(target,prop))return Reflect.get(target,prop);
   if(Object.hasOwn(methods,prop))return ()=>request(methods[prop]);
   return async()=>demoBlocked();
 }
}) as unknown as typeof import('../api.js').api;
