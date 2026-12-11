import { localizedCraftPath } from './craftSeo.js';
import {disableStaffPush, staffChatOpenedFromPush} from './staffChatPush.js';
import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { AndroidFrame } from './components/AndroidFrame.js';
import { TopAppBar } from './components/TopAppBar.js';
import { Navbar, NavTab } from './components/Navbar.js';
import { MainScreen } from './screens/MainScreen.js';
import { HomeAccountPanel } from './components/HomeAccountPanel.js';
import { SearchResultsScreen } from './screens/SearchResultsScreen.js';
import { CraftsmanDetailScreen } from './screens/CraftsmanDetailScreen.js';
import { LoginScreen } from './screens/LoginScreen.js';
import { RegistrationWizard } from './screens/RegistrationWizard.js';
import { CraftsmanDashboard } from './screens/CraftsmanDashboard.js';
import { Top15Screen } from './screens/Top15Screen.js';
import { SupportChatScreen } from './screens/SupportChatScreen.js';
import { AdminDashboard } from './screens/AdminDashboard.js';
import { SuperAdminScreen } from './screens/SuperAdminScreen.js';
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

import {rememberRestaurantReturn} from './restaurants/top15Checkout.js';
import {getRestaurantAvailability} from './restaurants/catalog.js';
const RestaurantSearch=lazy(()=>import('./restaurants/RestaurantSearch.js').then(m=>({default:m.RestaurantSearch})));
const RestaurantOwnerRegistration=lazy(()=>import('./restaurants/RestaurantOwnerRegistration.js').then(m=>({default:m.RestaurantOwnerRegistration})));
const RestaurantOwnerCabinet=lazy(()=>import('./restaurants/RestaurantOwnerCabinet.js').then(m=>({default:m.RestaurantOwnerCabinet})));
const RestaurantAdminPanel=lazy(()=>import('./restaurants/RestaurantAdminPanel.js').then(m=>({default:m.RestaurantAdminPanel})));
const PublicToolsScreen = lazy(() => import('./screens/PublicToolsScreen.js'));

type ScreenName =
  | 'main'
  | 'restaurants'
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
}

export default function App() {
  useSitePresence();
  const [bogOrderId, setBogOrderId] = useState(currentBogOrder);
  const [publicPage] = useState(() => {
    try { return JSON.parse(document.getElementById('mb-public-page')?.textContent || '{}'); }
    catch { return {}; }
  });
  const [lang, setLang] = useState<Language>(api.getLanguage());
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [top15Focus, setTop15Focus] = useState(false);
  const [currentTab, setCurrentTab] = useState<NavTab>('search');
  const [activeScreen, setActiveScreen] = useState<ScreenName>(publicPage.screen || 'main');
  const [homeMenuOpen, setHomeMenuOpen] = useState(false);
  const screenViewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeScreen !== 'main') setHomeMenuOpen(false);
  }, [activeScreen]);

  const [restaurantReturn]=useState(rememberRestaurantReturn);
  const restaurantReturnHandled=useRef(false);
  const [restaurantsEnabled,setRestaurantsEnabled]=useState(false);
  const [restaurantCities,setRestaurantCities]=useState<City[]>([]);
  useEffect(()=>{
    const controller=new AbortController();
    void getRestaurantAvailability(controller.signal).then(async available=>{
      if(!available.enabled||controller.signal.aborted)return;
      const cities=await api.request<City[]>('/cities',{signal:controller.signal});
      if(!controller.signal.aborted){setRestaurantCities(cities.filter(c=>c.isActive));setRestaurantsEnabled(true);}
    }).catch(()=>{});
    return ()=>controller.abort();
  },[lang]);

  useEffect(()=>{
    if(restaurantReturn&&!restaurantReturnHandled.current&&restaurantsEnabled&&currentUser?.roles.includes('RESTAURANT_OWNER')){
      restaurantReturnHandled.current=true;setActiveScreen('restaurant-cabinet');setCurrentTab('craftsman');
    }
  },[restaurantReturn,restaurantsEnabled,currentUser]);
  // Navigation History Stack (§Universal Back Navigation)
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const browserEntryId = useRef<string | null>(null);
  const [wizardStep, setWizardStep] = useState<number>(1);

  // Contextual Data
  const [selectedCityId, setSelectedCityId] = useState<string | undefined>(publicPage.cityId);
  const [selectedProfessionId, setSelectedProfessionId] = useState<string | undefined>(publicPage.professionId);
  const [selectedCraftsman, setSelectedCraftsman] = useState<CraftsmanPublic | null>(publicPage.craftsman || null);
  const isHomeSurface = activeScreen === 'main' || activeScreen === 'login' || activeScreen === 'wizard';
  const homeAccountMode = activeScreen === 'login' ? 'login' : activeScreen === 'wizard' ? 'register' : null;

  useEffect(() => {
    const basePublicPath = activeScreen === 'detail' && selectedCraftsman
      ? `/xelosani/${encodeURIComponent(selectedCraftsman.id)}`
      : activeScreen === 'results' && selectedCityId && selectedProfessionId
        ? `/xelosnebi/${encodeURIComponent(selectedCityId)}/${encodeURIComponent(selectedProfessionId)}`
        : activeScreen === 'results' && !selectedCityId && selectedProfessionId
          ? `/profesiebi/${encodeURIComponent(selectedProfessionId)}` : activeScreen === 'tools' ? '/tools' : activeScreen === 'financial-terms' ? '/financial-terms' : activeScreen === 'platform-info' ? '/platform-info' : '/';
    const publicPath = localizedCraftPath(basePublicPath, lang);
    window.history.replaceState(window.history.state, '', publicPath);
    const title = activeScreen === 'tools' ? 'ამინდი, დოლარის კურსი და კალკულატორი | Master Boy' : activeScreen === 'platform-info' ? 'კომპანიის ინფორმაცია და პირობები | Master Boy'
      : activeScreen === 'financial-terms' ? `${termsFor('ka').title} | მასტერ ბოი` : activeScreen === 'detail' && selectedCraftsman
      ? `${selectedCraftsman.name} — ${selectedCraftsman.professionName}, ${selectedCraftsman.cityName} | მასტერ ბოი`
      : activeScreen === 'results' && publicPage.screen === 'results' && selectedCityId === publicPage.cityId && selectedProfessionId === publicPage.professionId
        ? publicPage.title : 'Master Boy | მასტერ ბოი — მოძებნე ხელოსანი საქართველოში';
    document.title = title;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) canonical.href = new URL(publicPath, canonical.href).href;
  }, [activeScreen, selectedCraftsman, selectedCityId, selectedProfessionId, publicPage, lang]);

  // Push new screen to history stack
  const pushScreen = (
    nextScreen: ScreenName,
    nextTab?: NavTab,
    params?: {
      cityId?: string;
      professionId?: string;
      craftsman?: CraftsmanPublic | null;
    }
  ) => {
    // Avoid duplicate consecutive history pushes
    if (
      activeScreen === nextScreen &&
      (!nextTab || currentTab === nextTab) &&
      (!params?.craftsman || selectedCraftsman?.id === params.craftsman.id) &&
      (nextScreen !== 'results' || (selectedCityId === params?.cityId && selectedProfessionId === params?.professionId))
    ) {
      return;
    }

    if (nextScreen === 'wizard') {
      setWizardStep(1);
    }

    setHistory((prev) => [
      ...prev,
      {
        screen: activeScreen,
        tab: currentTab,
        cityId: selectedCityId,
        professionId: selectedProfessionId,
        craftsman: selectedCraftsman,
      },
    ]);

    setActiveScreen(nextScreen);
    if (nextTab) setCurrentTab(nextTab);
    if (nextScreen === 'results') {
      setSelectedCityId(params?.cityId);
      setSelectedProfessionId(params?.professionId);
    }
    if (params?.craftsman !== undefined) setSelectedCraftsman(params.craftsman);

    try {
      const entryId = crypto.randomUUID();
      window.history.pushState({ screen: nextScreen, mbNavigationId: entryId }, '');
      browserEntryId.current = entryId;
    } catch {}
  };

  // Pop previous screen from history stack
  const goBack = () => {
    // If inside multi-step registration wizard, step back gracefully
    if (activeScreen === 'wizard' && wizardStep > 1) {
      setWizardStep((s) => s - 1);
      return;
    }

    if (history.length > 0) {
      const prev = history[history.length - 1];
      setHistory((old) => old.slice(0, -1));
      setActiveScreen(prev.screen);
      setCurrentTab(prev.tab);
      setSelectedCityId(prev.cityId);
      setSelectedProfessionId(prev.professionId);
      setSelectedCraftsman(prev.craftsman || null);
    } else {
      setActiveScreen('main');
      setCurrentTab('search');
    }
  };

  // Direct return to home root
  const goHome = () => {
    setHomeMenuOpen(false);
    setHistory([]);
    setActiveScreen('main');
    setCurrentTab('search');
    setSelectedCraftsman(null);
  };

  // Sync with browser / mobile hardware back button
  useEffect(() => {
    const onPopState = () => {
      const entryId = window.history.state?.mbNavigationId ?? null;
      // Ignore delayed/repeated events that did not leave the login history entry.
      if (activeScreen === 'login' && entryId !== null && entryId === browserEntryId.current) return;
      browserEntryId.current = entryId;
      goBack();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [history, activeScreen]);

  // Check existing session
  useEffect(() => {
    async function checkSession() {
      if (api.getToken()) {
        try {
          const user = await api.getMe();
          setCurrentUser(user);
        } catch (err) {
          api.setToken(null);
          setCurrentUser(null);
        }
      }
    }
    checkSession();
  }, []);

  useEffect(() => {
    const openStaffChat=()=>{
      if(!currentUser || !currentUser.roles.some(role=>role==='ADMIN'||role==='SUPER_ADMIN'))return;
      setActiveScreen(currentUser.roles.includes('SUPER_ADMIN')?'superadmin':'admin');
      setCurrentTab('craftsman');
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

  const handleLanguageChange = (newLang: Language) => {
    if (/^\/(?:en\/|ru\/)?(?:profesiebi|xelosnebi|xelosani)\//.test(window.location.pathname)) {
      api.setLanguage(newLang);
      window.location.assign(localizedCraftPath(window.location.pathname, newLang));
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

    window.location.href = `tel:${dialNumber}`;
  };

  const handleLoginSuccess = (user: User, isNewUser: boolean) => {
    setCurrentUser(user);
    if (user.roles.includes('SUPER_ADMIN')) {
      pushScreen('superadmin', 'craftsman');
    } else if (user.roles.includes('ADMIN')) {
      pushScreen('admin', 'craftsman');
    } else if (user.roles.includes('RESTAURANT_OWNER')) {
      pushScreen('restaurant-cabinet','craftsman');
    } else if (user.roles.includes('AD_PARTNER')) {
      pushScreen('adpartner', 'craftsman');
    } else if (isNewUser) {
      pushScreen('wizard', 'craftsman');
    } else {
      pushScreen('dashboard', 'craftsman');
    }
  };

  const handleLogout = async () => {
    if(currentUser?.roles.some(role=>role==='ADMIN'||role==='SUPER_ADMIN'))await disableStaffPush().catch(()=>{});
    try {
      await api.logout();
    } catch (e) {
      // ignore
    }
    api.setToken(null);
    setCurrentUser(null);
    goHome();
  };

  return (
    <AndroidFrame onAndroidBack={goBack} onAndroidHome={goHome}>
      <div className="mb-app-layout flex-1 flex flex-col justify-between overflow-hidden relative">
        {/* Universal Sticky Top App Bar with Back Button (§User Request) */}
        <TopAppBar
          inert={activeScreen === 'dashboard' && top15Focus}
          currentScreen={isHomeSurface ? 'main' : activeScreen}
          homeMenuOpen={homeMenuOpen}
          onToggleHomeMenu={activeScreen === 'main' ? () => {
            if (screenViewport.current) screenViewport.current.scrollTop = 0;
            setHomeMenuOpen(open => !open);
          } : undefined}
          lang={lang}
          onLanguageChange={handleLanguageChange}
          onBack={goBack}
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
            } else if (currentUser.roles.includes('RESTAURANT_OWNER')) {
              pushScreen('restaurant-cabinet','craftsman');
            } else if (currentUser.roles.includes('AD_PARTNER')) {
              pushScreen('adpartner', 'craftsman');
            } else {
              pushScreen('dashboard', 'craftsman');
            }
          }}
        />

        {/* Dynamic Screen Viewport Container */}
        <div ref={screenViewport} data-screen={isHomeSurface ? 'main' : activeScreen} data-home-account={homeAccountMode || undefined} className="mb-screen-viewport flex-1 flex flex-col overflow-y-auto scrollbar-thin">
          {isHomeSurface && (
            <MainScreen
              lang={lang}
              onSearch={handleSearch}
              onOpenPlatformInformation={() => pushScreen('platform-info', 'search')}
              onOpenTools={() => pushScreen('tools', 'search')}
              onOpenRestaurants={restaurantsEnabled?()=>pushScreen('restaurants','search'):undefined}
              onSelectCraftsman={handleSelectCraftsman}
              onOpenPromotion={() => currentUser ? handleTabChange('craftsman') : pushScreen('wizard', 'craftsman')}
              accountOpen={homeAccountMode !== null}
              homeMenuOpen={homeMenuOpen}
              onOpenFinancialTerms={() => pushScreen('financial-terms', 'search')}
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
                    <RegistrationWizard
                      lang={lang}
                      onOpenFinancialTerms={() => pushScreen('financial-terms', 'craftsman')}
                      step={wizardStep}
                      onStepChange={setWizardStep}
                      onCancel={goBack}
                      onComplete={async () => { const user = await api.getMe(); setCurrentUser(user); pushScreen('dashboard', 'craftsman'); }}
                    />
                  )}
                </HomeAccountPanel>
              }
            />
          )}

          {restaurantsEnabled&&<Suspense fallback={<p role="status" className="p-4">{lang==='ka'?'იტვირთება…':lang==='ru'?'Загрузка…':'Loading…'}</p>}>
            {activeScreen==='restaurants'&&<RestaurantSearch lang={lang} onBack={goBack} onRegister={()=>pushScreen('restaurant-registration','craftsman')} onCabinet={()=>currentUser?.roles.includes('RESTAURANT_OWNER')?pushScreen('restaurant-cabinet','craftsman'):pushScreen('restaurant-login','craftsman')} />}
            {activeScreen==='restaurant-login'&&<LoginScreen lang={lang} titleOverride={lang==='ka'?'რესტორნის კაბინეტში შესვლა':lang==='ru'?'Вход в кабинет ресторана':'Restaurant sign in'} onBack={goBack} onLoginSuccess={handleLoginSuccess} onOpenRegister={()=>pushScreen('restaurant-registration','craftsman')}/>}
            {activeScreen==='restaurant-registration'&&<RestaurantOwnerRegistration lang={lang} cities={restaurantCities} onBack={goBack} onRegistered={user=>handleLoginSuccess(user,false)} onLogin={()=>pushScreen('restaurant-login','craftsman')} />}
            {activeScreen==='restaurant-cabinet'&&currentUser?.roles.includes('RESTAURANT_OWNER')&&<RestaurantOwnerCabinet lang={lang} cities={restaurantCities} onBack={goBack} onLogout={handleLogout}/>}
          </Suspense>}
          {activeScreen === 'results' && (
            <SearchResultsScreen
              lang={lang}
              initialCityId={selectedCityId}
              initialProfessionId={selectedProfessionId}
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

          {activeScreen === 'dashboard' && currentUser && (
            <CraftsmanDashboard
              key={currentUser.id}
              onTop15FocusChange={setTop15Focus}
              lang={lang}
              currentUser={currentUser}
              onBack={goBack}
              onOpenTop15Purchase={() => pushScreen('top15', 'craftsman')}
              onOpenSupportChat={() => pushScreen('chat', 'craftsman')}
              onOpenFinancialTerms={() => pushScreen('financial-terms', 'craftsman')}
              onLogout={handleLogout}
            />
          )}

          {activeScreen === 'top15' && (
            <Top15Screen
              lang={lang}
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

          {activeScreen === 'admin' && currentUser && (
            <AdminDashboard
              lang={lang}
              currentUser={currentUser}
              onBack={goBack}
              onOpenSuperAdmin={() => pushScreen('superadmin', 'craftsman')}
              onUserUpdated={setCurrentUser}
            />
          )}

          {activeScreen === 'superadmin' && currentUser && (
            <SuperAdminScreen
              lang={lang}
              currentUser={currentUser}
              onBack={goBack}
              onOpenAdminTools={() => pushScreen('admin', 'craftsman')}
              restaurantPanel={restaurantsEnabled?<Suspense fallback={<p role="status">Loading…</p>}><RestaurantAdminPanel lang={lang} cities={restaurantCities}/></Suspense>:undefined}
            />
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
        {!isHomeSurface && <Navbar
          inert={activeScreen === 'dashboard' && top15Focus}
          currentTab={currentTab}
          onTabChange={handleTabChange}
          lang={lang}
          currentUser={currentUser}
        />}
      {currentUser?.roles.includes('CRAFTSMAN') && <FinancialTermsGate key={currentUser.id} lang={lang} onExit={handleLogout} />}
      {bogOrderId && <BogPaymentReturn id={bogOrderId} lang={lang} onClose={() => setBogOrderId(null)} onCabinet={() => { setBogOrderId(null); handleTabChange('craftsman'); }} />}

      </div>
    </AndroidFrame>
  );
}

