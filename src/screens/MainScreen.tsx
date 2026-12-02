import { localizeTree } from '../i18n.js';
import React, { useState, useEffect } from 'react';
import {
  ChevronDown,
  X,
  ExternalLink,
} from 'lucide-react';
import { translations } from '../i18n.js';
import { City, Profession, Language, CraftsmanPublic, AdvertisementPublic } from '../types.js';
import { api } from '../api.js';
import { ProfessionPicker } from '../components/ProfessionPicker.js';
import { informationFor } from '../platformInformation.js';
import { AppSharePanel } from '../components/AppSharePanel.js';

interface MainScreenProps {
  onOpenPlatformInformation: () => void;
  lang: Language;
  onSearch: (cityId?: string, professionId?: string) => void;
  onSelectCraftsman: (craftsman: CraftsmanPublic) => void;
}

export const MainScreen: React.FC<MainScreenProps> = ({
  lang,
  onSearch,
  onOpenPlatformInformation,
}) => {
  const t = translations[lang] || translations.ka;
  const [cities, setCities] = useState<City[]>([]);
  const [professions, setProfessions] = useState<Profession[]>([]);
  const [selectedCityId, setSelectedCityId] = useState<string | null>(null);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [selectedProfessionId, setSelectedProfessionId] = useState<string | null>(null);
  const [activeAd, setActiveAd] = useState<AdvertisementPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const loadData = async () => {
    try {
      setLoading(true);
      setLoadError('');
      const [citiesData, professionsData, adData] = await Promise.all([
        api.getCities(),
        api.getProfessions(),
        api.getActiveAd().catch(() => ({ ad: null })),
      ]);
      setCities(citiesData);
      setProfessions(professionsData);
      setActiveAd(adData?.ad || null);
    } catch (err) {
      console.error('Failed to load initial directory data:', err);
      setLoadError(lang === 'ka'
        ? 'ქალაქებისა და პროფესიების სია ვერ ჩაიტვირთა.'
        : lang === 'ru'
          ? 'Не удалось загрузить список городов и профессий.'
          : 'Could not load the city and profession lists.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [lang]);

  const handleCityChange = (cityId: string) => {
    setSelectedCityId(cityId);
    setCityPickerOpen(false);
    if (selectedProfessionId !== null) {
      onSearch(cityId || undefined, selectedProfessionId || undefined);
    }
  };

  const handleProfessionChange = (professionId: string) => {
    setSelectedProfessionId(professionId);
    if (selectedCityId !== null) {
      onSearch(selectedCityId || undefined, professionId || undefined);
    }
  };

  return localizeTree(lang, (
    <div className="mb-home flex-1 flex flex-col p-3 sm:p-4 pb-0 animate-fade-in text-slate-100 min-h-0">
      {/* Top Banner & Search Controls grouped */}
      <div className="mb-home-search space-y-3 [@media(max-height:640px)]:space-y-1 shrink-0">
        {/* Unified welcome and search panel */}
        <div className="mb-home-hero rounded-xl border border-slate-800 shadow-sm bg-slate-900/90 p-3 sm:p-4 space-y-3">
        {/* Top Banner / Welcome - compact */}
        <div className="mb-home-intro">
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white leading-tight">
            {t.tagline}
          </h1>
          <p className="text-[10px] sm:text-[11px] text-slate-400 leading-snug hidden sm:block mt-0.5">
            {lang === 'ka'
              ? 'იპოვეთ საუკეთესო ოსტატები საქართველოს მასშტაბით პირდაპირი დარეკვით.'
              : lang === 'ru'
              ? 'Найдите проверенных мастеров по всей Грузии с прямым звонком.'
              : 'Find verified craftsmen across Georgia with direct phone calling.'}
          </p>
          <AppSharePanel lang={lang} compact className="mb-home-share hidden" />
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
                  <button type="button" onClick={() => handleCityChange('')} className="flex w-full items-center gap-3 rounded-lg border-b border-slate-800 px-3 py-4 text-left text-lg font-semibold text-white">
                    <span className="w-10 shrink-0 text-center text-amber-300">—</span>
                    {t.allCities}
                  </button>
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
            ariaLabel={t.selectProfession}
            placeholder={lang === 'ka' ? 'პროფესია' : lang === 'ru' ? 'Профессия' : 'Profession'}
            allLabel={t.allProfessions}
            emptyTriggerLabel={lang === 'ka' ? 'პროფესია' : lang === 'ru' ? 'Профессия' : 'Profession'}
            searchPlaceholder={t.searchProfession}
            noResultsLabel={t.noProfessionMatch}
            closeLabel={t.close}
            allowClear
            labelClassName="px-0.5"
            buttonClassName="mb-home-selector min-h-14 rounded-lg border-slate-700/80 px-3 py-2.5 text-lg"
            buttonStyle={{ backgroundColor: '#15803d', color: '#ffffff' }}
          />

          <div className="pt-1 grid grid-cols-1 gap-1.5">
            <div className="mb-bank-banner grid h-10 min-w-0 grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-1.5 rounded-lg border border-orange-500 bg-white px-1.5 text-slate-950" aria-label="Bank of Georgia">
              <div className="flex h-8 min-w-0 items-center border-r border-slate-300 pr-1.5">
                <img src="/payment-logos/Bog-logo.png" alt="საქართველოს ბანკი / Bank of Georgia" width={1200} height={417} className="h-full w-full object-cover" />
              </div>
              <div className="flex min-w-0 flex-col items-center gap-0.5">
                <p className="text-center text-[8px] min-[360px]:text-[9px] sm:text-[10px] font-semibold leading-[1.1]">
                  <span className="block">{lang === 'ka' ? 'უსაფრთხო ონლაინ გადახდები' : lang === 'ru' ? 'Безопасные онлайн-платежи' : 'Secure online payments'}</span>
                  <span className="block">{lang === 'ka' ? 'საქართველოს ბანკის მეშვეობით.' : lang === 'ru' ? 'через Банк Грузии.' : 'through Bank of Georgia.'}</span>
                </p>
                <div className="flex h-3 items-center justify-center gap-2">
                  <img src="/payment-logos/Visa.png" alt="Visa" width={1000} height={323} className="h-2.5 w-7 object-contain" />
                  <img src="/payment-logos/MC.PNG" alt="Mastercard" width={1000} height={778} className="h-3 w-5 object-contain" />
                  <img src="/payment-logos/Amex.png" alt="American Express" width={1000} height={1000} className="h-3 w-3 object-contain" />
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>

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
          <details className="px-3 pb-2 text-xs text-slate-400">
            <summary className="cursor-pointer text-amber-300">{lang === 'ka' ? 'ყველა პროფესიის ნახვა' : lang === 'ru' ? 'Все профессии' : 'Browse all professions'}</summary>
            <nav aria-label={lang === 'ka' ? 'ხელოსნების პროფესიები' : 'Craftsman professions'} className="mt-2 flex flex-wrap gap-x-3 gap-y-2 leading-relaxed">
              {professions.map((profession) => (
                <a key={profession.id} href={`/profesiebi/${encodeURIComponent(profession.id)}`} className="text-slate-300 underline hover:text-amber-300">
                  {profession.name}
                </a>
              ))}
            </nav>
          </details>
        )}

      </div>

      {/* Commercial Advertisement Banner Container */}
      <div className={`mb-home-advertising flex-1 -mx-3 sm:-mx-4 mb-0 mt-2 [@media(max-height:640px)]:mt-0 flex flex-col ${activeAd?.company_name && activeAd.image_url ? 'min-h-[160px]' : 'min-h-0'}`}>
        <a href="/platform-info" onClick={event => { if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenPlatformInformation(); } }} className="mx-3 sm:mx-4 mb-2 flex min-h-10 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-slate-900 px-3 py-2 text-center text-xs font-semibold text-amber-300 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-amber-400">
          {informationFor(lang).button}
        </a>
        <div className="mb-ad-surface flex-1 flex flex-col min-h-0 bg-slate-900 border-t border-x border-slate-800/90 overflow-hidden transition-all group shadow-xl">
          {activeAd && activeAd.company_name && activeAd.image_url ? (
            <>
              <div className="px-3 py-1.5 [@media(max-height:640px)]:py-0 bg-slate-950/95 border-b border-slate-800/80 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[9px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 shrink-0">
                    {lang === 'ka' ? 'რეკლამა' : lang === 'ru' ? 'Реклама' : 'Sponsored'}
                  </span>
                  <span className="text-xs font-bold text-white truncate" title={activeAd.company_name}>
                    {activeAd.company_name}
                  </span>
                </div>
                {activeAd.target_url && (
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-400 shrink-0 transition-colors" />
                )}
              </div>

              <a
                href={activeAd.target_url || '#'}
                target={activeAd.target_url ? '_blank' : undefined}
                rel="noopener noreferrer"
                className="flex-1 w-full min-h-0 relative overflow-hidden bg-slate-950 block"
              >
                <img
                  src={activeAd.image_url}
                  alt={activeAd.company_name}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
                  loading="lazy"
                />
              </a>
            </>
          ) : (
            <>
              <div className="px-3 py-1.5 [@media(max-height:640px)]:py-0 bg-slate-950/95 border-b border-slate-800/80 flex items-center justify-between shrink-0">
                <span className="text-[9px] font-black uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  {lang === 'ka' ? 'სარეკლამო ადგილი' : lang === 'ru' ? 'Рекламное место' : 'Ad space'}
                </span>
                <span className="text-[10px] text-slate-500">
                  {lang === 'ka' ? 'თავისუფალია' : lang === 'ru' ? 'Свободно' : 'Available'}
                </span>
              </div>
              <div className="mb-ad-placeholder flex-1 min-h-0 [container-type:size] overflow-hidden flex items-center justify-center bg-gradient-to-br from-slate-900 via-slate-950 to-amber-950/10 border-x border-b border-dashed border-slate-700/80">
                <div className="text-center px-5 [@container(max-height:80px)]:hidden">
                  <p className="text-sm font-bold text-slate-300">
                    {lang === 'ka' ? 'მოათავსეთ თქვენი რეკლამა აქ' : lang === 'ru' ? 'Разместите здесь свою рекламу' : 'Place your advertisement here'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {lang === 'ka' ? 'აქტიური რეკლამის დამატების შემდეგ აქ ბანერი გამოჩნდება.' : lang === 'ru' ? 'Здесь появится баннер после добавления активной рекламы.' : 'An active advertisement banner will appear here.'}
                  </p>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  ));
};


