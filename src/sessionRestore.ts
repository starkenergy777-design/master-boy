/** Only the authenticated API's authoritative rejection invalidates the browser marker.
 * A network failure, maintenance response, or unrelated proxy denial is not a logout. */
export function isRejectedSession(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const {status,code}=error as {status?:number;code?:string};
  return (status===401 && ['UNAUTHORIZED','SESSION_EXPIRED','INVALID_TOKEN','USER_NOT_FOUND','USER_DELETED'].includes(code??''))
    || (status===403 && ['USER_BLOCKED','ACCESS_RESTRICTED','AD_PARTNER_ACCESS_EXPIRED'].includes(code??''));
}
