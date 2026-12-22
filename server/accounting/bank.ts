import {AccountingError,maskedIban,periodBounds} from './model.js';
const BASE='https://api.businessonline.ge/api';
const TOKEN='https://account.bog.ge/auth/realms/bog/protocol/openid-connect/token';
export type BankConfig={clientId:string;clientSecret:string;iban:string};
export function bankReadConfig():BankConfig|null{
 if(process.env.BOG_ACCOUNTING_READ_ENABLED!=='true'||!process.env.BOG_ACCOUNTING_CLIENT_ID||!process.env.BOG_ACCOUNTING_CLIENT_SECRET||!process.env.BOG_ACCOUNTING_IBAN)return null;
 return {clientId:process.env.BOG_ACCOUNTING_CLIENT_ID,clientSecret:process.env.BOG_ACCOUNTING_CLIENT_SECRET,iban:maskedIban(process.env.BOG_ACCOUNTING_IBAN)};
}
export function gelMinor(value:unknown){const v=String(value);if(!/^-?\d{1,12}(\.\d{1,2})?$/.test(v))throw new AccountingError('INVALID_BANK_AMOUNT',503);const neg=v.startsWith('-'),[whole,frac='']=v.replace(/^-/,'').split('.');const result=Number(BigInt(whole)*100n+BigInt(frac.padEnd(2,'0')))*(neg?-1:1);if(!Number.isSafeInteger(result))throw new AccountingError('INVALID_BANK_AMOUNT',503);return result;}
export async function readBank(c:BankConfig,period:string,fetcher:typeof fetch=fetch){
 const {from,to}=periodBounds(period),end=new Date(Date.parse(to+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const call=async(url:string,options:RequestInit={})=>{const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)throw new AccountingError('BANK_READ_UNAVAILABLE',503);return r.json();};
 const token=await call(TOKEN,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(c.clientId+':'+c.clientSecret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'client_credentials',client_id:c.clientId,client_secret:c.clientSecret})});
 if(typeof token.access_token!=='string')throw new AccountingError('BANK_AUTH_UNAVAILABLE',503);
 const headers={Authorization:'Bearer '+token.access_token,Accept:'application/json'};
 const iban=maskedIban(c.iban),balance=await call(BASE+'/accounts/'+iban+'/GEL',{headers});
 const page=await call(BASE+'/v2/statement/'+iban+'/GEL/'+from+'/'+end,{headers});
 const total=Number(page.totalCount??page.TotalCount),records=page.records??page.Records;
 if(!Number.isSafeInteger(total)||total<0||!Array.isArray(records)||records.length>total)throw new AccountingError('INVALID_BANK_STATEMENT',503);
 // Return only amounts, dates and non-secret identifiers; never log or pass bank data to AI.
 const aggregate=records.slice(),id=Number(page.id??page.Id);
 if(total>aggregate.length&&Number.isSafeInteger(id)&&id>0){
  for(let n=2;n<=10&&aggregate.length<total;n++){
   const next=await call(BASE+'/v2/statement/'+iban+'/GEL/'+id+'/'+n,{headers});
   const part=Array.isArray(next)?next:next.records??next.Records;
   if(!Array.isArray(part)||!part.length||aggregate.length+part.length>total)throw new AccountingError('INVALID_BANK_STATEMENT',503);
   aggregate.push(...part);
  }
 }
 const rows=aggregate.map((x:any)=>({entryId:String(x.entryId??x.EntryId??''),entryDate:String(x.entryDate??x.EntryDate??'').slice(0,10),debitMinor:gelMinor(x.entryAmountDebit??x.EntryAmountDebit??0),creditMinor:gelMinor(x.entryAmountCredit??x.EntryAmountCredit??0)}));
 const ids=new Set(rows.map(x=>x.entryId));if(ids.size!==rows.length||ids.has(''))throw new AccountingError('INVALID_BANK_STATEMENT',503);
 return {availableMinor:gelMinor(balance.AvailableBalance??balance.availableBalance),currentMinor:gelMinor(balance.CurrentBalance??balance.currentBalance),totalCount:total,rows,complete:rows.length===total,asOf:new Date().toISOString(),realTransfersEnabled:false};
}

// A bank document is prepared locally only. A separately approved, Bank-issued
// document-only credential is required before wiring any transport for submission.
export type DomesticDraftInput={uniqueId:string;sourceIban:string;beneficiaryIban:string;beneficiaryName:string;beneficiaryInn:string;bankCode:string;amountMinor:number;kind:'SALARY'|'CONTRACTOR'|'OWNER_DRAW'|'TREASURY';valueDate:string;purpose:string;treasuryCode?:string};
export function domesticDraft(input:DomesticDraftInput){
 const source=maskedIban(input.sourceIban),isTreasury=input.kind==='TREASURY';
 const beneficiary=isTreasury?input.treasuryCode:maskedIban(input.beneficiaryIban);
 if(!beneficiary||isTreasury&&!/^\d{9}$/.test(beneficiary)||!/^\d{9,11}$/.test(input.beneficiaryInn)||!/^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(input.bankCode)||!Number.isSafeInteger(input.amountMinor)||input.amountMinor<=0||input.amountMinor>1000000000||!/^[-a-f0-9]{36}$/i.test(input.uniqueId)||!/^\d{4}-\d{2}-\d{2}$/.test(input.valueDate)||!input.beneficiaryName.trim()||!input.purpose.trim()||input.purpose.length>250)throw new AccountingError('BANK_DOCUMENT_DETAILS_REQUIRED',409);
 if(!isTreasury&&source===beneficiary)throw new AccountingError('BANK_SOURCE_EQUALS_RECIPIENT',409);
 return {Nomination:input.purpose,DispatchType:input.amountMinor<=1000000?'BULK':'MT103',ValueDate:input.valueDate,IsSalary:input.kind==='SALARY',UniqueId:input.uniqueId,Amount:input.amountMinor/100,DocumentNo:input.uniqueId.replace(/-/g,'').slice(0,16),SourceAccountNumber:source+'GEL',BeneficiaryAccountNumber:beneficiary,BeneficiaryBankCode:input.bankCode,BeneficiaryInn:input.beneficiaryInn,BeneficiaryName:input.beneficiaryName,CheckInn:!isTreasury&&beneficiary.slice(4,6)==='BG',CheckUniqueId:true};
}
