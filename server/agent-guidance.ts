import {rentalAgentContext} from './rental-agent-context.js';
import {rentalIntent} from './rental-agent-policy.js';
import {readRegistrationTariffs} from './registration-tariffs.js';
import {highlightFees} from './jarvis-prices.js';
import {ADDITIONAL_PROFESSION_PRICE_MINOR,ADDITIONAL_PROFESSION_DAYS} from './additional-professions.js';
import {db} from './db.js';
import {storage} from './storage.js';
import {activeTop15Offer} from './top15-offers.js';
import {publicJarvisCatalog} from './public-jarvis.js';
import {agentSecrets} from './agent-context.js';
import {redactAgentText} from './agent-rules.js';
import type {Language,User} from './types.js';
import {restaurantAgentContext} from './restaurant-agent-context.js';
import {referralSchema} from './referrals.js';
import {REFERRAL_TERMS} from './referral-types.js';

// Product knowledge is shared by every chat. Restaurant records default to
// PUBLIC; private restaurant projections require an explicit verified actor.
export async function registrationGuidance(lang:Language,actor:User|null=null,request='') {
  let offer:Awaited<ReturnType<typeof activeTop15Offer>>=null;
  let promotionState:'CONFIRMED'|'NONE'|'UNKNOWN'='NONE';
  try{offer=await storage.readTop15OfferData(sql=>activeTop15Offer(sql),null);promotionState=offer?'CONFIRMED':'NONE';}
  catch{promotionState='UNKNOWN';}

  let smsVerification:'ENABLED'|'DISABLED'|'UNKNOWN'='UNKNOWN';
  try{smsVerification=(await storage.loadRegistrationSmsSettings()).enabled?'ENABLED':'DISABLED';}catch{/* Do not guess when settings cannot be read. */}
  let referrals:unknown={state:'UNKNOWN'};
  try{referrals=await storage.readTop15OfferData(async sql=>{
    if(!await referralSchema(sql))return {state:'OFF'};
    const c=(await sql.query("SELECT * FROM public.referral_campaigns WHERE status='ACTIVE' AND starts_at<=now() AND ends_at>now() LIMIT 1")).rows[0];
    if(c?.program==='SIMPLE_V1')return {state:'ACTIVE',termsVersion:'master-boy-referrals-simple-v1',scopes:c.scopes,rules:'Only active primary TOP15 members can invite; new code registrations stop as soon as the inviter TOP15 timer expires, including previously copied links; maintain 14 concurrent randomly selected eligible invitation holders (or all eligible if fewer than 14), not a lifetime limit. Expired or ineligible holders are replaced randomly by the existing minute worker. Previously accepted referrals and their discounts survive replacement. The superadmin TOP15 cards identify current holders. One 30-day reward per inviter remains exact-once. Three NEW referred craftsmen with first qualifying live paid primary 30-day TOP15 activations earn one 30-day timer extension after the existing 7-day payment/dispute/identity review. Referral code is optional and immutable at registration. First eligible TOP15 purchase pays exactly 70% of the CURRENT city/profession tariff maintained by SUPER_ADMIN (10 GEL becomes 7 GEL); no separate campaign price, fee assumptions or financial input fields. No discount stacking, no restaurant or additional-profession discounts. Pausing stops new attribution, not accepted discounts, active memberships or earned rewards. Extension preserves paid refund periods and the primary 180-day timer; the listing must cover the full extension. No slot or customer order guarantee. No individual identities, bank details or private data are public.'};
    return c?{state:'ACTIVE',termsVersion:REFERRAL_TERMS,registerUntil:c.ends_at,scopes:c.scopes,
      rules:'One pilot reward: 3 NEW referred craftsmen with first qualifying ordinary PAID primary 30-day TOP15 activation earn the inviter 30 bonus days, after at least 7 days of checks. Earlier free TOP15 does not exclude the first later paid activation. Invitees must activate within 180 days of registration. Price bands and funded eligibility are server-checked; not every tariff qualifies. Referral code is optional, supplied at first registration only in either form. It gives the invitee no discount or guaranteed slot. Primary listing must cover the full bonus term; no free 180-day listing reset. Expired TOP15 needs the next ordinary paid activation with capacity, then bonus redemption. Bonus expires 180 days after issue, primary category only; never restaurants or additional professions. Never invent codes, change attribution, mark payments successful, redeem rewards or bypass capacity from chat. The logged-in craftsman cabinet shows their own verified progress; no other participant private data is public.'}:{state:'OFF'};
  },{state:'OFF'});
    // Keep the optional extension fail-closed even if a storage adapter returns
    // an unexpected record: never pass arbitrary promotion/config data to AI.
    const checked=referrals as any;
    if(!checked||!['OFF','ACTIVE'].includes(checked.state)||checked.state==='ACTIVE'&&checked.termsVersion!==REFERRAL_TERMS&&checked.termsVersion!=='master-boy-referrals-simple-v1')referrals={state:'UNKNOWN'};
  }catch{/* Unknown is not permission to advertise an offer. */}

  // Do not advertise the default as a specific quote when scoped tariffs exist.
  const scopedTariffs = await storage.readTop15OfferData(readRegistrationTariffs,null)
    .then(config=>config ? !config.tariffs || Object.keys(config.tariffs).length>0 : process.env.NODE_ENV==='production',()=>true);
  return {
    checkedAt:new Date().toISOString(),
    referrals,
    optionalHighlightGELMinor:await highlightFees(),
    restaurants:await restaurantAgentContext(actor,request),
    holidayRentals:await rentalAgentContext(actor,request,lang),
    catalog:publicJarvisCatalog({cities:db.cities,professions:db.professions,prices:[...db.top15Prices.values()]},lang),
    registration:{amountMinor:db.listingPrice.amountMinor,scopedTariffs,priceQuoteRule:scopedTariffs?'The amount is the default only. Exact registration price depends on city and profession; direct the user to the review step for a verified quote. Do not claim that registration is free or quote an exact city/profession price from the default.':undefined,currency:db.listingPrice.currency,listingDurationDays:180,passwordMinimumCharacters:12,smsVerification,
      guidedSteps:['name','phone','password and confirmation','city','profession','optional description and photo','phone visibility and working hours','SMS verification only when enabled','review current price and terms, enter IBAN if paid, then confirm or open the bank checkout'],
      guidedEligibility:'Jarvis-guided registration supports the current zero-price and paid registration tariffs. For paid registration the final step requires an IBAN and agreement to the financial terms, then uses the same secure BOG hosted checkout as the standard form; no account activates before verified payment. Only a zero-price guided registration may automatically activate a matching free TOP 15 offer with explicit consent and server-confirmed eligibility/capacity; no place is guaranteed. The help chat answers questions but never submits, reserves or pays.',
      steps:[
        'On the home page choose Craftsman registration. Choose the standard form or Register with Jarvis. Both are available on mobile and desktop; the help chat is separate from registration submission.',
        'Step 1: own name or an available suggested nickname (rechecked on save), phone, password (at least 12 characters for a new account), city and profession. No IBAN is required for free registration; paid registration requires it in the final payment step. Description and one photo link are optional. Enter credentials only in the form, never in chat.',
        'Step 2: review phone visibility and displayed working hours. Next advances; Back returns without completing registration.',
        'Step 3: review the current registration price. At zero choose Free registration and activation; no bank payment is made. At a positive price enter a Georgian IBAN, accept the displayed financial terms and use the bank checkout; activation follows bank confirmation. If smsVerification is ENABLED, complete SMS verification in the dedicated form, never in chat. If DISABLED no SMS is needed; if UNKNOWN do not guess.',
        'After activation the craftsman cabinet opens. TOP 15 is optional: open its purchase card, check the current quote and available places, reserve and follow the confirmation or bank checkout shown. A zero-price offer activates without charging; chat cannot register, reserve or pay for you.',
      ]},
    promotionState,
    top15Promotion:offer?{status:offer.status,cityId:offer.cityId,professionId:offer.professionId,amountMinor:offer.amountMinor,currency:offer.currency,durationMonths:offer.durationMonths,
      activationBudgetAvailable:Math.max(0,offer.limit-offer.used-offer.pending),
      conditions:['Only matching city/profession scopes (null means all).','Active standard listing must cover the FULL TOP 15 offer term. Renew under the existing listing rules if necessary.','No already active TOP 15 membership; one participation per account under the offer rules.','The offer activation budget AND the separate 15-place category capacity must both allow activation. Pending claims can change availability. Only the cabinet quote/reservation confirms personal eligibility; do not promise a place.']}:null,
    additionalProfessions:{amountMinor:ADDITIONAL_PROFESSION_PRICE_MINOR,currency:'GEL',durationDays:ADDITIONAL_PROFESSION_DAYS,activation:'Registered craftsmen can use Add a profession in their cabinet. Requires IBAN and verified bank payment. Keeps the primary profession. Additional-profession TOP 15 is purchased separately at the ordinary paid tariff under existing capacity/arbitration rules; no promotions apply to either purchase.'},
    banking:{requiredField:'Bank account / IBAN for paid registration, a paid TOP 15 place or an additional profession, not for free registration; this is not a payment card number or card binding.',
      purpose:'The craftsman bank account / IBAN is provided for paid registration, reserving a TOP 15 place and the subsequent payment process if the craftsman wins the TOP 15 purchase. The same private IBAN field is also required for a bank-paid additional profession; an account from any Georgian bank is accepted. Clients cannot view this account number and it is not used for settlements between clients and craftsmen. Never claim that providing an IBAN alone authorizes a debit.',
      payment:'For paid services the existing checkout redirects to the bank payment page. Card details are entered there, not in chat. This registration flow does not require saved-card binding or enable recurring card charges.',
      safety:'Never ask for a password, card number, CVV, PIN or OTP in chat. IBAN is not a card credential, but still enter it only in the paid registration, TOP 15 or additional-profession purchase form. Check the bank address and amount before confirming. Explain these safeguards without claiming zero risk or guaranteed safety.'},
  };
}

export {registrationHelpInstructions} from './agent-help-policy.js';

// Exact product FAQs do not need a language-model call. Open-ended questions
// still go to the configured AI. This also keeps critical financial guidance
// available when that provider temporarily returns 503.
export function publicRegistrationAnswer(message:string,lang:Language,value:unknown):string|null {
  const text=message.toLowerCase();
  // The craftsman-only deterministic FAQ must not answer restaurant questions.
  if(rentalIntent(text)||/რესტორ|საცხობ|restaurant|baker|ресторан|пекар/i.test(text))return null;
  const bank=/(?:საბანკო|ბანკის\s+ანგარიშ|ბარათ|იბან|iban|банковск|карт|card|bank account)/i.test(text)&&/(?:რეგისტრ|მიბმ|რატომ|აუცილებელ|უსაფრთხო|რაში|регистрац|привяз|зачем|безопас|register|registration|link|bind|why|safe|secure)/i.test(text);
  const how=/(?:როგორ.{0,100}(?:დავრეგისტრ|რეგისტრ)|(?:как|how).{0,100}(?:зарегистр|регистрац|register|sign up)|registration steps)/i.test(text);
  if(!bank&&!how)return null;
  const guide=value as Awaited<ReturnType<typeof registrationGuidance>>|undefined;
  const registration=guide?.registration;
  if(!registration||!Number.isSafeInteger(registration.amountMinor)||registration.amountMinor<0||registration.currency!=='GEL')return null;
  const banking={ka:'უფასო რეგისტრაციისთვის IBAN საჭირო არ არის; ფასიან რეგისტრაციაში IBAN სავალდებულოა ბოლო ეტაპზე. საქართველოში არსებული ნებისმიერი ბანკის ანგარიშის ნომერი შეგიძლიათ შეიყვანოთ ფასიანი დამატებითი პროფესიის შესაძენად, აგრეთვე TOP 15 ადგილის დასაჯავშნად და, ადგილის შესყიდვაში გამარჯვების შემთხვევაში, შემდგომი გადახდის პროცესისთვის. კლიენტები ხელოსნის საბანკო ანგარიშის ნომერს ვერ ხედავენ და ეს ანგარიში მათთან ანგარიშსწორებისთვის არ გამოიყენება. ეს ბარათის მიბმა არ არის. უფასო რეგისტრაციისას საბარათე გადახდა არ სრულდება. ფასიან მომსახურებაზე გადახდა ბანკის გვერდზე დასტურდება; ამ პროცესში ბარათის დამახსოვრება და პერიოდული ავტომატური ჩამოჭრა არ ირთვება. პაროლი, ბარათის ნომერი, CVV, PIN ან ერთჯერადი კოდი ჩატში არ დაწეროთ. IBAN შეიყვანეთ მხოლოდ შესაბამის ფორმაში; გადახდამდე გადაამოწმეთ ბანკის მისამართი და თანხა. ეს ზომები რისკს ამცირებს, თუმცა აბსოლუტური უსაფრთხოების გარანტია არ არსებობს.',ru:'Для бесплатной регистрации IBAN не нужен; при платной регистрации он обязателен на последнем шаге. Счёт любого банка Грузии можно указать для покупки платной дополнительной профессии, а также для бронирования места TOP 15 и последующего процесса оплаты, если мастер выигрывает покупку места. Клиенты не видят номер банковского счёта мастера; он не используется для расчётов с клиентами. Это не привязка карты. При бесплатной регистрации оплаты картой нет. Платные услуги подтверждаются на странице банка; этот процесс не включает сохранение карты и регулярные автоматические списания. Не отправляйте в чат пароль, номер карты, CVV, PIN или одноразовый код. Вводите IBAN только в соответствующей форме; перед оплатой проверьте адрес банка и сумму. Эти меры снижают риск, но не гарантируют абсолютную безопасность.',en:'Free registration does not require an IBAN; paid registration requires it at the final step. The craftsman can provide an account number (IBAN) from any Georgian bank to buy a paid additional profession or to reserve a TOP 15 place and for the subsequent payment process if they win the place purchase. Clients cannot see the craftsman’s bank account number, and it is not used for settlements with clients. This is not card binding. Free registration does not make a card payment. Paid services are confirmed on the bank payment page; this flow does not enable saved-card binding or recurring automatic charges. Never send passwords, card numbers, CVV, PIN or one-time codes in chat. Enter the IBAN only in the appropriate form; check the bank address and amount before paying. These safeguards reduce risk but cannot guarantee absolute safety.'}[lang];
  if(!how)return banking;
  const amount=(registration.amountMinor/100).toFixed(2);
  const price=registration.scopedTariffs?{ka:'ზუსტი ფასი ქალაქსა და პროფესიაზეა დამოკიდებული და რეგისტრაციის ბოლო ნაბიჯზე გამოჩნდება.',ru:'Точная цена зависит от города и профессии и появится на последнем шаге регистрации.',en:'The exact price depends on your city and profession and is shown on the final registration step.'}[lang]:{ka:registration.amountMinor===0?'ამჟამად რეგისტრაცია უფასოა — 0 ლარი; საბარათე გადახდა არ სრულდება.':`მიმდინარე რეგისტრაციის ფასი: ${amount} ლარი. გადახდამდე გაეცანით პირობებს და დაადასტურეთ გადახდა ბანკის გვერდზე.`,ru:registration.amountMinor===0?'Сейчас регистрация бесплатная — 0 GEL; оплаты картой нет.':`Текущая цена регистрации: ${amount} GEL. Перед оплатой прочитайте условия и подтвердите платёж на странице банка.`,en:registration.amountMinor===0?'Registration is currently free — 0 GEL; no card payment is made.':`The current registration price is ${amount} GEL. Read the terms and confirm payment on the bank page.`}[lang];
  const offer=guide.top15Promotion;
  const scope=offer?[offer.cityId?db.cities.find(c=>c.id===offer.cityId)?.name[lang]:null,offer.professionId?db.professions.find(p=>p.id===offer.professionId)?.name[lang]:null].filter(Boolean).join(' / '):'';
  const offerText=offer&&offer.activationBudgetAvailable>0?{ka:`TOP 15-ის მოქმედი აქცია${scope?` (${scope})`:''}: ${(offer.amountMinor/100).toFixed(2)} ლარი, ${offer.durationMonths} კალენდარული თვე.`,ru:`Действующая акция TOP 15${scope?` (${scope})`:''}: ${(offer.amountMinor/100).toFixed(2)} GEL на ${offer.durationMonths} календарных месяца.`,en:`Current TOP 15 offer${scope?` (${scope})`:''}: ${(offer.amountMinor/100).toFixed(2)} GEL for ${offer.durationMonths} calendar months.`}[lang]:{ka:guide.promotionState==='UNKNOWN'?'აქციის მიმდინარე სტატუსი ვერ გადავამოწმე.':'ხელმისაწვდომი აქცია ამჟამად არ დასტურდება.',ru:guide.promotionState==='UNKNOWN'?'Не удалось проверить текущий статус акции.':'Доступная акция сейчас не подтверждена.',en:guide.promotionState==='UNKNOWN'?'The current offer status could not be checked.':'An available promotion is not currently confirmed.'}[lang];
  const sms={ka:registration.smsVerification==='ENABLED'?'დაადასტურეთ ტელეფონი SMS-ის კოდით მხოლოდ შესაბამის ფორმაში.':registration.smsVerification==='DISABLED'?'ამჟამად SMS-დადასტურება გამორთულია.':'SMS-დადასტურების მდგომარეობა ვერ გადავამოწმე; მიჰყევით ფორმას.',ru:registration.smsVerification==='ENABLED'?'Подтвердите телефон кодом SMS только в специальном поле формы.':registration.smsVerification==='DISABLED'?'Сейчас подтверждение SMS отключено.':'Статус SMS не удалось проверить; следуйте форме.',en:registration.smsVerification==='ENABLED'?'Verify your phone using the SMS code only in the dedicated form.':registration.smsVerification==='DISABLED'?'SMS verification is currently disabled.':'SMS verification status could not be checked; follow the form.'}[lang];
  return {ka:`რეგისტრაცია ასე გაიარეთ:\n1. მთავარ გვერდზე დააჭირეთ „ხელოსნის რეგისტრაცია“; აირჩიეთ ჩვეულებრივი ფორმა ან ჯარვისით რეგისტრაცია.\n2. შეავსეთ სახელი, ტელეფონი, მინიმუმ 12-სიმბოლოიანი პაროლი, ქალაქი და პროფესია. უფასო რეგისტრაციისთვის IBAN არ გჭირდებათ; ფასიანისთვის ბოლო ეტაპზე შეიყვანეთ. აღწერა და ერთი ფოტო სურვილისამებრ დაამატეთ. პაროლი მხოლოდ ფორმაში ჩაწერეთ.\n3. „შემდეგი“ — გადაამოწმეთ ტელეფონის ხილვადობა და სამუშაო საათები.\n4. ${sms} ბოლო ნაბიჯზე გადაამოწმეთ ფასი და დაასრულეთ რეგისტრაცია. ${price} განცხადების ვადაა 180 დღე.\n${offerText} TOP 15 არჩევითია. ადგილსა და პირად ფასს კაბინეტი ადასტურებს; აქციისთვის საჭიროა შესაბამის კატეგორიაში თავისუფალი ადგილი და აქტიური განცხადება, რომელიც TOP 15-ის სრულ ვადას ფარავს. აქციით სარგებლობა ერთ ანგარიშზე ერთხელაა შესაძლებელი.\n${bank?banking:'IBAN ანგარიშის ნომერია და ბარათის მიბმას არ ნიშნავს. გსურთ, პირველი ნაბიჯიდან დაგეხმაროთ?'}`,ru:`Как зарегистрироваться:\n1. На главной нажмите «Регистрация мастера»; выберите обычную форму или регистрацию с Jarvis.\n2. Укажите имя, телефон, пароль минимум из 12 символов, город и профессию. Для бесплатной регистрации IBAN не нужен; для платной укажите его на последнем шаге. Описание и одна фотография необязательны. Пароль вводите только в форме.\n3. Нажмите «Далее», проверьте видимость телефона и рабочие часы.\n4. ${sms} На последнем шаге проверьте цену и завершите регистрацию. ${price} Срок объявления — 180 дней.\n${offerText} TOP 15 необязателен. Место и личную цену подтверждает кабинет; для акции нужны свободное место в категории и активное объявление на полный срок TOP 15. Участие в акции возможно один раз на аккаунт.\n${bank?banking:'IBAN — номер счёта, а не привязка карты. Помочь с первым шагом?'}`,en:`Registration steps:\n1. On the home page choose Craftsman registration, then the standard form or Register with Jarvis.\n2. Enter your name, phone, password of at least 12 characters, city and profession. Free registration does not require an IBAN; paid registration requires it at the final step. A description and one photo are optional. Enter the password only in the form.\n3. Choose Next and review phone visibility and working hours.\n4. ${sms} Check the current price and complete registration. ${price} The listing term is 180 days.\n${offerText} TOP 15 is optional. Your cabinet confirms your price and place; the offer needs category capacity and an active listing covering the FULL TOP 15 term. The offer is limited to one participation per account.\n${bank?banking:'IBAN is an account number, not card binding. Would you like help with the first step?'}`}[lang];
}

// The model selects a catalog pair, never supplies contact information. Recheck
// current visibility at response time; no contacts are sent to the AI provider.
export function publicCraftsmanSearchReply(raw:string,lang:Language,include: (craftsman: import('./types.js').Craftsman) => boolean = () => true):string|null {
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
    const c=db.craftsmen.get(membership.craftsmanId),listing=c&&db.getProfessionListing(c,membership.professionId);
    if(!c||!include(c)||ids.has(c.id)||!['ACTIVE','EXPIRED'].includes(c.status)||db.users.get(c.userId)?.status!=='ACTIVE'||!listing||listing.status!=='ACTIVE'||!listing.expiresAt||Date.parse(listing.expiresAt)<=Date.now()||!c.phoneVisible)continue;
    const pub=db.toPublicCraftsman(c,lang);
    if(!pub.phone||!/^\+?[0-9 ()-]{8,24}$/.test(pub.phone))continue;
    const name=redactAgentText(pub.name,secrets).replace(/[\r\n\u0000-\u001f]/g,' ').slice(0,120);
    contacts.push(`${contacts.length+1}. ${name} — ${pub.phone}`);ids.add(c.id);
  }
  return contacts.length?`${t.title} · ${city.name[lang]} · ${profession.name[lang]}\n${contacts.slice(0,5).join('\n')}\n${t.note}`:t.none;
}
