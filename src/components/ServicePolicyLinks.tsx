import { policyPath, servicePolicies, type PolicyTopic } from '../servicePolicies.js';
import type { Language } from '../types.js';

export function ServicePolicyLinks({lang, topics = []}: {lang: Language; topics?: readonly PolicyTopic[]}) {
  const copy = servicePolicies[lang];
  return <nav aria-label={copy.links} className="flex flex-wrap gap-x-4 text-sm">
    {(['privacy', ...(topics.length ? ['payments', ...topics] as const : [])] as const).map(topic =>
      <a key={topic} href={policyPath(topic)} target="_blank" rel="noopener noreferrer" aria-label={copy[topic] + ' (' + copy.newTab + ')'}
        className="inline-flex min-h-11 items-center py-2 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-current">{copy[topic]}</a>
    )}
  </nav>;
}
