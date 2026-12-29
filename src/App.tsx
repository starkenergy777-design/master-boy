import { catalogSeo, homeSeo } from './catalogSeo.js';
import { profileSeo } from './profileSeo.js';
import {MemberPushPanel,isMemberPushRole,detachMemberPush} from './components/MemberPushPanel.js';
import { policyTopic } from './servicePolicies.js';
import {captureGrowthSource,measure,useGrowthVisit} from './growthAnalytics.js';
import {CabinetPreviewGate} from './cabinetPreview/CabinetPreviewGate.js';
import {ColorPaymentReturn,getColorReturn} from './components/CardColor.js';
import { isRejectedSession } from './sessionRestore.js';
import {forgetCraftsmanAutoSignIn,getRememberedCraftsmanCredential,rememberedCraftsman} from './craftsmanAutoSignIn.js';
import { profilePath, localizedCraftPath } from './craftSeo.js';
import {disableStaffPush, staffChatOpenedFromPush} from './staffChatPush.js';
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { AndroidFrame } from './components/AndroidFrame.js';
import { TopAppBar } from './components/TopAppBar.js';
import { Navbar, NavTab } from './components/Navbar.js';
import { MainScreen } from './screens/MainScreen.js';
import { HomeAccountPanel } from './components/HomeAccountPanel.js';
import { SearchResultsScreen } from './screens/SearchResultsScreen.js';
import { CraftsmanDetailScreen } from './screens/CraftsmanDetailScreen.js';
import { LoginScreen } from './screens/LoginScreen.js';
import { RegistrationWizard } from './screens/RegistrationWizard.js';
import { RegistrationAvailabilityGate } from './components/RegistrationAvailabilityGate.js';
import { Top15Screen } from './screens/Top15Screen.js';
import { SupportChatScreen } from './screens/SupportChatScreen.js';
import { HomeInformationPanel } from './components/HomeInformationPanel.js';
import { AdPartnerScreen } from './screens/AdPartnerScreen.js';
import { FinancialTermsScreen } from './screens/FinancialTermsScreen.js';
import { PlatformInformationScreen } from './screens/PlatformInformationScreen.js';
import { FinancialTermsGate } from './components/FinancialTermsGate.js';
import { BogPaymentReturn } from './components/BogPaymentReturn.js';
import { currentBogOrder } from './bogCheckout.js';
import { termsFor } from './financialTerms.js';
import { City, Language, User, CraftsmanPublic } from './types.js';
import { api } from './api.js';
import { useSitePresence } from './sitePresence.js';
import { useCraftsmanSitePresence } from './craftsmanSitePresence.js';
import { MobileBack, usePhoneBackEnabled } from './mobileBack.js';
import { PageRefresh } from './pageRefresh.js';
import { usePullToRefresh } from './pullToRefresh.js';
import { useMobileSwipe } from './mobileSwipe.js';
import { canSwipeView } from './swipeViews.js';

import {rememberRestaurantReturn} from './restaurants/top15Checkout.js';
import {getRestaurantAvailability} from './restaurants/catalog.js';
const EventDirectory=lazy(()=>import('./events/EventDirectory.js').then(m=>({default:m.EventDirectory})));
const EventOwnerRegistration=lazy(()=>import('./events/EventOwnerRegistration.js').then(m=>({default:m.EventOwnerRegistration})));
const EventOwnerCabinet=lazy(()=>import('./events/EventOwnerCabinet.js').then(m=>({default:m.EventOwnerCabinet})));
const EventManagementHome=lazy(()=>import('./events/EventManagementHome.js').then(m=>({default:m.EventManagementHome})));
const EventAdmin=lazy(()=>import('./events/EventAdmin.js').then(m=>({default:m.EventAdmin})));
const RestaurantSearch=lazy(()=>import('./restaurants/RestaurantSearch.js').then(m=>({default:m.RestaurantSearch})));
const RestaurantOwnerRegistration=lazy(()=>import('./restaurants/RestaurantOwnerRegistration.js').then(m=>({default:m.RestaurantOwnerRegistration})));
const RestaurantOwnerCabinet=lazy(()=>import('./restaurants/RestaurantOwnerCabinet.js').then(m=>({default:m.RestaurantOwnerCabinet})));
const RestaurantAdminPanel=lazy(()=>import('./restaurants/RestaurantAdminPanel.js').then(m=>({default:m.RestaurantAdminPanel})));
const CraftsmanDashboard = lazy(() => import('./screens/CraftsmanDashboard.js').then(module => ({default: module.CraftsmanDashboard})));
const AdminDashboard = lazy(() => import('./screens/AdminDashboard.js').then(module => ({default: module.AdminDashboard})));
const SuperAdminScreen = lazy(() => import('./screens/SuperAdminScreen.js').then(module => ({default: module.SuperAdminScreen})));
const AccountingScreen = lazy(() => import('./screens/AccountingScreen.js').then(module=>({default:module.AccountingScreen})));
const PublicToolsScreen = lazy(() => import('./screens/PublicToolsScreen.js'));

type ScreenName =
  | 'main'
  | 'restaurants'
  | 'events'
  | 'event-owner-registration'
  | 'event-owner-login'
  | 'event-owner-cabinet'
  | 'restaurant-login'
  | 'restaurant-registration'
  | 'restaurant-cabinet'
  | 'results'
  | 'detail'
  | 'login'
  | 'wizard'
  | 'dashboard'
  | 'top15'
  | 'chat'
  | 'admin'
  | 'superadmin'
  | 'accounting'
  | 'adpartner'
  | 'financial-terms'
  | 'platform-info'
  | 'tools';

interface HistoryItem {
  screen: ScreenName;
  tab: NavTab;
  cityId?: string;
  professionId?: string;
  craftsman?: CraftsmanPublic | null;
  wizardStep?: number;
}

type BrowserEntry = {
  view: HistoryItem;
  trail: HistoryItem[];
  menuOpen: boolean;
  hasPrevious: boolean;
  localViews?: Record<string, unknown>;
  localStep?: {key: string; previous: unknown; transient?: boolean};
};

// Kept in memory only, alongside existing browser snapshots.
type SwipeLink = {session: string; previous?: string; next?: string};
const swipeSession = (user: User | null) => user ? JSON.stringify([user.id, [...user.roles].sort()]) : 'visitor';

export default function App() {
  captureGrowthSource();
  useSitePresence();
  const [bogOrderId, setBogOrderId] = useState(currentBogOrder);
  const [colorReturn,setColorReturn]=useState(getColorReturn);
  const closeColorReturn=()=>{setColorReturn(null);const url=new URL(window.location.href);url.searchParams.delete("color_order");url.searchParams.delete("color_kind");window.history.replaceState(window.history.state,"",url);};
  const pendingMemberPush=useRef(new URLSearchParams(location.search).get('open')==='member-updates');
  const [publicPage] = useState(() => {
    const params=new URLSearchParams(location.search);
    if(location.pathname==='/' && params.get('search')==='1'){
      return {screen:'results',cityId:params.get('cityId')||undefined,title: {ka:'ხელოსნების ძიება',ru:'Поиск мастеров',en:'Find a tradesperson'}[api.getLanguage()]};
    }
    try { return JSON.parse(document.getElementById('mb-public-page')?.textContent || '{}'); }
    catch { return {}; }
  });
  const [lang, setLang] = useState<Language>(api.getLanguage());
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const sessionRestoreEpoch=useRef(0);
  useGrowthVisit(!!currentUser?.roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN'||r==='ACCOUNTANT'));
  useCraftsmanSitePresence(currentUser?.roles.includes('CRAFTSMAN')&&!currentUser.roles.some(r=>r==='ADMIN'||r==='SUPER_ADMIN')?currentUser.id:undefined);
  const [top15Focus, setTop15Focus] = useState(false);
  const [top15ProfessionId,setTop15ProfessionId]=useState<string|undefined>();
  const [currentTab, setCurrentTab] = useState<NavTab>('search');
  const [restaurantRegistrationReturn]=useState(()=>{
    const id=new URLSearchParams(window.location.search).get('restaurant_registration_order');
    return !!id&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
  });
  // Restore only the registration surface after reload; no form/credential data is persisted.
  const [activeScreen, setActiveScreen] = useState<ScreenName>(()=>restaurantRegistrationReturn?'restaurant-registration':window.history.state?.screen==='wizard'&&window.history.state?.mbGuidedRegistration===true?'wizard':publicPage.screen || 'main');
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const phoneBackEnabled = usePhoneBackEnabled();
  const desktopCabinetMedia = '(min-width: 1024px) and (pointer: fine), (min-width: 1024px) and (pointer: none)';
  const [wideDesktop,setWideDesktop]=useState(()=>window.matchMedia(desktopCabinetMedia).matches);
  useEffect(()=>{
    const media=window.matchMedia(desktopCabinetMedia);
    const update=()=>setWideDesktop(media.matches);
    update();media.addEventListener('change',update);
    return()=>media.removeEventListener('change',update);
  },[desktopCabinetMedia]);
  const [localViews, setLocalViews] = useState<Record<string, unknown>>({});
  const [eventsFocused,setEventsFocused]=useState(false);
  const eventsDesktopClose=useRef<(()=>void)|null>(null);
  const reportEventsFocus=useCallback((focused:boolean,close?:()=>void)=>{
    eventsDesktopClose.current=focused?(close??null):null;
    setEventsFocused(focused);
  },[]);
  const screenViewport = useRef<HTMLDivElement>(null);
  const superAdminNavigation = !!currentUser?.roles.includes('SUPER_ADMIN');
  useLayoutEffect(()=>{
    if(!superAdminNavigation || wideDesktop || (activeScreen!=='superadmin'&&activeScreen!=='admin'))return;
    if(screenViewport.current)screenViewport.current.scrollTop=0;
  },[superAdminNavigation,wideDesktop,activeScreen,localViews['superadmin-panel'],localViews['admin-tab'],localViews['event-management-view'],localViews['restaurant-management-section']]);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [refreshNotice, setRefreshNotice] = useState(false);
  useEffect(() => {
    if (!refreshNotice) return;
    const timer = window.setTimeout(() => setRefreshNotice(false), 750);
    return () => window.clearTimeout(timer);
  }, [refreshNotice, refreshVersion]);

  const [restaurantReturn]=useState(rememberRestaurantReturn);
  const restaurantReturnHandled=useRef(false);
  const [restaurantsEnabled,setRestaurantsEnabled]=useState(publicPage.screen === 'restaurants');
  const [eventsEnabled,setEventsEnabled]=useState(false);
  const [eventOwnersEnabled,setEventOwnersEnabled]=useState(false);
  const [returnEventOrder]=useState(()=>new URLSearchParams(location.search).get('event_order'));
  const eventReturnHandled=useRef(false);
  const [returnTvOrder]=useState(()=>new URLSearchParams(location.search).get('tv_order'));
  const tvReturnHandled=useRef(false);
  useEffect(()=>{
    const controller=new AbortController();
    void api.request<{enabled:boolean}>('/events/availability',{signal:controller.signal})
      .then(({enabled})=>{if(!controller.signal.aborted)setEventsEnabled(enabled===true);})
      .catch(()=>{/* On a network failure, keep the last confirmed availability. */});
    void api.request<{enabled:boolean}>('/events/owner/availability',{signal:controller.signal})
      .then(({enabled})=>{if(!controller.signal.aborted)setEventOwnersEnabled(enabled===true);})
      .catch(()=>{/* Keep last confirmed availability on a transport failure. */});
    return ()=>controller.abort();
  },[refreshVersion]);
  const [restaurantCities,setRestaurantCities]=useState<City[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    void getRestaurantAvailability(controller.signal).then(async available=>{
      if(controller.signal.aborted)return;
      if(!available.enabled){setRestaurantsEnabled(false);return;}
      const cities=await api.request<City[]>('/cities',{signal:controller.signal});
      if(!controller.signal.aborted){setRestaurantCities(cities.filter(c=>c.isActive));setRestaurantsEnabled(true);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[lang,refreshVersion]);

  // Navigation History Stack (§Universal Back Navigation)
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const browserEntryId = useRef<string | null>(null);
  // Browser entries carry only an opaque ID, not account or profile data.
  const browserEntries = useRef(new Map<string, BrowserEntry>());
  const browserBackPending = useRef(false);
  const swipeLinks = useRef(new Map<string, SwipeLink>());
  const swipePending = useRef<number | null>(null);
  const [wizardStep, setWizardStep] = useState<number>(1);

  // Contextual Data
  const [selectedCityId, setSelectedCityId] = useState<string | undefined>(publicPage.cityId);
  const [selectedProfessionId, setSelectedProfessionId] = useState<string | undefined>(publicPage.professionId);
  const [selectedCraftsman, setSelectedCraftsman] = useState<CraftsmanPublic | null>(publicPage.craftsman || null);
  const isHomeSurface = activeScreen === 'main' || activeScreen === 'login' || activeScreen === 'wizard';
  const previousEventScreen = useRef(activeScreen);
  useEffect(() => {
    const returnedHome = previousEventScreen.current === 'events' && activeScreen === 'main';
    previousEventScreen.current = activeScreen;
    if (!returnedHome) return;
    const frame = window.requestAnimationFrame(() => {
      screenViewport.current?.querySelector<HTMLElement>('[data-testid="home-events"]')?.focus({preventScroll:true});
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeScreen]);

  const homeAccountMode = activeScreen === 'login' ? 'login' : activeScreen === 'wizard' ? 'register' : null;

  useEffect(() => {
    const catalog = activeScreen === 'restaurants' || activeScreen === 'events' ? catalogSeo[activeScreen] : undefined;
    const detail = activeScreen === 'detail' && selectedCraftsman ? profileSeo(selectedCraftsman, lang) : undefined;
    const home = publicPage.screen === 'main' ? {title: publicPage.title, desc: publicPage.description} : homeSeo(restaurantsEnabled, eventsEnabled);
    const basePublicPath = activeScreen === 'detail' && selectedCraftsman
      ? profilePath(selectedCraftsman)
      : activeScreen === 'results' && selectedCityId && selectedProfessionId
        ? `/xelosnebi/${encodeURIComponent(selectedCityId)}/${encodeURIComponent(selectedProfessionId)}`
        : activeScreen === 'results' && !selectedCityId && selectedProfessionId
          ? `/profesiebi/${encodeURIComponent(selectedProfessionId)}` : activeScreen === 'results'
          ? '/?search=1'+(selectedCityId?'&cityId='+encodeURIComponent(selectedCityId):'')
          : activeScreen === 'tools' ? '/tools' : activeScreen === 'financial-terms' ? '/financial-terms' : activeScreen === 'platform-info' ? '/platform-info' : catalog?.path ?? '/';
    const publicPath = localizedCraftPath(basePublicPath, lang);
    // The staff chat consumes its notification link after its cabinet has loaded.
    const currentHash = window.location.hash;
    const policyHash = activeScreen === 'platform-info' && policyTopic(currentHash) ? currentHash : '';
    const navigationUrl = staffChatOpenedFromPush() ? `${publicPath}?open=staff-chat` : publicPath + policyHash;
    window.history.replaceState(window.history.state, '', navigationUrl);
    const title = catalog ? catalog[lang].title + ' | Master Boy' : activeScreen === 'tools' ? 'ამინდი, დოლარის კურსი და კალკულატორი | Master Boy' : activeScreen === 'platform-info' ? 'კომპანიის ინფორმაცია და პირობები | Master Boy'
      : activeScreen === 'financial-terms' ? `${termsFor(lang).title} | მასტერ ბოი` : detail && selectedCraftsman
      ? `${detail.label}${selectedCraftsman.isTop15 ? ' — TOP 15' : ''}`
      : activeScreen === 'results' && publicPage.screen === 'results' && selectedCityId === publicPage.cityId && selectedProfessionId === publicPage.professionId
        ? publicPage.title : activeScreen === 'results' ? {ka:'ხელოსნების ძიება',ru:'Поиск мастеров',en:'Find a tradesperson'}[lang] : home.title;
    document.title = title;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = new URL(publicPath.startsWith('/?') ? '/' : publicPath, canonical.href).href;
    const summary = catalog?.[lang].desc ?? detail?.description ?? (activeScreen === 'main' ? home.desc
      : activeScreen === 'results' ? (title === publicPage.title && publicPage.description || {
        ka: 'მოძებნეთ ხელოსანი ქალაქისა და პროფესიის მიხედვით.', ru: 'Поиск мастеров по городу и профессии.', en: 'Find a tradesperson by city and trade.',
      }[lang]) : undefined);
    if (!summary) return;
    const meta = document.querySelectorAll<HTMLMetaElement>('meta[name="description"],meta[property="og:description"],meta[property="og:title"],meta[property="og:url"]');
    const previous = Array.from(meta, el => el.content);
    meta.forEach(el => {
      const prop = el.getAttribute('property');
      el.content = prop === 'og:title' ? title : prop === 'og:url' ? canonical?.href ?? el.content : summary;
    });
    return () => meta.forEach((el, i) => { el.content = previous[i]; });
  }, [activeScreen, selectedCraftsman, selectedCityId, selectedProfessionId, publicPage, lang, restaurantsEnabled, eventsEnabled]);

  usePullToRefresh(screenViewport, [activeScreen, homeMenuOpen, wizardStep, selectedCraftsman?.id, browserEntryId.current].join(':'), () => {
    setRefreshVersion(version => version + 1);
    setRefreshNotice(true);
    if (activeScreen === 'detail' && selectedCraftsman) {
      const id = selectedCraftsman.id;
      void api.getCraftsman(id,selectedCraftsman.isAdditionalProfession?selectedCraftsman.professionId:undefined).then((craftsman: CraftsmanPublic) => {
        if (craftsman?.id === id) setSelectedCraftsman(old => old?.id === id && old.professionId===selectedCraftsman.professionId ? craftsman : old);
      }).catch(() => {/* Keep the current profile visible on a transient refresh failure. */});
    }
  });

  const currentView = (): HistoryItem => ({
    screen: activeScreen, tab: currentTab, cityId: selectedCityId,
    professionId: selectedProfessionId, craftsman: selectedCraftsman, wizardStep,
  });

  const applyNavigation = ({view, trail, menuOpen, localViews}: BrowserEntry) => {
    setActiveScreen(view.screen);
    setCurrentTab(view.tab);
    setSelectedCityId(view.cityId);
    setSelectedProfessionId(view.professionId);
    setSelectedCraftsman(view.craftsman ?? null);
    setWizardStep(view.wizardStep ?? 1);
    setHistory(trail);
    setHomeMenuOpen(menuOpen);
    setLocalViews(localViews ?? {});
  };

  const recordBrowserEntry = (entry: BrowserEntry, replace = false, user = currentUser) => {
    const previousId = browserEntryId.current;
    const matched = previousId !== null && window.history.state?.mbNavigationId === previousId;
    const previousLink = matched ? swipeLinks.current.get(previousId) : undefined;
    try {
      const entryId = crypto.randomUUID();
      const state = {screen: entry.view.screen, mbNavigationId: entryId};
      if (replace) window.history.replaceState(state, '');
      else window.history.pushState(state, '');
      browserEntryId.current = entryId;
      browserEntries.current.set(entryId, entry);
      const session = swipeSession(user);
      const adjacentId = replace ? previousLink?.previous : matched ? previousId : null;
      const adjacent = adjacentId ? swipeLinks.current.get(adjacentId) : undefined;
      // Replacing a picker consumes it; pushing after Back invalidates old Forward.
      if (replace && matched) swipeLinks.current.delete(previousId);
      if (adjacent && adjacentId && adjacent.session === session) {
        adjacent.next = entryId;
        swipeLinks.current.set(entryId, {session, previous: adjacentId});
      } else {
        swipeLinks.current.set(entryId, {session});
      }
      return true;
    } catch { return false; }
  };

  const saveCurrentEntry = () => {
    const id = browserEntryId.current;
    const previous = id ? browserEntries.current.get(id) : undefined;
    const entry = {
      view: currentView(), trail: history, menuOpen: homeMenuOpen, hasPrevious: previous?.hasPrevious ?? false,
      localViews, localStep: previous?.localStep,
    };
    if (id && window.history.state?.mbNavigationId === id) {
      browserEntries.current.set(id, entry);
      // Cookie restoration can finish after the public homepage has been shown.
      // Start a fresh chain there; never reassign a private entry to a new session.
      if (activeScreen === 'main' && !homeMenuOpen && !localViews['home-profession-directory'] && !localViews['home-craftsman-category'] && swipeLinks.current.get(id)?.session !== swipeSession(currentUser)) {
        swipeLinks.current.set(id, {session: swipeSession(currentUser)});
      }
    } else recordBrowserEntry(entry, true);
  };

  const requestBrowserBack = () => {
    if (browserBackPending.current) return true;
    const id = browserEntryId.current;
    if (!id || window.history.state?.mbNavigationId !== id || !browserEntries.current.get(id)?.hasPrevious) return false;
    browserBackPending.current = true;
    window.history.back();
    return true;
  };

  const changeLocalView: NonNullable<React.ContextType<typeof MobileBack>>['change'] = (key,current,next,options) => {
    const id = browserEntryId.current;
    const active = id ? browserEntries.current.get(id) : undefined;
    // A picker can close in the same click that opens the results page.
    if ((active && active.view.screen !== activeScreen) || browserBackPending.current) return;
    const step = active?.localStep;
    if (!options.replace && options.dismiss && step?.key === key && Object.is(step.previous, next) && requestBrowserBack()) return;
    saveCurrentEntry();
    const replace = !!options.replace || !!options.dismiss;
    const entry: BrowserEntry = {
      view: currentView(),
      trail: history,
      menuOpen: homeMenuOpen,
      hasPrevious: replace ? active?.hasPrevious ?? false : true,
      localViews: {...localViews, [key]: next},
      localStep: replace ? step : {key, previous: current, transient: options.transient},
    };
    recordBrowserEntry(entry, replace);
    setLocalViews(entry.localViews!);
  };

  const pushScreen = (
    nextScreen: ScreenName,
    nextTab?: NavTab,
    params?: Pick<HistoryItem, 'cityId' | 'professionId' | 'craftsman'>,
    user = currentUser,
  ) => {
    if (activeScreen === nextScreen &&
        (!nextTab || currentTab === nextTab) &&
        (!params?.craftsman || selectedCraftsman?.id === params.craftsman.id) &&
        (nextScreen !== 'results' || (selectedCityId === params?.cityId && selectedProfessionId === params?.professionId))) return;
    saveCurrentEntry();
    const previous = currentView();
    const entry: BrowserEntry = {
      view: {
        ...previous,
        screen: nextScreen,
        tab: nextTab ?? currentTab,
        cityId: nextScreen === 'results' ? params?.cityId : selectedCityId,
        professionId: nextScreen === 'results' ? params?.professionId : selectedProfessionId,
        craftsman: params?.craftsman === undefined ? selectedCraftsman : params.craftsman,
        wizardStep: nextScreen === 'wizard' ? 1 : wizardStep,
      },
      trail: [...history, previous], menuOpen: false, hasPrevious: true,
    };
    // An answered picker is consumed by the new page; genuine subviews (the
    // homepage menu, a cabinet section, a dish list) remain separate steps.
    const id = browserEntryId.current;
    recordBrowserEntry(entry, id ? !!browserEntries.current.get(id)?.localStep?.transient : false, user);
    applyNavigation(entry);
  };

  const goBack = () => {
    if (requestBrowserBack()) return;
    if (homeMenuOpen) { setHomeMenuOpen(false); return; }
    if (activeScreen === 'wizard' && wizardStep > 1) { setWizardStep(step => step - 1); return; }
    const previous = history[history.length - 1];
    applyNavigation({
      view: previous ?? {screen: 'main', tab: 'search'},
      trail: history.slice(0, -1), menuOpen: false, hasPrevious: history.length > 1,
    });
  };

  const toggleHomeMenu = () => {
    if (screenViewport.current) screenViewport.current.scrollTop = 0;
    if (homeMenuOpen) { goBack(); return; }
    saveCurrentEntry();
    recordBrowserEntry({view: currentView(), trail: history, menuOpen: true, hasPrevious: true});
    setHomeMenuOpen(true);
    setLocalViews({});
  };

  const changeWizardStep = (nextStep: number) => {
    if (nextStep === wizardStep) return;
    if (nextStep === wizardStep - 1 && requestBrowserBack()) return;
    saveCurrentEntry();
    for (let step = wizardStep + 1; step <= nextStep; step++) {
      recordBrowserEntry({view: {...currentView(), wizardStep: step}, trail: history, menuOpen: false, hasPrevious: true});
    }
    setWizardStep(nextStep);
  };

  const goHome = () => {
    if (activeScreen === 'main') {
      if (homeMenuOpen) goBack();
      return;
    }
    pushScreen('main', 'search', {craftsman: null});
  };

  const swipeKey = () => {
    if (browserBackPending.current || swipePending.current !== null || bogOrderId || colorReturn ||
        (restaurantReturn && !restaurantReturnHandled.current) || staffChatOpenedFromPush()) return null;
    if (activeScreen === 'dashboard' && top15Focus) return null;
    const id = browserEntryId.current;
    const entry = id ? browserEntries.current.get(id) : undefined;
    const session = swipeSession(currentUser);
    if ((window.history.state?.mbNavigationId ?? null) !== id ||
        (entry && (entry.view.screen !== activeScreen || entry.menuOpen !== homeMenuOpen))) return null;
    const closedHome = activeScreen === 'main' && !homeMenuOpen && !localViews['home-profession-directory'] && !localViews['home-craftsman-category'];
    if (!closedHome && (!id || swipeLinks.current.get(id)?.session !== session)) return null;
    return canSwipeView({
      view: currentView(), trail: history, localViews, localStep: entry?.localStep,
    }, currentUser?.roles ?? []) ? JSON.stringify([session, id, activeScreen, homeMenuOpen]) : null;
  };

  const swipeHome = activeScreen === 'main' && !homeMenuOpen && !localViews['home-profession-directory'] && !localViews['home-craftsman-category'];
  useMobileSwipe(screenViewport, phoneBackEnabled, swipeHome, swipeKey, direction => {
    if (!swipeKey()) return null;
    const id = browserEntryId.current;
    const link = id ? swipeLinks.current.get(id) : undefined;
    const session = swipeSession(currentUser);
    const adjacentId = direction === 'right' ? link?.previous : link?.next;
    const adjacent = adjacentId ? browserEntries.current.get(adjacentId) : undefined;
    const adjacentLink = adjacentId ? swipeLinks.current.get(adjacentId) : undefined;
    const mutual = !!id && !!link && link.session === session && adjacentLink?.session === session &&
      (direction === 'right' ? adjacentLink.next === id : adjacentLink.previous === id);
    const closedHome = activeScreen === 'main' && !homeMenuOpen && !localViews['home-profession-directory'] && !localViews['home-craftsman-category'];
    if (closedHome && direction === 'right') return null;
    if (closedHome && !(mutual && adjacent?.view.screen === 'main' && adjacent.menuOpen &&
                         canSwipeView(adjacent, currentUser?.roles ?? []))) return toggleHomeMenu;
    if (!mutual || !adjacent || !canSwipeView(adjacent, currentUser?.roles ?? [])) return null;
    return () => {
      saveCurrentEntry();
      // A separate guard leaves the native Back mechanism untouched.
      swipePending.current = window.setTimeout(() => { swipePending.current = null; }, 700);
      window.history.go(direction === 'right' ? -1 : 1);
    };
  });

  // Back in the app and Back on the phone now restore the same saved view.
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      browserBackPending.current = false;
      if (swipePending.current !== null) window.clearTimeout(swipePending.current);
      swipePending.current = null;
      const id = event.state?.mbNavigationId;
      if (id === browserEntryId.current) return;
      const entry = typeof id === 'string' ? browserEntries.current.get(id) : undefined;
      if (!entry) return;
      browserEntryId.current = id;
      applyNavigation(entry);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if (swipePending.current !== null) window.clearTimeout(swipePending.current);
      swipePending.current = null;
    };
  }, []);

  useEffect(()=>{
    if(restaurantReturn&&!restaurantReturnHandled.current&&restaurantsEnabled&&currentUser?.roles.includes('RESTAURANT_OWNER')){
      restaurantReturnHandled.current=true;
      pushScreen('restaurant-cabinet','craftsman');
    }
  },[restaurantReturn,restaurantsEnabled,currentUser]);

  // Restore an existing cookie first. Only an explicitly opted-in craftsman on
  // the homepage may then ask the native credential manager for silent sign-in.
  useEffect(() => {
    let active=true, inFlight=false, autoAttempted=false;
    let retry: ReturnType<typeof setTimeout>|undefined;
    const epoch=sessionRestoreEpoch.current;
    const controller=new AbortController();
    const onHome=activeScreen==='main'&&!bogOrderId&&!colorReturn&&!restaurantReturn&&!staffChatOpenedFromPush();
    const isCurrent=()=>active&&epoch===sessionRestoreEpoch.current;
    const autoCurrent=()=>isCurrent()&&onHome&&!controller.signal.aborted;
    const cancelAuto=()=>controller.abort();
    const storageChanged=(event: StorageEvent)=>{if(event.key===null||!rememberedCraftsman())cancelAuto();};
    window.addEventListener('storage',storageChanged);
    // Do not interrupt a visitor who begins searching or manually signing in.
    window.addEventListener('pointerdown',cancelAuto,{capture:true,once:true});
    window.addEventListener('keydown',cancelAuto,{capture:true,once:true});
    async function autoSignIn(){
      if(autoAttempted||!autoCurrent()||!rememberedCraftsman())return;
      autoAttempted=true;
      const saved=await getRememberedCraftsmanCredential(controller.signal);
      if(!saved||!autoCurrent()||api.getToken()||!rememberedCraftsman({id:saved.userId,roles:['CRAFTSMAN']}))return;
      try{
        const res=await api.loginWithPassword(saved.phone,saved.password,{userId:saved.userId,signal:controller.signal});
        if(!autoCurrent()||res.sessionEstablished!==true||res.user?.id!==saved.userId||!rememberedCraftsman(res.user))return;
        api.setBrowserSession(true);
        handleLoginSuccess(res.user,res.isNewUser||false);
      }catch(err:any){
        // No repeated password attempts; a changed password, blocked account,
        // wrong credential or revoked opt-in requires ordinary user sign-in.
        if(isCurrent()&&(err?.status===401||err?.status===403))forgetCraftsmanAutoSignIn();
      }
    }
    async function checkSession() {
      if(!isCurrent()||inFlight)return;
      inFlight=true;
      if(retry!==undefined){clearTimeout(retry);retry=undefined;}
      try {
        if(!api.getToken()){await autoSignIn();return;}
        const user = await api.getMe();
        if(!isCurrent())return;
        if(rememberedCraftsman()&&!rememberedCraftsman(user))forgetCraftsmanAutoSignIn();
        if(autoCurrent()&&rememberedCraftsman(user))handleLoginSuccess(user,false);
        else setCurrentUser(user);
      } catch (err) {
        if(!isCurrent()||!api.getToken())return;
        if(isRejectedSession(err)){
          api.setToken(null);
          setCurrentUser(null);
          const code=(err as {code?:string}).code;
          if(code==='USER_BLOCKED'||code==='ACCESS_RESTRICTED'||code==='USER_DELETED'||code==='USER_NOT_FOUND')forgetCraftsmanAutoSignIn();
          else await autoSignIn();
        }else{
          retry=setTimeout(()=>void checkSession(),15000);
        }
      } finally {inFlight=false;}
    }
    const reconnect=()=>{if(retry!==undefined)void checkSession();};
    window.addEventListener('online',reconnect);
    void checkSession();
    return ()=>{active=false;controller.abort();if(retry!==undefined)clearTimeout(retry);window.removeEventListener('online',reconnect);window.removeEventListener('storage',storageChanged);window.removeEventListener('pointerdown',cancelAuto,true);window.removeEventListener('keydown',cancelAuto,true);};
  }, []);

  const staffNavigation = useRef(pushScreen);
  staffNavigation.current = pushScreen;
  useEffect(() => {
    const openStaffChat=()=>{
      if(!currentUser || !currentUser.roles.some(role=>role==='ADMIN'||role==='SUPER_ADMIN'))return;
      staffNavigation.current(currentUser.roles.includes('SUPER_ADMIN')?'superadmin':'admin','craftsman');
      window.dispatchEvent(new Event('masterboy-open-staff-chat'));
    };
    const onPushClick=(event: MessageEvent)=>{
      if(event.data?.type!=='masterboy-open-staff-chat')return;
      const url=new URL(location.href);url.searchParams.set('open','staff-chat');
      window.history.replaceState(window.history.state,'',url);
      openStaffChat();
    };
    if(staffChatOpenedFromPush())openStaffChat();
    navigator.serviceWorker?.addEventListener('message',onPushClick);
    return ()=>navigator.serviceWorker?.removeEventListener('message',onPushClick);
  }, [currentUser]);

  useEffect(()=>{
    const openMember=()=>{
      if(!currentUser||!isMemberPushRole(currentUser.roles))return;
      const url=new URL(location.href);url.searchParams.delete('open');
      window.history.replaceState(window.history.state,'',url);
      const screen=currentUser.roles.includes('EVENT_OWNER')?'event-owner-cabinet':currentUser.roles.includes('RESTAURANT_OWNER')?'restaurant-cabinet':'dashboard';
      staffNavigation.current(screen,'craftsman',undefined,currentUser);
    };
    const click=(e:MessageEvent)=>{if(e.data?.type==='masterboy-open-member-updates')openMember();};
    if(pendingMemberPush.current && currentUser){pendingMemberPush.current=false;openMember();}
    navigator.serviceWorker?.addEventListener('message',click);
    return ()=>navigator.serviceWorker?.removeEventListener('message',click);
  },[currentUser]);
  useEffect(()=>{
    if(eventOwnersEnabled&&returnEventOrder&&!eventReturnHandled.current&&currentUser?.roles.includes('EVENT_OWNER')){
      eventReturnHandled.current=true;
      pushScreen('event-owner-cabinet','craftsman',undefined,currentUser);
    }
  },[eventOwnersEnabled,returnEventOrder,currentUser]);
  useEffect(()=>{
    if(returnTvOrder&&!tvReturnHandled.current&&currentUser?.roles.includes('AD_PARTNER')){
      tvReturnHandled.current=true;pushScreen('adpartner','craftsman',undefined,currentUser);
    }
  },[returnTvOrder,currentUser]);

  const handleLanguageChange = (newLang: Language) => {
    if (/^\/(?:en\/|ru\/)?(?:profesiebi|xelosnebi|xelosani)\//.test(window.location.pathname)) {
      api.setLanguage(newLang);
      window.location.assign(localizedCraftPath(window.location.pathname, newLang)+window.location.search);
      return;
    }
    setLang(newLang);
    api.setLanguage(newLang);
  };

  useEffect(() => {
    document.documentElement.lang = lang === 'ka' ? 'ka-GE' : lang === 'ru' ? 'ru-RU' : 'en';
  }, [lang]);

  const handleTabChange = (tab: NavTab) => {
    if (tab === 'search') {
      pushScreen('main', 'search');
    } else if (tab === 'craftsman') {
      if (!currentUser) {
        pushScreen('login', 'craftsman');
      } else if (currentUser.roles.includes('SUPER_ADMIN')) {
        pushScreen('superadmin', 'craftsman');
      } else if (currentUser.roles.includes('ADMIN')) {
        pushScreen('admin', 'craftsman');
      } else if (currentUser.roles.includes('ACCOUNTANT')) {
        pushScreen('accounting','craftsman');
      } else if (currentUser.roles.includes('EVENT_OWNER')) {
        pushScreen(eventOwnersEnabled?'event-owner-cabinet':'events','craftsman');
      } else if (currentUser.roles.includes('RESTAURANT_OWNER')) {
        pushScreen('restaurant-cabinet','craftsman');
      } else if (currentUser.roles.includes('AD_PARTNER')) {
        pushScreen('adpartner', 'craftsman');
      } else {
        pushScreen('dashboard', 'craftsman');
      }
    }
  };

  const handleSearch = (cityId?: string, profId?: string) => {
    pushScreen('results', 'search', { cityId, professionId: profId });
  };

  const handleSelectCraftsman = (c: CraftsmanPublic) => {
    pushScreen('detail', currentTab, { craftsman: c });
  };

  const handleCall = (c: CraftsmanPublic) => {
    if (!c.phoneVisible || !c.phone) return;

    const rawPhone = c.phone.trim();
    const digits = rawPhone.replace(/\D/g, '');
    if (!digits) return;

    let dialNumber: string;
    if (rawPhone.startsWith('+')) {
      dialNumber = `+${digits}`;
    } else if (digits.startsWith('00')) {
      dialNumber = `+${digits.slice(2)}`;
    } else if (digits.startsWith('995')) {
      dialNumber = `+${digits}`;
    } else if (digits.length === 10 && digits.startsWith('0')) {
      dialNumber = `+995${digits.slice(1)}`;
    } else if (digits.length === 9) {
      dialNumber = `+995${digits}`;
    } else {
      dialNumber = digits;
    }

    measure('craft_call',{city:c.cityId,profession:c.professionId});
    window.location.href = `tel:${dialNumber}`;
  };

  const handleLoginSuccess = (user: User, isNewUser: boolean) => {
    sessionRestoreEpoch.current++;
    if(rememberedCraftsman()&&!rememberedCraftsman(user))forgetCraftsmanAutoSignIn();
    setCurrentUser(user);
    if (user.roles.includes('SUPER_ADMIN')) {
      pushScreen('superadmin', 'craftsman', undefined, user);
    } else if (user.roles.includes('ADMIN')) {
      pushScreen('admin', 'craftsman', undefined, user);
    } else if (user.roles.includes('ACCOUNTANT')) {
      pushScreen('accounting','craftsman',undefined,user);
    } else if (user.roles.includes('EVENT_OWNER')) {
      pushScreen(eventOwnersEnabled?'event-owner-cabinet':'events','craftsman',undefined,user);
    } else if (user.roles.includes('RESTAURANT_OWNER')) {
      pushScreen('restaurant-cabinet','craftsman',undefined,user);
    } else if (user.roles.includes('AD_PARTNER')) {
      pushScreen('adpartner', 'craftsman', undefined, user);
    } else if (isNewUser) {
      pushScreen('wizard', 'craftsman', undefined, user);
    } else {
      pushScreen('dashboard', 'craftsman', undefined, user);
    }
  };

  const handleLogout = async () => {
    sessionRestoreEpoch.current++;
    forgetCraftsmanAutoSignIn(true);
    if(currentUser?.roles.some(role=>role==='ADMIN'||role==='SUPER_ADMIN'))await disableStaffPush().catch(()=>{});
    if(currentUser&&isMemberPushRole(currentUser.roles))await detachMemberPush().catch(()=>{});
    try {
      await api.logout();
    } catch (error: any) {
      // Keep the signed-in view on a transport failure; the HttpOnly cookie
      // may still be valid until the server confirms revocation.
      if (error?.status !== 401 && error?.status !== 403) {
        window.alert(lang === 'ka' ? 'გასვლა ვერ მოხერხდა. სცადეთ ხელახლა.' : lang === 'ru' ? 'Выйти не удалось. Попробуйте ещё раз.' : 'Could not sign out. Please try again.');
        return;
      }
    }
    api.setToken(null);
    setCurrentUser(null);
    // Never restore a previous private view after signing out.
    browserEntries.current.clear();
    swipeLinks.current.clear();
    if (swipePending.current !== null) window.clearTimeout(swipePending.current);
    swipePending.current = null;
    browserBackPending.current = false;
    const home: BrowserEntry = {view: {screen: 'main', tab: 'search'}, trail: [], menuOpen: false, hasPrevious: false};
    recordBrowserEntry(home, true, null);
    applyNavigation(home);
  };

  const eventAdminFocus=eventsFocused&&(activeScreen==='admin'||activeScreen==='superadmin');
  const desktopSuperAdmin=wideDesktop&&activeScreen==='superadmin'&&!!currentUser?.roles.includes('SUPER_ADMIN');
  const inlineCabinetNav=desktopSuperAdmin&&!eventAdminFocus&&!isHomeSurface;
  const cabinetLoading = <p role="status" className="p-4">{lang === 'ka' ? 'იტვირთება…' : lang === 'ru' ? 'Загрузка…' : 'Loading…'}</p>;

  return (
    <PageRefresh.Provider value={refreshVersion}>
    <MobileBack.Provider value={phoneBackEnabled ? {views: localViews, change: changeLocalView} : null}>
    <AndroidFrame onAndroidBack={goBack} onAndroidHome={goHome}>
      <div className="mb-app-layout flex-1 flex flex-col justify-between overflow-hidden relative">
        {/* Universal Sticky Top App Bar with Back Button (§User Request) */}
        {activeScreen!=='accounting'&&<TopAppBar
          inert={activeScreen === 'dashboard' && top15Focus}
          registrationOpen={activeScreen === 'wizard'}
          currentScreen={eventAdminFocus ? 'event-admin-focus' : isHomeSurface ? 'main' : activeScreen}
          backOnly={eventAdminFocus}
          desktopNavigation={inlineCabinetNav?<Navbar currentTab={currentTab} onTabChange={handleTabChange} lang={lang} currentUser={currentUser}/>:undefined}
          homeMenuOpen={homeMenuOpen}
          onToggleHomeMenu={activeScreen === 'main' ? toggleHomeMenu : undefined}
          lang={lang}
          onLanguageChange={handleLanguageChange}
          onBack={()=>eventAdminFocus&&!phoneBackEnabled&&eventsDesktopClose.current?eventsDesktopClose.current():goBack()}
          onHome={goHome}
          currentUser={currentUser}
          wizardStep={wizardStep}
          onOpenCraftsman={() => {
            if (!currentUser) {
              pushScreen('login', 'craftsman');
            } else if (currentUser.roles.includes('SUPER_ADMIN')) {
              pushScreen('superadmin', 'craftsman');
            } else if (currentUser.roles.includes('ADMIN')) {
              pushScreen('admin', 'craftsman');
            } else if (currentUser.roles.includes('ACCOUNTANT')) {
              pushScreen('accounting','craftsman');
            } else if (currentUser.roles.includes('EVENT_OWNER')) {
              pushScreen(eventOwnersEnabled?'event-owner-cabinet':'events','craftsman');
            } else if (currentUser.roles.includes('RESTAURANT_OWNER')) {
              pushScreen('restaurant-cabinet','craftsman');
            } else if (currentUser.roles.includes('AD_PARTNER')) {
              pushScreen('adpartner', 'craftsman');
            } else {
              pushScreen('dashboard', 'craftsman');
            }
          }}
        />}

        {refreshNotice && <div role="status" className="pointer-events-none absolute inset-x-0 top-16 z-[115] flex justify-center">
          <span className="rounded-full border border-slate-700 bg-slate-950 px-3 py-1 text-xs font-semibold text-slate-100 shadow-md">
            {lang === 'ka' ? 'განახლება…' : lang === 'ru' ? 'Обновление…' : 'Refreshing…'}
          </span>
        </div>}

        {/* Dynamic Screen Viewport Container */}
        <div ref={screenViewport} data-screen={isHomeSurface ? 'main' : activeScreen} data-home-account={homeAccountMode || undefined} className="mb-screen-viewport flex-1 flex flex-col overflow-y-auto scrollbar-thin">
          {isHomeSurface && (
            <MainScreen
              lang={lang}
              onSearch={handleSearch}
              onOpenPlatformInformation={() => pushScreen('platform-info', 'search')}
              onOpenTools={() => pushScreen('tools', 'search')}
              onOpenRestaurants={restaurantsEnabled?()=>pushScreen('restaurants','search'):undefined}
              onOpenEvents={eventsEnabled?()=>pushScreen('events','search'):undefined}
              onSelectCraftsman={handleSelectCraftsman}
              onMobileLogin={!currentUser?()=>pushScreen('login','craftsman'):undefined}
              onOpenPromotion={() => currentUser ? handleTabChange('craftsman') : pushScreen('wizard', 'craftsman')}
              accountOpen={homeAccountMode !== null}
              registrationOpen={activeScreen === 'wizard'}
              homeMenuOpen={homeMenuOpen}
              informationPanel={<HomeInformationPanel lang={lang} />}
              accountPanel={
                <HomeAccountPanel
                  lang={lang}
                  mode={homeAccountMode}
                  signedIn={!!currentUser}
                  onLogin={() => pushScreen('login', 'craftsman')}
                  onRegister={() => pushScreen('wizard', 'craftsman')}
                  onCabinet={() => handleTabChange('craftsman')}
                  onLogout={handleLogout}
                  onClose={goHome}
                >
                  {activeScreen === 'login' && <LoginScreen lang={lang} onBack={goBack} onLoginSuccess={handleLoginSuccess} />}
                  {activeScreen === 'wizard' && (
                    <RegistrationAvailabilityGate lang={lang} onBack={goBack}><RegistrationWizard
                      lang={lang}
                      onLogin={()=>pushScreen('login','craftsman')}
                      onOpenFinancialTerms={() => pushScreen('financial-terms', 'craftsman')}
                      step={wizardStep}
                      onStepChange={changeWizardStep}
                      onCancel={goBack}
                      onComplete={async () => { sessionRestoreEpoch.current++; const user = await api.getMe(); if(rememberedCraftsman()&&!rememberedCraftsman(user))forgetCraftsmanAutoSignIn(); setCurrentUser(user); pushScreen('dashboard', 'craftsman', undefined, user); }}
                    /></RegistrationAvailabilityGate>
                  )}
                </HomeAccountPanel>
              }
            />
          )}

          {currentUser&&isMemberPushRole(currentUser.roles)&&(
            (activeScreen==='dashboard'&&currentUser.roles.includes('CRAFTSMAN'))||
            (activeScreen==='restaurant-cabinet'&&restaurantsEnabled&&currentUser.roles.includes('RESTAURANT_OWNER'))||
            (activeScreen==='event-owner-cabinet'&&eventOwnersEnabled&&currentUser.roles.includes('EVENT_OWNER'))
          )&&<MemberPushPanel key={currentUser.id} lang={lang}/>}
          {activeScreen==='events'&&(eventsEnabled?<Suspense fallback={cabinetLoading}><EventDirectory key={browserEntryId.current??'events'} lang={lang} onBack={goBack} navigationEntryId={browserEntryId.current??undefined}
              onRegister={eventOwnersEnabled&&!currentUser?()=>pushScreen('event-owner-registration','craftsman'):undefined}
              onCabinet={eventOwnersEnabled&&(!currentUser||currentUser.roles.includes('EVENT_OWNER'))?()=>pushScreen(currentUser?'event-owner-cabinet':'event-owner-login','craftsman'):undefined}/></Suspense>:<section className="space-y-3 p-4"><p role="status">{lang==='ka'?'დასასვენებელი საცხოვრებლების განყოფილება დროებით მიუწვდომელია.':lang==='ru'?'Раздел жилья для отдыха временно недоступен.':'The holiday rental directory is temporarily unavailable.'}</p><button type="button" onClick={goBack} className="min-h-11 rounded-lg border px-4">{lang==='ka'?'უკან':lang==='ru'?'Назад':'Back'}</button></section>)}
          {eventOwnersEnabled&&<Suspense fallback={cabinetLoading}>
            {activeScreen==='event-owner-login'&&<LoginScreen lang={lang} titleOverride={lang==='ka'?'გამქირავებლის კაბინეტში შესვლა':lang==='ru'?'Вход для арендодателя':'Host sign in'} onBack={goBack} onLoginSuccess={handleLoginSuccess} onOpenRegister={()=>pushScreen('event-owner-registration','craftsman')}/>}
            {activeScreen==='event-owner-registration'&&!currentUser&&<RegistrationAvailabilityGate lang={lang} onBack={goBack}><EventOwnerRegistration lang={lang} onBack={goBack} onRegistered={user=>handleLoginSuccess(user,false)} onLogin={()=>pushScreen('event-owner-login','craftsman')}/></RegistrationAvailabilityGate>}
            {activeScreen==='event-owner-cabinet'&&currentUser?.roles.includes('EVENT_OWNER')&&<EventOwnerCabinet key={currentUser.id} lang={lang} accountPhone={currentUser.phone} onBack={goBack} onLogout={handleLogout}/>}
          </Suspense>}
          {restaurantsEnabled&&<Suspense fallback={<p role="status" className="p-4">{lang==='ka'?'იტვირთება…':lang==='ru'?'Загрузка…':'Loading…'}</p>}>
            {activeScreen==='restaurants'&&<RestaurantSearch lang={lang} onBack={goBack} onRegister={()=>pushScreen('restaurant-registration','craftsman')} onCabinet={()=>currentUser?.roles.includes('RESTAURANT_OWNER')?pushScreen('restaurant-cabinet','craftsman'):pushScreen('restaurant-login','craftsman')} />}
            {activeScreen==='restaurant-login'&&<LoginScreen lang={lang} titleOverride={lang==='ka'?'ბიზნესის კაბინეტში შესვლა':lang==='ru'?'Вход в кабинет бизнеса':'Business sign in'} onBack={goBack} onLoginSuccess={handleLoginSuccess} onOpenRegister={()=>pushScreen('restaurant-registration','craftsman')}/>}
            {activeScreen==='restaurant-registration'&&<RestaurantOwnerRegistration lang={lang} cities={restaurantCities} onBack={goBack} onRegistered={user=>handleLoginSuccess(user,false)} onLogin={()=>pushScreen('restaurant-login','craftsman')} />}
            {activeScreen==='restaurant-cabinet'&&currentUser?.roles.includes('RESTAURANT_OWNER')&&<RestaurantOwnerCabinet lang={lang} cities={restaurantCities} onBack={goBack} onLogout={handleLogout}/>}
          </Suspense>}
          {activeScreen === 'results' && (
            <SearchResultsScreen
              lang={lang}
              initialCityId={selectedCityId}
              initialProfessionId={selectedProfessionId}
              directory={publicPage.professionId === selectedProfessionId && publicPage.language === lang ? publicPage.directory : undefined}
              cityHeading={publicPage.cityId === selectedCityId && publicPage.professionId === selectedProfessionId && publicPage.language === lang ? publicPage.cityHeading : undefined}
              onFiltersChange={(city,profession)=>{setSelectedCityId(city);setSelectedProfessionId(profession);}}
              onBack={goBack}
              onSelectCraftsman={handleSelectCraftsman}
              onCall={handleCall}
            />
          )}

          {activeScreen === 'detail' && selectedCraftsman && (
            <CraftsmanDetailScreen
              craftsman={selectedCraftsman}
              lang={lang}
              onBack={goBack}
              onCall={handleCall}
            />
          )}

          {activeScreen === 'dashboard' && currentUser && !currentUser.roles.includes('ACCOUNTANT') && (
            <Suspense fallback={cabinetLoading}>
              <CraftsmanDashboard
                key={currentUser.id}
                onTop15FocusChange={setTop15Focus}
                lang={lang}
                currentUser={currentUser}
                onBack={goBack}
                onOpenTop15Purchase={(professionId) => {setTop15ProfessionId(professionId);pushScreen('top15', 'craftsman');}}
                onOpenSupportChat={() => pushScreen('chat', 'craftsman')}
                onOpenFinancialTerms={() => pushScreen('financial-terms', 'craftsman')}
                onLogout={handleLogout}
              />
            </Suspense>
          )}

          {activeScreen === 'top15' && (
            <Top15Screen
              lang={lang}
              initialProfessionId={top15ProfessionId}
              onOpenFinancialTerms={() => pushScreen('financial-terms', 'craftsman')}
              onBack={goBack}
              onSuccess={() => pushScreen('dashboard', 'craftsman')}
            />
          )}

          {activeScreen === 'chat' && (
            <SupportChatScreen
              lang={lang}
              onBack={goBack}
            />
          )}

          {activeScreen === 'accounting' && currentUser && (currentUser.roles.includes('ACCOUNTANT')||currentUser.roles.includes('SUPER_ADMIN')) && (
            <Suspense fallback={cabinetLoading}><AccountingScreen key={currentUser.id} lang={lang} currentUser={currentUser} onLogout={handleLogout} onExit={currentUser.roles.includes('SUPER_ADMIN')?goBack:goHome} onLanguageChange={handleLanguageChange}/></Suspense>
          )}
          {activeScreen === 'admin' && currentUser && (currentUser.roles.includes('ADMIN')||currentUser.roles.includes('SUPER_ADMIN')) && (
            <CabinetPreviewGate key={currentUser.id+"-admin"} user={currentUser} lang={lang}>
            <Suspense fallback={cabinetLoading}>
              <AdminDashboard
                lang={lang}
                currentUser={currentUser}
                onBack={goBack}
                onOpenSuperAdmin={() => pushScreen('superadmin', 'craftsman')}
                onUserUpdated={setCurrentUser}
                onEventsFocus={reportEventsFocus}
                eventPanel={eventsEnabled&&currentUser.roles.includes('ADMIN')&&!currentUser.roles.includes('SUPER_ADMIN')?<Suspense fallback={cabinetLoading}>{eventOwnersEnabled?<EventManagementHome lang={lang} superAdmin={false}/>:<EventAdmin lang={lang}/>}</Suspense>:undefined}
                restaurantPanel={restaurantsEnabled&&!currentUser.roles.includes('SUPER_ADMIN')&&currentUser.roles.includes('ADMIN')?<Suspense fallback={cabinetLoading}><RestaurantAdminPanel lang={lang} cities={restaurantCities} canManageFinances={false}/></Suspense>:undefined}
              />
            </Suspense>
            </CabinetPreviewGate>
          )}

          {activeScreen === 'superadmin' && currentUser && currentUser.roles.includes('SUPER_ADMIN') && (
            <CabinetPreviewGate key={currentUser.id+"-superadmin"} user={currentUser} lang={lang} placeTriggerInside={desktopSuperAdmin}>
            {previewAction=><Suspense fallback={cabinetLoading}>
              <SuperAdminScreen
                desktopLayout={desktopSuperAdmin}
                previewAction={previewAction}
                lang={lang}
                currentUser={currentUser}
                onBack={goBack}
                onOpenAdminTools={() => pushScreen('admin', 'craftsman')}
                onOpenAccounting={() => pushScreen('accounting','craftsman')}
                onEventsFocus={reportEventsFocus}
                eventPanel={eventsEnabled&&currentUser.roles.includes('SUPER_ADMIN')&&!eventOwnersEnabled?<Suspense fallback={cabinetLoading}><EventAdmin lang={lang}/></Suspense>:undefined}
                eventPanelForAdmins={eventsEnabled&&eventOwnersEnabled&&currentUser.roles.includes('SUPER_ADMIN')?(eligibleAdmins)=><Suspense fallback={cabinetLoading}><EventManagementHome lang={lang} superAdmin eligibleAdmins={eligibleAdmins}/></Suspense>:undefined}
                restaurantPanel={restaurantsEnabled?<Suspense fallback={<p role="status">Loading…</p>}><RestaurantAdminPanel lang={lang} cities={restaurantCities}/></Suspense>:undefined}
              />
            </Suspense>}
            </CabinetPreviewGate>
          )}

          {activeScreen === 'adpartner' && currentUser && (
            <AdPartnerScreen
              lang={lang}
              currentUser={currentUser}
              onLogout={handleLogout}
              onBack={goBack}
            />
          )}

          {activeScreen === 'tools' && <Suspense fallback={<p role="status" className="p-4">{lang === 'ka' ? 'იტვირთება…' : lang === 'ru' ? 'Загрузка…' : 'Loading…'}</p>}><PublicToolsScreen lang={lang} /></Suspense>}
          {activeScreen === 'platform-info' && <PlatformInformationScreen lang={lang} onBack={goBack} />}
          {activeScreen === 'financial-terms' && <FinancialTermsScreen lang={lang} onBack={goBack} />}
        </div>

        {/* Global Bottom Navigation Bar */}
        {!isHomeSurface && !eventAdminFocus && !inlineCabinetNav && activeScreen!=='accounting' && <Navbar
          inert={activeScreen === 'dashboard' && top15Focus}
          currentTab={currentTab}
          onTabChange={handleTabChange}
          lang={lang}
          currentUser={currentUser}
        />}
      {currentUser?.roles.includes('CRAFTSMAN') && <FinancialTermsGate key={currentUser.id} lang={lang} onExit={handleLogout} />}
      {colorReturn&&<ColorPaymentReturn id={colorReturn.id} lang={lang} authenticated={!!currentUser} onClose={closeColorReturn} onCabinet={()=>{const kind=colorReturn.kind;closeColorReturn();if(kind==='restaurant'&&!currentUser)pushScreen('restaurant-login','craftsman');else handleTabChange('craftsman');}}/>}
      {bogOrderId && <BogPaymentReturn id={bogOrderId} lang={lang} onClose={() => setBogOrderId(null)} onCabinet={() => { setBogOrderId(null); handleTabChange('craftsman'); }} />}

      </div>
    </AndroidFrame>
    </MobileBack.Provider>
    </PageRefresh.Provider>
  );
}

