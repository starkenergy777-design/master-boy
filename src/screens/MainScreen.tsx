import {useWorldFeed,WorldDesktopPanel} from '../jarvis-world/World.js';
import { catalogSeo } from '../catalogSeo.js';
import { policyPath, servicePolicies } from '../servicePolicies.js';
import {MobileHomeTop15} from '../components/MobileHomeTop15.js';
import {usePhoneBackEnabled} from '../mobileBack.js';
import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneView } from '../mobileBack.js';
import { localizedCraftPath } from '../craftSeo.js';
import '../restaurants/navigation.css';
import { localizeTree } from '../i18n.js';
import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  X,
} from 'lucide-react';
import { translations } from '../i18n.js';
import { City, Profession, Language, CraftsmanPublic } from '../types.js';
import { api } from '../api.js';
import { ProfessionPicker } from '../components/ProfessionPicker.js';
import { informationFor } from '../platformInformation.js';
import { publicToolsCopy } from '../publicToolsCopy.js';
import { AppSharePanel } from '../components/AppSharePanel.js';
import {ExternalBanner} from '../components/ExternalBanner.js';
import { DesktopHomeShowcase } from '../components/DesktopHomeShowcase.js';
import {JarvisChatLauncher,PublicJarvisChat} from '../components/PublicJarvisChat.js';

function followCatalog(open: () => void) {
  return (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open();
  };
}

interface MainScreenProps {
  onOpenPlatformInformation: () => void;
  onOpenTools: () => void;
  onOpenRestaurants?: () => void;
  onOpenEvents?: () => void;
  lang: Language;
  onSearch: (cityId?: string, professionId?: string) => void;
  onSelectCraftsman: (craftsman: CraftsmanPublic) => void;
  accountPanel?: React.ReactNode;
  informationPanel?: React.ReactNode;
  accountOpen?: boolean;
  registrationOpen?: boolean;
  homeMenuOpen?: boolean;
  onOpenPromotion: () => void;
  onMobileLogin?:()=>void;
}

const desktopHomepage=()=>window.matchMedia('(min-width: 980px)').matches&&document.documentElement.dataset.mbPresentation!=='mobile';
function subscribeDesktopHomepage(notify:()=>void){
 const query=window.matchMedia('(min-width: 980px)');
 query.addEventListener('change',notify);
 window.addEventListener('mb-presentation-change',notify);
 return()=>{query.removeEventListener('change',notify);window.removeEventListener('mb-presentation-change',notify);};
}

export const MainScreen: React.FC<MainScreenProps> = ({
  lang,
  onSearch,
  onOpenPlatformInformation,
  onOpenTools,
  onOpenRestaurants,
  onOpenEvents,
  accountPanel,
  informationPanel,
  accountOpen = false,
  registrationOpen = false,
  homeMenuOpen = false,
  onOpenPromotion,
  onMobileLogin,
  onSelectCraftsman,
}) => {
  const craftMenu = React.useRef<HTMLDialogElement>(null);
  const mobile=usePhoneBackEnabled();
  const desktop=React.useSyncExternalStore(subscribeDesktopHomepage,desktopHomepage,()=>false);
  const t = translations[lang] || translations.ka;
  const refreshVersion = usePageRefresh();
  const [cities, setCities] = useState<City[]>([]);
  const [professions, setProfessions] = useState<Profession[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [cityPickerOpen, setCityPickerOpen] = usePhoneView('home-city-picker', false, {closeAtInitial: true, transient: true});
  const [selectedProfessionId, setSelectedProfessionId] = useState<string | null>(null);
  const [directoryOpen, setDirectoryOpen, phone] = usePhoneView('home-profession-directory',false,{closeAtInitial:true});
  const [craftsmanCategoryOpen, setCraftsmanCategoryOpen] = usePhoneView('home-craftsman-category', false, {closeAtInitial:true});
  const phoneLanding = mobile && !desktop && document.documentElement.dataset.mbPresentation !== 'desktop' && !accountOpen && !homeMenuOpen;
  const categoryHome = phoneLanding && !craftsmanCategoryOpen;
  const craftsmanCategory = phoneLanding && craftsmanCategoryOpen;
  const categoryLabels = {
    ka:{heading:'მოძებნე ან გაყიდე',search:'მოძებნე ხელოსანი',craftsmen:'ხელოსნები',restaurants:'რესტორნები და საცხობები',events:'ბინები დასასვენებლად'},
    ru:{heading:'Найдите или предложите',search:'Найдите мастера',craftsmen:'Мастера',restaurants:'Рестораны и пекарни',events:'Жильё для отдыха'},
    en:{heading:'Find or offer',search:'Find a craftsman',craftsmen:'Craftsmen',restaurants:'Restaurants and bakeries',events:'Holiday rentals'},
  }[lang];
  const [loading, setLoading] = useState(true);
  const [publicChatOpen,setPublicChatOpen]=useState(false);
  const [loadError, setLoadError] = useState('');

  const directoryRequest = React.useRef(0);
  const loadData = async () => {
    const request = ++directoryRequest.current;
    try {
      setLoading(true);
      setLoadError('');
      const [citiesData, professionsData] = await Promise.all([
        api.getCities(),
        api.getProfessions(),
      ]);
      if (request !== directoryRequest.current) return;
      setCities(citiesData);
      setProfessions(professionsData);
    } catch (err) {
      if (request !== directoryRequest.current) return;
      console.error('Failed to load initial directory data:', err);
      setLoadError(lang === 'ka'
        ? 'ქალაქებისა და პროფესიების სია ვერ ჩაიტვირთა.'
        : lang === 'ru'
          ? 'Не удалось загрузить список городов и профессий.'
          : 'Could not load the city and profession lists.');
    } finally {
      if (request === directoryRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => { directoryRequest.current++; };
  }, [lang, refreshVersion]);

  const handleCityChange = (cityId: string) => {
    setSelectedCityId(cityId);
    if (cityId && selectedProfessionId) {
      onSearch(cityId, selectedProfessionId);
    } else setCityPickerOpen(false);
  };

  const handleProfessionChange = (professionId: string) => {
    setSelectedProfessionId(professionId);
    if (selectedCityId && professionId) {
      onSearch(selectedCityId, professionId);
    }
  };

  const {feed:world,chatMode:worldMode}=useWorldFeed(desktop&&!accountOpen&&!registrationOpen);
  return localizeTree(lang, (
    <div id="mb-home-content" data-mobile-home-view={accountOpen ? undefined : homeMenuOpen ? 'menu' : craftsmanCategory ? 'craftsmen' : 'search'} data-category-home={categoryHome ? 'true' : undefined} className={`mb-home ${accountOpen ? 'mb-home-account-open' : ''} ${desktop&&worldMode&&!accountOpen&&!registrationOpen?'jw-home-enabled':''} flex-1 flex flex-col p-3 sm:p-4 pb-0 animate-fade-in text-slate-100 min-h-0`}>
      {craftsmanCategory&&<div className="mb-craftsman-category-heading"><button type="button" onClick={()=>setCraftsmanCategoryOpen(false)} className="mb-category-back" aria-label={t.back}>← {t.back}</button><h2>{categoryLabels.craftsmen}</h2></div>}
      {/* Top Banner & Search Controls grouped */}
      <div hidden={accountOpen} className="mb-home-search space-y-3 [@media(max-height:640px)]:space-y-1 shrink-0">
        {/* Unified welcome and search panel */}
        {desktop && !accountOpen && (
          <div className="mb-service-photos">
            <button type="button" className="mb-service-photo" aria-haspopup="dialog"
              onClick={() => craftMenu.current?.showModal()}>
              <span>{categoryLabels.craftsmen}</span>
            </button>
            {onOpenEvents && (
              <a className="mb-service-photo mb-photo-rentals" href={localizedCraftPath(catalogSeo.events.path, lang)}
                onClick={followCatalog(onOpenEvents)}>
                <span>{categoryLabels.events}</span>
              </a>
            )}
            {onOpenRestaurants && (
              <a className="mb-service-photo mb-photo-dining" href={localizedCraftPath(catalogSeo.restaurants.path, lang)}
                onClick={followCatalog(onOpenRestaurants)}>
                <span>{categoryLabels.restaurants}</span>
              </a>
            )}
            <dialog ref={craftMenu} className="mb-photo-menu" aria-label={categoryLabels.craftsmen}>
              <header>
                <strong>{categoryLabels.craftsmen}</strong>
                <button type="button" aria-label={t.close} onClick={() => craftMenu.current?.close()}><X size={20} /></button>
              </header>
              <button type="button" onClick={() => { craftMenu.current?.close(); setCityPickerOpen(true); }}>
                {categoryLabels.search}
              </button>
              <button type="button" onClick={() => { craftMenu.current?.close(); onOpenPromotion(); }}>
                {onMobileLogin
                  ? (lang === 'ka' ? 'ხელოსნის რეგისტრაცია' : lang === 'ru' ? 'Регистрация мастера' : 'Register as a craftsman')
                  : (lang === 'ka' ? 'კაბინეტი' : lang === 'ru' ? 'Кабинет' : 'Dashboard')}
              </button>
            </dialog>
          </div>
        )}
        <div className="mb-home-hero rounded-xl border border-slate-800 shadow-sm bg-slate-900/90 p-3 sm:p-4 space-y-3">
        {/* Top Banner / Welcome - compact */}
        <div className="mb-home-intro">
          <h1 lang={lang} className="text-2xl sm:text-3xl font-black tracking-tight text-white leading-tight">
            {phoneLanding ? categoryLabels.search : t.tagline}
          </h1>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug hidden sm:block mt-0.5">
            {lang === 'ka'
              ? 'იპოვეთ საუკეთესო ოსტატები საქართველოს მასშტაბით პირდაპირი დარეკვით.'
              : lang === 'ru'
              ? 'Найдите проверенных мастеров по всей Грузии с прямым звонком.'
              : 'Find verified craftsmen across Georgia with direct phone calling.'}
          </p>
          <JarvisChatLauncher lang={lang} onOpen={()=>setPublicChatOpen(true)} className="mb-jarvis-desktop-launcher" />
          <AppSharePanel lang={lang} compact className="mb-home-share" />
        </div>

        {/* Main Search Controls — same surface, no inner frame */}
        <div className="mb-home-controls space-y-2">
          {/* City selector */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-0.5">
              <label className="text-sm sm:text-[15px] font-semibold text-slate-300">
                {t.selectCity}
              </label>
              <span className="text-xs text-slate-400">საქართველო</span>
            </div>

            <div className="relative">
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label={`${t.selectCity}: ${cities.find((city) => city.id === selectedCityId)?.name || t.city}`}
                aria-expanded={cityPickerOpen}
                onClick={() => setCityPickerOpen(true)}
                className="mb-home-selector relative flex w-full h-[66px] min-w-0 items-center gap-3 border border-slate-700/80 rounded-lg pl-3 pr-12 py-2.5 text-left text-lg font-semibold text-white focus:outline-none focus:border-amber-500 transition-colors"
                style={{ backgroundColor: '#15803d' }}
              >
                <span aria-hidden="true" className="h-11 w-11 shrink-0 invisible" />
                <span className="min-w-0 flex-1 text-left text-lg font-semibold leading-snug">{cities.find((city) => city.id === selectedCityId)?.name || (lang === 'ka' ? 'ქალაქი' : lang === 'ru' ? 'Город' : 'City')}</span>
                <ChevronDown aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 h-6 w-6 pointer-events-none text-slate-300" strokeWidth={3} />
              </button>
            </div>
            {cityPickerOpen && (
              <div role="dialog" aria-modal="true" aria-label={t.selectCity} className="mb-city-dialog fixed inset-0 z-[110] flex flex-col bg-slate-950 text-white">
                <div className="flex shrink-0 items-center justify-between border-b border-slate-700 px-4 py-3">
                  <h2 className="text-lg font-bold">{t.selectCity}</h2>
                  <button type="button" onClick={() => setCityPickerOpen(false)} aria-label={t.close} className="rounded-lg p-2 text-slate-200 focus-visible:outline-2 focus-visible:outline-amber-400">
                    <X className="h-6 w-6" />
                  </button>
                </div>
                <div className="mb-city-options min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2">
                  {cities.map((city, index) => (
                    <button key={city.id} type="button" onClick={() => handleCityChange(city.id)} className="flex w-full items-center gap-3 rounded-lg border-b border-slate-800 px-3 py-4 text-left text-lg text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400">
                      <span className="w-10 shrink-0 text-center font-extrabold tabular-nums text-amber-300">{String(index + 1).padStart(2, '0')}</span>
                      <span className="flex-1">{city.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

          </div>

          {/* Profession dropdown */}
          <ProfessionPicker
            professions={professions}
            value={selectedProfessionId || ''}
            onChange={handleProfessionChange}
            label={t.selectProfession}
            ariaLabel={`${t.selectProfession}${selectedProfessionId ? `: ${professions.find((profession) => profession.id === selectedProfessionId)?.name || ''}` : ''}`}
            placeholder={lang === 'ka' ? 'პროფესია' : lang === 'ru' ? 'Профессия' : 'Profession'}
            allLabel={t.allProfessions}
            emptyTriggerLabel={lang === 'ka' ? 'პროფესია' : lang === 'ru' ? 'Профессия' : 'Profession'}
            searchPlaceholder={t.searchProfession}
            noResultsLabel={t.noProfessionMatch}
            closeLabel={t.close}
            labelClassName="px-0.5"
            buttonClassName="mb-home-selector min-h-14 rounded-lg border-slate-700/80 px-3 py-2.5 text-lg"
            buttonStyle={{ backgroundColor: '#15803d', color: '#ffffff' }}
          />

          <div className="mb-home-payment-disclosure pt-1 grid grid-cols-1 gap-1.5">
            <div className="mb-bank-banner grid h-10 min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-1.5 rounded-lg border border-orange-500 bg-white px-1.5 text-slate-950" aria-label="Bank of Georgia">
              <div className="flex h-8 min-w-0 items-center border-r border-slate-300 pr-1.5">
                <img src="/payment-logos/Bog-logo.webp" alt="საქართველოს ბანკი / Bank of Georgia" width={576} height={200} className="h-full w-full object-cover" />
              </div>
              <div className="flex min-w-0 flex-col items-center gap-0.5">
                <p className="text-center text-[8px] min-[360px]:text-[9px] sm:text-[10px] font-semibold leading-[1.1]">
                  <span className="block">{lang === 'ka' ? 'უსაფრთხო ონლაინ გადახდები' : lang === 'ru' ? 'Безопасные онлайн-платежи' : 'Secure online payments'}</span>
                  <span className="block">{lang === 'ka' ? 'საქართველოს ბანკის მეშვეობით.' : lang === 'ru' ? 'через Банк Грузии.' : 'through Bank of Georgia.'}</span>
                </p>
                <div className="flex h-3 items-center justify-center gap-2">
                  <img src="/payment-logos/Visa.webp" alt="Visa" width={168} height={54} className="h-2.5 w-7 object-contain" />
                  <img src="/payment-logos/MC.webp" alt="Mastercard" width={120} height={93} className="h-3 w-5 object-contain" />
                  <img src="/payment-logos/Amex.webp" alt="American Express" width={96} height={96} className="h-3 w-3 object-contain" />
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>

        {desktop&&!accountOpen&&(onOpenRestaurants||onOpenEvents)&&<div className="mb-home-information mb-home-business-entry">
          {onOpenRestaurants&&<div className="mb-restaurant-tools-group"><a href={localizedCraftPath(catalogSeo.restaurants.path, lang)} onClick={followCatalog(onOpenRestaurants)} className="mb-restaurant-link rounded-lg border border-emerald-500 text-emerald-300">{lang==='ka'?'რესტორნები + საცხობები':lang==='ru'?'Рестораны + пекарни':'Restaurants + Bakeries'}</a></div>}
          {!accountOpen&&onOpenEvents&&<a href={localizedCraftPath(catalogSeo.events.path, lang)} data-testid="home-events" onClick={followCatalog(onOpenEvents)} className="mx-3 mb-2 min-h-12 rounded-xl border border-sky-400/60 bg-sky-950 px-4 py-2 text-base font-bold text-sky-100 focus-visible:outline-2 focus-visible:outline-sky-300 sm:mx-4">{lang==='ka'?'ბინები დასასვენებლად':lang==='ru'?'Жильё для отдыха':'Holiday rentals'}</a>}
        </div>}

        <DesktopHomeShowcase
          lang={lang}
          professions={professions}
          onOpenPromotion={onOpenPromotion}
          onSelectProfession={id => {
            handleProfessionChange(id);
            if (selectedCityId === null) setCityPickerOpen(true);
          }}
        />

        {loadError && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-center justify-between gap-3 text-xs text-rose-300">
            <span>{loadError}</span>
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              {loading ? '...' : lang === 'ka' ? 'სცადეთ ხელახლა' : lang === 'ru' ? 'Повторить' : 'Try again'}
            </button>
          </div>
        )}

        {lang !== 'ka' && (
          <p className="mb-2 px-3 py-2 [@media(max-height:640px)]:py-0 [@media(max-height:640px)]:mb-0 text-xs leading-relaxed text-slate-400">
            {lang === 'ru'
              ? 'Для поиска мастера регистрация не нужна — выберите город и профессию.'
              : 'You do not need an account to find a craftsman — choose a city and profession.'}
          </p>
        )}

        {professions.length > 0 && (
          <details className="px-3 pb-2 text-xs text-slate-400" open={phone ? directoryOpen : undefined}>
            <summary className="cursor-pointer text-amber-300" onClick={phone ? event => { event.preventDefault(); setDirectoryOpen(!directoryOpen); } : undefined}>{lang === 'ka' ? 'ყველა პროფესიის ნახვა' : lang === 'ru' ? 'Все профессии' : 'Browse all professions'}</summary>
            <nav aria-label={lang === 'ka' ? 'ხელოსნების პროფესიები' : 'Craftsman professions'} className="mt-2 flex flex-wrap gap-x-3 gap-y-2 leading-relaxed">
              {professions.map((profession) => (
                <a key={profession.id} href={localizedCraftPath(`/profesiebi/${encodeURIComponent(profession.id)}`, lang)} className="text-slate-300 underline hover:text-amber-300">
                  {profession.name}
                </a>
              ))}
            </nav>
          </details>
        )}

      </div>

      {accountPanel}

      <div hidden={accountOpen} className="mb-home-details-container">{informationPanel}</div>

      <PublicJarvisChat key={lang} lang={lang} open={publicChatOpen} onClose={()=>setPublicChatOpen(false)} />
      {categoryHome&&<div className="mb-home-information mb-category-home-content">
        <JarvisChatLauncher lang={lang} onOpen={()=>setPublicChatOpen(true)} className="mb-jarvis-mobile-launcher" />
        <section className="mb-category-directory" aria-label={categoryLabels.heading}>
          <h2>{categoryLabels.heading}</h2>
          <div className="mb-category-grid">
            {([
              ['craftsmen',categoryLabels.craftsmen,()=>setCraftsmanCategoryOpen(true)],
              ['restaurants',categoryLabels.restaurants,onOpenRestaurants],
              ['events',categoryLabels.events,onOpenEvents],
            ] as const).map(([kind,label,action]) => {
              if (!action) return null;
              const artwork = <>
                <img src={kind==='events'?'/images/home-holiday-rentals.svg':'/images/mobile-categories/'+kind+'.webp'} alt="" width={270} height={331} decoding="async" />
                <span>{label}</span>
              </>;
              if (kind === 'craftsmen') return <button key={kind} type="button" className="mb-category-card" data-category={kind} onClick={action} aria-label={label}>{artwork}</button>;
              return <a key={kind} href={localizedCraftPath(catalogSeo[kind].path, lang)} onClick={followCatalog(action)}
                className={'mb-category-card'+(kind==='restaurants'?' mb-restaurant-link':'')} data-category={kind}
                data-testid={kind==='events'?'home-events':undefined} aria-label={label}>{artwork}</a>;
            })}
          </div>
        </section>
        <ExternalBanner lang={lang}/>
      </div>}
      {craftsmanCategory&&<div className="mb-home-information mb-craftsman-category-content"><MobileHomeTop15 lang={lang} onSelect={onSelectCraftsman}/></div>}
      {!categoryHome&&!craftsmanCategory&&!registrationOpen&&<div className="mb-home-information -mx-3 sm:-mx-4 mt-2">
        {!accountOpen&&<JarvisChatLauncher lang={lang} onOpen={()=>setPublicChatOpen(true)} className="mb-jarvis-mobile-launcher" />}
        {!accountOpen&&onMobileLogin&&<button type="button" className="mb-mobile-home-login rounded-xl" onClick={onMobileLogin}>{t.craftsmanLogin}</button>}
        {mobile&&!accountOpen&&!homeMenuOpen&&<MobileHomeTop15 lang={lang} onSelect={onSelectCraftsman}/>}
        {(!desktop||accountOpen)&&onOpenRestaurants?<div className="mb-restaurant-tools-group">
          <a href={localizedCraftPath(catalogSeo.restaurants.path, lang)} onClick={followCatalog(onOpenRestaurants)} className="mb-restaurant-link rounded-lg border border-emerald-500 text-emerald-300">{lang==='ka'?'რესტორნები + საცხობები':lang==='ru'?'Рестораны + пекарни':'Restaurants + Bakeries'}</a>
          <a href="/tools" onClick={event => { if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenTools(); } }} className="mb-tools-link mx-3 sm:mx-4 mb-2 flex min-h-10 items-center justify-center rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-amber-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400">{publicToolsCopy[lang].link}</a>
        </div>:<a href="/tools" onClick={event => { if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenTools(); } }} className="mb-tools-link mx-3 sm:mx-4 mb-2 flex min-h-10 items-center justify-center rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-amber-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400">{publicToolsCopy[lang].link}</a>}

        {!desktop&&!accountOpen&&onOpenEvents&&<a href={localizedCraftPath(catalogSeo.events.path, lang)} data-testid="home-events" onClick={followCatalog(onOpenEvents)} className="mx-3 mb-2 min-h-12 rounded-xl border border-sky-400/60 bg-sky-950 px-4 py-2 text-base font-bold text-sky-100 focus-visible:outline-2 focus-visible:outline-sky-300 sm:mx-4">{lang==='ka'?'ბინები დასასვენებლად':lang==='ru'?'Жильё для отдыха':'Holiday rentals'}</a>}
        {!desktop&&!accountOpen&&!homeMenuOpen&&<ExternalBanner lang={lang}/>}
        <a href="/platform-info" onClick={event => { if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenPlatformInformation(); } }} className="mx-3 sm:mx-4 mb-2 flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-amber-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400">
          {informationFor(lang).button}
        </a>
        <a href={policyPath('payments')} className="mb-home-terms mx-3 sm:mx-4 mb-2 rounded-lg border border-amber-500/30 bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-amber-300">
          {servicePolicies[lang].payments} →
        </a>
        <a href={policyPath('privacy')} className="mb-home-terms mx-3 sm:mx-4 mb-2 rounded-lg border border-amber-500/30 bg-slate-900 px-3 py-2 text-left text-xs font-semibold text-amber-300">{servicePolicies[lang].privacy} →</a>
      </div>}
      {registrationOpen&&mobile&&!accountOpen&&!homeMenuOpen&&<MobileHomeTop15 lang={lang} onSelect={onSelectCraftsman}/>}
      {desktop&&worldMode&&!accountOpen&&!registrationOpen&&<WorldDesktopPanel feed={world} lang={lang}/>}
    </div>
  ));
};
