// Never store raw responses, errors, provider payloads or user-supplied strings.
export type WorldStage='none'|'generation'|'moderation'|'media'|'media_review'|'publish';
export type WorldOutcome='not_recorded'|'topic_changed'|'published'|'agent_pass'|'invalid_candidate'|'duplicate'|'moderation_block'|'moderation_invalid'|'provider_timeout'|'provider_rate_limit'|'provider_safety'|'provider_output_limit'|'provider_no_text'|'provider_finish_reason'|'provider_error'|'media_invalid'|'lease_cancelled'|'internal_error';
type ProviderOutcome=Extract<WorldOutcome,`provider_${string}`|'lease_cancelled'>;
export class WorldRequestError extends Error{
 constructor(readonly outcome:ProviderOutcome){super(outcome);this.name='WorldRequestError';}
}
export function classifyProviderError(error:unknown,signal:AbortSignal):ProviderOutcome{
 if(error instanceof WorldRequestError)return error.outcome;
 if(signal.aborted)return 'lease_cancelled';
 const e=error&&typeof error==='object'?error as {name?:unknown;status?:unknown;code?:unknown}:{};
 if(e.name==='TimeoutError'||e.status===408||e.status===504||e.code==='ETIMEDOUT')return 'provider_timeout';
 if(e.status===429||e.code===429||e.code==='RESOURCE_EXHAUSTED')return 'provider_rate_limit';
 return 'provider_error';
}
export function classifyFinishReason(reason:unknown):ProviderOutcome{
 if(reason==='MAX_TOKENS')return 'provider_output_limit';
 if(['SAFETY','RECITATION','BLOCKLIST','PROHIBITED_CONTENT','SPII','IMAGE_SAFETY','IMAGE_PROHIBITED_CONTENT'].includes(String(reason)))return 'provider_safety';
 return 'provider_finish_reason';
}
