import React, { useState, useEffect } from 'react';
import { AndroidFrame } from './components/AndroidFrame.js';
import { TopAppBar } from './components/TopAppBar.js';
import { Navbar, NavTab } from './components/Navbar.js';
import { MainScreen } from './screens/MainScreen.js';
import { SearchResultsScreen } from './screens/SearchResultsScreen.js';
import { CraftsmanDetailScreen } from './screens/CraftsmanDetailScreen.js';
import { LoginScreen } from './screens/LoginScreen.js';
import { RegistrationWizard } from './screens/RegistrationWizard.js';
import { CraftsmanDashboard } from './screens/CraftsmanDashboard.js';
import { Top15Screen } from './screens/Top15Screen.js';
import { SupportChatScreen } from './screens/SupportChatScreen.js';
import { AdminDashboard } from './screens/AdminDashboard.js';
import { SuperAdminScreen } from './screens/SuperAdminScreen.js';
import { SettingsScreen } from './screens/SettingsScreen.js';
import { AdPartnerScreen } from './screens/AdPartnerScreen.js';
import { City, Language, User, CraftsmanPublic } from './types.js';
import { api } from './api.js';
import { RestaurantSearch } from './restaurants/RestaurantSearch.js';
import { getRestaurantAvailability } from './restaurants/catalog.js';
import { RestaurantOwnerRegistration } from './restaurants/RestaurantOwnerRegistration.js';
import { RestaurantOwnerCabinet } from './restaurants/RestaurantOwnerCabinet.js';
import { RestaurantAdminPanel } from './restaurants/RestaurantAdminPanel.js';

type ScreenName =
  | 'main'
  | 'restaurants'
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
  | 'settings';

interface HistoryItem {
  screen: ScreenName;
  tab: NavTab;
  cityId?: string;
  professionId?: string;
  craftsman?: CraftsmanPublic | null;
}

export default function App() {
  const [lang, setLang] = useState<Language>(api.getLanguage());
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [currentTab, setCurrentTab] = useState<NavTab>('search');
  const [activeScreen, setActiveScreen] = useState<ScreenName>('main');
  const [restaurantsEnabled, setRestaurantsEnabled] = useState(false);
  const [restaurantCities,setRestaurantCities]=useState<City[]>([]);
  useEffect(()=>{
    if(!restaurantsEnabled)return;
    const abort=new AbortController();
    void api.request<City[]>('/cities',{signal:abort.signal}).then(cities=>{
      if(!abort.signal.aborted)setRestaurantCities(cities.filter(city=>city.isActive));
    }).catch(()=>{});
    return ()=>abort.abort();
  },[restaurantsEnabled,lang]);
  useEffect(() => {
    const controller = new AbortController();
    void getRestaurantAvailability(controller.signal).then(result => {
      if (!controller.signal.aborted) setRestaurantsEnabled(result.enabled === true);
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  // Navigation History Stack (§Universal Back Navigation)
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [wizardStep, setWizardStep] = useState<number>(1);

  // Contextual Data
  const [selectedCityId, setSelectedCityId] = useState<string | undefined>();
  const [selectedProfessionId, setSelectedProfessionId] = useState<string | undefined>();
  const [selectedCraftsman, setSelectedCraftsman] = useState<CraftsmanPublic | null>(null);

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
      (!params?.cityId || selectedCityId === params.cityId) &&
      (!params?.professionId || selectedProfessionId === params.professionId)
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
    if (params?.cityId !== undefined) setSelectedCityId(params.cityId);
    if (params?.professionId !== undefined) setSelectedProfessionId(params.professionId);
    if (params?.craftsman !== undefined) setSelectedCraftsman(params.craftsman);

    try {
      window.history.pushState({ screen: nextScreen }, '');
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
    setHistory([]);
    setActiveScreen('main');
    setCurrentTab('search');
    setSelectedCraftsman(null);
  };

  // Sync with browser / mobile hardware back button
  useEffect(() => {
    const onPopState = () => {
      goBack();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [history]);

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

  const handleLanguageChange = (newLang: Language) => {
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
      } else if (currentUser.roles.includes('AD_PARTNER')) {
        pushScreen('adpartner', 'craftsman');
      } else if (currentUser.roles.includes('RESTAURANT_OWNER')) {
        if(restaurantsEnabled)pushScreen('restaurant-cabinet','craftsman'); else goHome();
      } else {
        pushScreen('dashboard', 'craftsman');
      }
    } else if (tab === 'settings') {
      pushScreen('settings', 'settings');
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
    } else if (user.roles.includes('AD_PARTNER')) {
      pushScreen('adpartner', 'craftsman');
    } else if (user.roles.includes('RESTAURANT_OWNER')) {
      if(restaurantsEnabled)pushScreen('restaurant-cabinet','craftsman'); else goHome();
    } else if (isNewUser) {
      pushScreen('wizard', 'craftsman');
    } else {
      pushScreen('dashboard', 'craftsman');
    }
  };

  const handleLogout = async () => {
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
      <div className="flex-1 flex flex-col justify-between overflow-hidden relative">
        {/* Universal Sticky Top App Bar with Back Button (§User Request) */}
        <TopAppBar
          currentScreen={activeScreen}
          lang={lang}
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
            } else if (currentUser.roles.includes('AD_PARTNER')) {
              pushScreen('adpartner', 'craftsman');
            } else if (currentUser.roles.includes('RESTAURANT_OWNER')) {
              if(restaurantsEnabled)pushScreen('restaurant-cabinet','craftsman'); else goHome();
            } else {
              pushScreen('dashboard', 'craftsman');
            }
          }}
        />

        {/* Dynamic Screen Viewport Container */}
        <div className="flex-1 flex flex-col overflow-y-auto scrollbar-thin">
          {activeScreen === 'main' && (
            <MainScreen
              lang={lang}
              onSearch={handleSearch}
              onOpenRestaurants={restaurantsEnabled ? () => pushScreen('restaurants', 'search') : undefined}
              onSelectCraftsman={handleSelectCraftsman}
            />
          )}

          {activeScreen === 'restaurants' && restaurantsEnabled && (
            <RestaurantSearch lang={lang} onBack={goBack}
              onRegister={currentUser?undefined:()=>pushScreen('restaurant-registration','craftsman')}
              onCabinet={currentUser?.roles.includes('RESTAURANT_OWNER')?()=>pushScreen('restaurant-cabinet','craftsman'):undefined} />
          )}

          {activeScreen === 'restaurant-registration' && restaurantsEnabled && !currentUser && (
            <RestaurantOwnerRegistration lang={lang} cities={restaurantCities} onBack={goBack}
              onLogin={()=>pushScreen('login','craftsman')}
              onRegistered={user=>{setCurrentUser(user);pushScreen('restaurant-cabinet','craftsman');}} />
          )}
          {activeScreen === 'restaurant-cabinet' && restaurantsEnabled && currentUser?.roles.includes('RESTAURANT_OWNER') && (
            <RestaurantOwnerCabinet lang={lang} cities={restaurantCities} onBack={goBack} onLogout={handleLogout} />
          )}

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

          {activeScreen === 'login' && (
            <LoginScreen
              lang={lang}
              onBack={goBack}
              onLoginSuccess={handleLoginSuccess}
              onOpenRegister={() => pushScreen('wizard', 'craftsman')}
            />
          )}

          {activeScreen === 'wizard' && (
            <RegistrationWizard
              lang={lang}
              step={wizardStep}
              onStepChange={setWizardStep}
              onCancel={goBack}
              onComplete={async()=>{try{setCurrentUser(await api.getMe());pushScreen('dashboard','craftsman');}catch{goHome();}}}
            />
          )}

          {activeScreen === 'dashboard' && currentUser && (
            <CraftsmanDashboard
              lang={lang}
              currentUser={currentUser}
              onBack={goBack}
              onOpenTop15Purchase={() => pushScreen('top15', 'craftsman')}
              onOpenSupportChat={() => pushScreen('chat', 'craftsman')}
              onLogout={handleLogout}
            />
          )}

          {activeScreen === 'top15' && (
            <Top15Screen
              lang={lang}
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
            />
          )}

          {activeScreen === 'superadmin' && currentUser && (
            <SuperAdminScreen
              restaurantPanel={restaurantsEnabled&&currentUser.roles.includes('SUPER_ADMIN')?<RestaurantAdminPanel cities={restaurantCities} lang={lang}/>:undefined}
              lang={lang}
              currentUser={currentUser}
              onBack={goBack}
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

          {activeScreen === 'settings' && (
            <SettingsScreen
              lang={lang}
              onLanguageChange={handleLanguageChange}
              currentUser={currentUser}
              onLogout={handleLogout}
              onBack={goBack}
            />
          )}
        </div>

        {/* Global Bottom Navigation Bar */}
        <Navbar
          currentTab={currentTab}
          onTabChange={handleTabChange}
          lang={lang}
          currentUser={currentUser}
        />

      </div>
    </AndroidFrame>
  );
}

