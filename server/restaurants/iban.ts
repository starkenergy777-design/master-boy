// Georgian IBAN has 22 characters: GE, check digits, two-letter bank code,
// sixteen account digits (National Bank of Georgia). Check syntax and MOD-97;
// this does not establish whether the account exists or belongs to the user.
export function normalizedRestaurantIban(input:unknown):string|null {
  if(typeof input!=='string'||input.length>64)return null;
  const iban=input.toUpperCase().replace(/\s/g,'');
  if(!/^GE[0-9]{2}[A-Z]{2}[0-9]{16}$/.test(iban))return null;
  let remainder=0;
  for(const ch of iban.slice(4)+iban.slice(0,4)){
    const digits=ch>='A'&&ch<='Z'?String(ch.charCodeAt(0)-55):ch;
    for(const digit of digits)remainder=(remainder*10+Number(digit))%97;
  }
  return remainder===1?iban:null;
}
