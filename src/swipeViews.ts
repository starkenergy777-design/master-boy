// History snapshots may describe an unmounted view. Do not infer whether that
// destination contains a form from the currently rendered DOM.
type SwipeView = {
  view: {screen: string};
  trail: {screen: string}[];
  localStep?: {transient?: boolean};
  localViews?: Record<string, unknown>;
};
const publicScreens = new Set(['main', 'restaurants', 'events', 'results', 'detail', 'platform-info', 'financial-terms', 'tools']);
const localKeys: Record<string, readonly string[]> = {
  main: ['home-profession-directory', 'home-craftsman-category'],
  restaurants: ['restaurant-dishes'],
  results: ['show-other-craftsmen'],
  'platform-info': ['platform-terms-topic'],
  tools: ['public-tools-tab'],
  dashboard: [],
  admin: ['admin-tab', 'restaurant-management-section', 'staff-cabinet-preview'],
  superadmin: ['superadmin-panel', 'superadmin-create-admin', 'admin-tab', 'restaurant-management-section', 'staff-cabinet-preview'],
  'restaurant-cabinet': ['restaurant-owner-tab'],
};
const protectedPrevious = new Set(['login', 'wizard', 'restaurant-registration', 'restaurant-login', 'top15']);
const safeAdminTabs = ['menu', 'analytics', 'craftsmen', 'top15', 'reports', 'restaurants'];
const safeSuperAdminPanels = ['administrators', 'admins', 'growth-analytics', 'restaurants'];
const safeRestaurantAdminPanels = ['venues', 'stats'];

export function canSwipeView(entry: SwipeView, roles: readonly string[]) {
  const screen = entry.view.screen;
  const local = entry.localViews ?? {};
  if (entry.localStep?.transient) return false;
  if (Object.entries(local).some(([key, value]) => value !== null && value !== false && value !== undefined &&
      !localKeys[screen]?.includes(key))) return false;
  if (screen === 'tools' && local['public-tools-tab'] != null && local['public-tools-tab'] !== 'weather') return false;
  if (screen === 'financial-terms' && protectedPrevious.has(entry.trail.at(-1)?.screen ?? '')) return false;
  if (publicScreens.has(screen)) return true;
  if (screen === 'dashboard') return roles.includes('CRAFTSMAN');
  if (screen === 'restaurant-cabinet') return roles.includes('RESTAURANT_OWNER') && local['restaurant-owner-tab'] === 'menu';
  if (screen !== 'admin' && screen !== 'superadmin') return false;
  const superAdmin = roles.includes('SUPER_ADMIN');
  if (!superAdmin && (screen === 'superadmin' || !roles.includes('ADMIN'))) return false;
  const adminTab = local['admin-tab'];
  const superAdminPanel = local['superadmin-panel'];
  const restaurantPanel = local['restaurant-management-section'];
  return !local['superadmin-create-admin'] &&
    (local['staff-cabinet-preview'] == null || local['staff-cabinet-preview'] === 'menu') &&
    (adminTab == null || safeAdminTabs.includes(String(adminTab))) &&
    (superAdminPanel == null || safeSuperAdminPanels.includes(String(superAdminPanel))) &&
    (restaurantPanel == null || safeRestaurantAdminPanels.includes(String(restaurantPanel)));
}
