// Only fixed labels are accepted. Never include free text, account/contact data or URLs.
export const growthEvents = [
 'visit','source','device','craft_search','craft_empty','craft_search_error','craft_profile','craft_call','craft_message',
 'restaurant_search','restaurant_empty','restaurant_search_error','restaurant_menu','restaurant_call','restaurant_directions',
 'craft_standard_step','craft_guided_step','restaurant_registration_step',
 'craft_registration_submit','craft_standard_submit','craft_guided_submit','craft_registration_checkout','craft_registration_error','craft_registration_success',
 'restaurant_registration_submit','restaurant_registration_error','restaurant_registration_success',
 'craft_top15_submit','restaurant_top15_submit','jarvis_open',
] as const;
export type GrowthEvent=typeof growthEvents[number];
export const growthSources=['direct','google','facebook','instagram','tiktok','referral','other'] as const;
export const growthDevices=['mobile','desktop'] as const;
export const growthSteps:Partial<Record<GrowthEvent,number>>={craft_standard_step:3,craft_guided_step:9,restaurant_registration_step:3};
export const growthSearchEvents=new Set<GrowthEvent>(['craft_search','craft_empty','craft_search_error','restaurant_search','restaurant_empty','restaurant_search_error','craft_profile','craft_call','craft_message','restaurant_menu','restaurant_call','restaurant_directions']);
