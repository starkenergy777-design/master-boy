import {redactAgentText} from './agent-rules.js';

// This applies only at the provider boundary. Local admin views and typed
// server lookups continue to use the original, authorized records.
const fields = new Set([
  'phone','phonenumber','phonee164','ownerphone','accountphone','merchantphone','contactphone','userphone','craftsmanphone',
  'bankaccount','bankaccounts','iban','bankpaymentid','bankid','taxnumber','identificationcode',
  'recipient','recipientaccount','email','contactemail','merchantemail','address','merchantaddress','latitude','longitude','lat','lng','ip','ipaddress',
  'password','passwordhash','token','sessiontoken','privatekey','apikey','secretkey','webhooksecret','signature','authorization','proof',
  'registrationdrafts','pendingregistration','supportmessages','content','reason','reviewreason','photos','description',
]);

// Exact internal UUIDs in known identifier fields can coincidentally match
// the broad international IBAN pattern. Never exempt arbitrary free text,
// private fields or values which match a known provider secret.
const technicalUuidFields = new Set([
  'id','userid','owneruserid','restaurantid','craftsmanid','cityid','professionid',
  'lastpaymentid','actorid','targetid','listingid','businessid',
]);
const technicalUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function providerText(text:string,secrets:readonly string[]=[]):string {
  return redactAgentText(text,secrets)
    .replace(/(?<![\p{L}\d])(?:\+?995[ .()-]*)?5(?:[ .()-]*\d){8}(?!\d)/gu,'[private phone]')
    .replace(/(?<![\p{L}\d])\+[1-9](?:[ .()-]*\d){7,14}(?!\d)/gu,'[private phone]')
    .replace(/\bGE\d{2}(?:[ -]?[A-Z0-9]){18}\b/gi,'[private account]')
    .replace(/\b[A-Z]{2}\d{2}(?:[ -]?[A-Z0-9]){11,30}\b/gi,'[private account]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[private email]');
}

export function providerInput(input:string,secrets:readonly string[]=[]):string {
  const scrub=(value:unknown,key=''):unknown=>{
    if(typeof value==='string'){
      if(technicalUuidFields.has(key)&&technicalUuid.test(value)&&redactAgentText(value,secrets)===value)return value;
      return providerText(value,secrets);
    }
    if(Array.isArray(value))return value.map(item=>scrub(item));
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value)
      .filter(([key])=>!fields.has(key.toLowerCase().replace(/[^a-z0-9]/g,'')))
      .map(([key,item])=>[key,scrub(item,key.toLowerCase().replace(/[^a-z0-9]/g,''))]));
    return value;
  };
  let parsed:unknown;
  try{parsed=JSON.parse(input);}catch{return providerText(input,secrets);}
  return JSON.stringify(scrub(parsed));
}
