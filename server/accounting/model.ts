import crypto from 'node:crypto';
export const RS_URL='https://eservices.rs.ge/Login.aspx?redirect_url=http://eservices.rs.ge/Login.aspx';
export const MAX_MINOR=1_000_000_000;
export const PERIOD=/^20\d{2}-(0[1-9]|1[0-2])$/;
export const EXPENSES=['RENDER','SUPABASE','GEMINI','SMS','BANK_FEES','ADVERTISING','PAYROLL','TAX','OTHER'] as const;
export class AccountingError extends Error{constructor(public code:string,public status=400){super(code)}}
export function periodValue(value:unknown):string{if(typeof value!=='string'||!PERIOD.test(value))throw new AccountingError('INVALID_PERIOD');return value;}
export function minor(value:unknown,zero=false):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||value<(zero?0:1)||value>MAX_MINOR)throw new AccountingError('INVALID_AMOUNT');return value;}
export function profitShareMinor(profit:number):number{if(!Number.isSafeInteger(profit))throw new AccountingError('INVALID_AMOUNT');return profit<=0?0:Number((BigInt(profit)*20n+50n)/100n)}
export function maskedIban(value:unknown):string{if(typeof value!=='string')throw new AccountingError('INVALID_IBAN'); const iban=value.replace(/\s/g,'').toUpperCase();if(!/^GE\d{2}[A-Z]{2}\d{16}$/.test(iban))throw new AccountingError('INVALID_IBAN');let rem=0;for(const ch of iban.slice(4)+iban.slice(0,4)){for(const d of /[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch)rem=(rem*10+Number(d))%97;}if(rem!==1)throw new AccountingError('INVALID_IBAN');return iban;}
export function textValue(v:unknown,len=500):string{if(typeof v!=='string'||!v.trim()||v.length>len||/[\u0000-\u001f]/.test(v))throw new AccountingError('INVALID_TEXT');return v.trim();}
export function uuid(v:unknown):string{if(typeof v!=='string'||!/^[-a-f0-9]{36}$/i.test(v)||!/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(v))throw new AccountingError('INVALID_REQUEST_ID');return v;}
export function isAccountant(roles:readonly string[]){return roles.length===1&&roles[0]==='ACCOUNTANT';}
export function isFinanceStaff(roles:readonly string[]){return isAccountant(roles)||roles.includes('SUPER_ADMIN');}
export function encrypt(value:string,scope:string,key=process.env.ACCOUNTING_VAULT_KEY):string{
 if(!key||!/^[a-f0-9]{64}$/i.test(key))throw new AccountingError('VAULT_NOT_CONFIGURED',503);
 const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
 cipher.setAAD(Buffer.from(scope));const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
 return [iv,cipher.getAuthTag(),data].map(x=>x.toString('base64url')).join('.');
}
export function decrypt(value:string,scope:string,key=process.env.ACCOUNTING_VAULT_KEY):string{
 if(!key||!/^[a-f0-9]{64}$/i.test(key))throw new AccountingError('VAULT_NOT_CONFIGURED',503);
 const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=crypto.createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);d.setAAD(Buffer.from(scope));d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');
}
function canonical(value:any):any{if(value instanceof Date)return value.toJSON();if(Array.isArray(value))return value.map(canonical);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));return value;}
export function digest(value:unknown){return crypto.createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')}
export function netPay(gross:number,tax:number,pension:number){minor(gross,true);minor(tax,true);minor(pension,true);if(tax+pension>gross)throw new AccountingError('INVALID_DEDUCTIONS');return gross-tax-pension;}
export function periodBounds(period:string){periodValue(period);const [y,m]=period.split('-').map(Number);return {from:period+'-01',to:new Date(Date.UTC(y,m,1)).toISOString().slice(0,10)}}

export function percentageMinor(base:number,bps:number){minor(base,true);if(!Number.isInteger(bps)||bps<0||bps>10000)throw new AccountingError('INVALID_RATE');return Number((BigInt(base)*BigInt(bps)+5000n)/10000n)}
