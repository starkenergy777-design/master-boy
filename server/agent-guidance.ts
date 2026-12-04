import {db} from './db.js';
import {storage} from './storage.js';
import {activeTop15Offer} from './top15-offers.js';
import {publicJarvisCatalog} from './public-jarvis.js';
import {agentSecrets} from './agent-context.js';
import {redactAgentText} from './agent-rules.js';
import type {Language} from './types.js';

// Public product knowledge is shared by every chat. No account, payment,
// reservation, bank account or staff record is serialized here.
export async function registrationGuidance(lang:Language) {
  let offer:Awaited<ReturnType<typeof activeTop15Offer>>=null;
  let promotionState:'CONFIRMED'|'NONE'|'UNKNOWN'='NONE';
  try{offer=await storage.readTop15OfferData(sql=>activeTop15Offer(sql),null);promotionState=offer?'CONFIRMED':'NONE';}
  catch{promotionState='UNKNOWN';}

  return {
    checkedAt:new Date().toISOString(),
    catalog:publicJarvisCatalog({cities:db.cities,professions:db.professions,prices:[...db.top15Prices.values()]},lang),
    registration:{amountMinor:db.listingPrice.amountMinor,currency:db.listingPrice.currency,listingDurationDays:180,
      steps:[
        'On the home page open the craftsman account panel and choose Registration. The same form works on mobile and desktop.',
        'Step 1: name, phone, password (at least 12 characters for a new account), city, profession and bank account / IBAN. Description and one photo link are optional. Enter credentials only in the form, never in chat.',
        'Step 2: review phone visibility and displayed working hours. Next advances; Back returns without completing registration.',
        'Step 3: review the current registration price. At zero choose Free registration and activation; no bank payment is made. At a positive price accept the displayed financial terms and use the bank checkout; activation follows bank confirmation. No SMS verification step is used.',
        'After activation the craftsman cabinet opens. TOP 15 is optional: open its purchase card, check the current quote and available places, reserve and follow the confirmation or bank checkout shown. A zero-price offer activates without charging; chat cannot register, reserve or pay for you.',
      ]},
    promotionState,
    top15Promotion:offer?{status:offer.status,cityId:offer.cityId,professionId:offer.professionId,amountMinor:offer.amountMinor,currency:offer.currency,durationMonths:offer.durationMonths,
      activationBudgetAvailable:Math.max(0,offer.limit-offer.used-offer.pending),
      conditions:['Only matching city/profession scopes (null means all).','Active standard listing must cover the FULL TOP 15 offer term. Renew under the existing listing rules if necessary.','No already active TOP 15 membership; one participation per account under the offer rules.','The offer activation budget AND the separate 15-place category capacity must both allow activation. Pending claims can change availability. Only the cabinet quote/reservation confirms personal eligibility; do not promise a place.']}:null,
    banking:{requiredField:'Bank account / IBAN, not a payment card number or card binding.',
      purpose:'The registration form explains that the account number enables direct transfers from clients; authorized superadministrators can also use it to identify a refund request.',
      payment:'For paid services the existing checkout redirects to the bank payment page. Card details are entered there, not in chat. This registration flow does not require saved-card binding or enable recurring card charges.',
      safety:'Never ask for a password, card number, CVV, PIN or OTP in chat. IBAN is not a card credential, but still enter it only in the registration/profile form. Check the bank address and amount before confirming. Explain these safeguards without claiming zero risk or guaranteed safety.'},
  };
}

export {registrationHelpInstructions} from './agent-help-policy.js';

// The model selects a catalog pair, never supplies contact information. Recheck
// current visibility at response time; no contacts are sent to the AI provider.
export function publicCraftsmanSearchReply(raw:string,lang:Language):string|null {
  let request:any;
  try{request=JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi,''));}catch{return null;}
  if(request?.type!=='craftsman_search')return null;
  const t={ka:{clarify:'რომელ ქალაქში და რა სამუშაოსთვის გჭირდებათ ხელოსანი?',none:'ამ ქალაქისა და პროფესიისთვის მოქმედი TOP 15 კონტაქტი საჯარო ნომრით ახლა ვერ ვიპოვე. მთავარ გვერდზე ქალაქისა და პროფესიის არჩევით ჩვეულებრივი სიაც ნახეთ.',title:'TOP 15 — საჯარო კონტაქტები',note:'სამუშაოს დეტალები, ფასი და ხელმისაწვდომობა უშუალოდ ხელოსანთან დააზუსტეთ.'},ru:{clarify:'В каком городе и какую работу нужно выполнить?',none:'Сейчас для этого города и профессии нет действующих контактов TOP 15 с открытым номером. На главной странице выберите город и профессию, чтобы посмотреть обычный список.',title:'TOP 15 — публичные контакты',note:'Уточните работу, цену и доступность непосредственно у мастера.'},en:{clarify:'Which city and what work do you need help with?',none:'I could not find current TOP 15 contacts with public phone numbers for that city and profession. Select the city and profession on the home page to view the regular list too.',title:'TOP 15 — public contacts',note:'Confirm the work, price and availability directly with the craftsman.'}}[lang];
  const city=db.cities.find(c=>c.id===request.cityId&&c.isActive),profession=db.professions.find(p=>p.id===request.professionId);
  if(!city||!profession||typeof request.workDescription!=='string'||!request.workDescription.trim()||request.workDescription.length>1000)return t.clarify;
  const epoch=Math.floor(Date.now()/1800000);
  const hash=(id:string)=>{let h=2166136261;for(const ch of `${id}:${epoch}`){h^=ch.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
  const memberships=db.getActiveTop15Memberships(city.id,profession.id).sort((a,b)=>hash(a.craftsmanId)-hash(b.craftsmanId)).slice(0,15);
  const ids=new Set<string>(),contacts:string[]=[],secrets=agentSecrets();
  for(const membership of memberships){
    const c=db.craftsmen.get(membership.craftsmanId),listing=c&&db.getCraftsmanListing(c.id);
    if(!c||ids.has(c.id)||c.status!=='ACTIVE'||db.users.get(c.userId)?.status!=='ACTIVE'||!listing||listing.status!=='ACTIVE'||!listing.expiresAt||Date.parse(listing.expiresAt)<=Date.now()||!c.phoneVisible)continue;
    const pub=db.toPublicCraftsman(c,lang);
    if(!pub.phone||!/^\+?[0-9 ()-]{8,24}$/.test(pub.phone))continue;
    const name=redactAgentText(pub.name,secrets).replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,120);
    contacts.push(`${contacts.length+1}. ${name} — ${pub.phone}`);ids.add(c.id);
  }
  return contacts.length?`${t.title} · ${city.name[lang]} · ${profession.name[lang]}\n${contacts.slice(0,5).join('\n')}\n${t.note}`:t.none;
}
