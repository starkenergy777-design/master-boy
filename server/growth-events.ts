// Only fixed labels are accepted. Never include free text, account/contact data or URLs.
export const growthEvents = [
 'visit','source','device','craft_search','craft_empty','craft_search_error','craft_profile','craft_call','craft_message',
 'restaurant_search','restaurant_empty','restaurant_search_error','restaurant_menu','restaurant_call','restaurant_directions',
 'craft_standard_step','craft_guided_step','restaurant_registration_step',
 'craft_registration_submit','craft_standard_submit','craft_guided_submit','craft_registration_checkout','craft_registration_error','craft_registration_success',
 'restaurant_registration_submit','restaurant_registration_error','restaurant_registration_success',
 'craft_top15_submit','restaurant_top15_submit','craft_color_submit','restaurant_color_submit','jarvis_open',
 'restaurant_registration_checkout',
 'apartment_search','apartment_empty','apartment_search_error','apartment_call','apartment_directions','apartment_registration_step',
 'apartment_registration_submit','apartment_registration_success','apartment_registration_error','apartment_registration_purchase','apartment_top15_submit','apartment_color_submit',
 'holiday_home_search','holiday_home_empty','holiday_home_search_error','holiday_home_call','holiday_home_directions','holiday_home_registration_step',
 'holiday_home_registration_submit','holiday_home_registration_success','holiday_home_registration_error','holiday_home_registration_purchase','holiday_home_top15_submit','holiday_home_color_submit',
] as const;
export type GrowthEvent=typeof growthEvents[number];
export const growthSources=['direct','google','facebook','instagram','tiktok','referral','other'] as const;
export const growthDevices=['mobile','desktop'] as const;
export const growthSteps:Partial<Record<GrowthEvent,number>>={craft_standard_step:3,craft_guided_step:9,restaurant_registration_step:3,apartment_registration_step:3,holiday_home_registration_step:3};
export const growthSearchEvents=new Set<GrowthEvent>(['craft_search','craft_empty','craft_search_error','restaurant_search','restaurant_empty','restaurant_search_error','craft_profile','craft_call','craft_message','restaurant_menu','restaurant_call','restaurant_directions','apartment_search','apartment_empty','apartment_search_error','apartment_call','apartment_directions','holiday_home_search','holiday_home_empty','holiday_home_search_error','holiday_home_call','holiday_home_directions']);
