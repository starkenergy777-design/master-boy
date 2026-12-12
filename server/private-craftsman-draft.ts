// Drafts are resumable profile inputs, not authentication or payment data.
export function publicDraftFields(value: unknown): Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const data=value as Record<string,unknown>;
  const result:Record<string,unknown>={};
  const max={name:120,phone:64,description:2000,cityId:128,professionId:128,photoUrl:2048} as const;
  for(const key of Object.keys(max) as (keyof typeof max)[]) {
    const field=data[key];
    if(typeof field==='string'&&field.length<=max[key])result[key]=field;
  }
  if(typeof data.phoneVisible==='boolean')result.phoneVisible=data.phoneVisible;
  if(data.workingHours&&typeof data.workingHours==='object'&&!Array.isArray(data.workingHours)){
    const hours=data.workingHours as Record<string,unknown>;
    result.workingHours=Object.fromEntries(['monday','tuesday','wednesday','thursday','friday','saturday','sunday']
      .filter(key=>hours[key]===null||typeof hours[key]==='string'&&/^\d{2}:\d{2}-\d{2}:\d{2}$/.test(hours[key] as string))
      .map(key=>[key,hours[key]]));
  }
  return result;
}
