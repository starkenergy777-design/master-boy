import {measure} from '../growthAnalytics.js';
import {activeCardColor,useCardColorClock} from '../components/cardColorClock.js';
import { usePageRefresh } from '../pageRefresh.js';
import { usePhoneView } from '../mobileBack.js';
import { formatCraftsmanCount, localizeTree } from '../i18n.js';
import React, { useState, useEffect, useRef } from 'react';
import { Star, Phone, EyeOff, Search, Clock, Users, ChevronDown, ChevronUp } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, CraftsmanPublic, City, Profession } from '../types.js';
import { api } from '../api.js';
import { getProfessionDisplayNumber, ProfessionPicker } from '../components/ProfessionPicker.js';
import { getProfessionSeo } from '../../server/professionSeoLocales.js';
import { profilePath, localizedCraftPath, craftSeoCopy, craftSeoLanguages, sewerServiceLabel, sewerCleaningIntro, sewerDirectoryIntro, serviceInCity, serviceQuestion, type DirectoryContact } from '../craftSeo.js';

import { containsSiteName, jobGuide, publicPhone, tradeExamples } from '../profileSeo.js';

interface SearchResultsScreenProps {
  lang: Language;
  initialCityId?: string;
  initialProfessionId?: string;
  directory?: { heading: string; locations: { href: string; label: string }[]; related: { href: string; label: string }[]; contacts?: DirectoryContact[]; advice?: { title: string; text: string }[] };
  cityHeading?: string;
  onFiltersChange?: (cityId?:string,professionId?:string)=>void;
  onBack: () => void;
  onSelectCraftsman: (craftsman: CraftsmanPublic) => void;
  onCall: (craftsman: CraftsmanPublic) => void;
}

export const SearchResultsScreen: React.FC<SearchResultsScreenProps> = ({
  lang,
  initialCityId,
  initialProfessionId,
  directory,
  cityHeading,
  onFiltersChange,
  onBack,
  onSelectCraftsman,
  onCall,
}) => {
  const t = translations[lang] || translations.ka;
  const [top15, setTop15] = useState<CraftsmanPublic[]>([]);
  const [allCraftsmen, setAllCraftsmen] = useState<CraftsmanPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [cities, setCities] = useState<City[]>([]);
  const [professions, setProfessions] = useState<Profession[]>([]);
  const [cityId, setCityId] = useState(initialCityId || '');
  const [professionId, setProfessionId] = useState(initialProfessionId || '');
  const professionDisplayNumber = getProfessionDisplayNumber(professions, professionId);
  const refreshVersion = usePageRefresh();
  const [showOtherCraftsmen, setShowOtherCraftsmen] = usePhoneView('show-other-craftsmen',false,{closeAtInitial:true});
  const [searchError, setSearchError] = useState('');
  const [filterError, setFilterError] = useState('');
  const searchRequestId = useRef(0);

  const professionInfo = getProfessionSeo(professionId, lang);
  const seoCopy = craftSeoCopy[lang];
  const hasBothFilters = !!(cityId && professionId);
  const sewerIntro = professionId === 'prof-sewer-cleaning' ? sewerCleaningIntro[lang] : undefined;
  const city = cities.find(c => c.id === cityId)?.name;
  const trade = professions.find(p => p.id === professionId)?.name;
  const heading = cityHeading || (trade && city ? serviceInCity(professionId, trade, city, lang) : undefined);
  const question = sewerIntro || serviceQuestion(professionId, lang);

  const fetchData = async (cId: string, pId: string, retry = true): Promise<void> => {
    const requestId = ++searchRequestId.current;
    if (!cId || !pId) {
      setTop15([]);
      setAllCraftsmen([]);
      setSearchError('');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setSearchError('');
      // The API deliberately limits each page to 50. Collect every page so
      // button #16 always contains the complete remaining craftsmen list.
      const firstPage = await api.search(cId, pId, 1, 50);
      if (requestId !== searchRequestId.current) return;
      const craftsmen: CraftsmanPublic[] = [...(firstPage.items?.content || [])];
      const totalPages = firstPage.items?.totalPages || 1;
      for (let page = 2; page <= totalPages; page++) {
        const nextPage = await api.search(cId, pId, page, 50);
        if (requestId !== searchRequestId.current) return;
        // Page offsets are valid only within the same server-side shuffle.
        if (nextPage.currentEpoch !== firstPage.currentEpoch ||
            nextPage.items?.totalElements !== firstPage.items?.totalElements) {
          if (retry) return fetchData(cId, pId, false);
          throw new Error('Directory changed during pagination');
        }
        craftsmen.push(...(nextPage.items?.content || []));
      }
      if (requestId !== searchRequestId.current) return;
      if (totalPages > 1 && new Set([...(firstPage.top15 ?? []), ...craftsmen].map(c => c.id)).size !==
          (firstPage.top15?.length ?? 0) + craftsmen.length) {
        if (retry) return fetchData(cId, pId, false);
        throw new Error('Duplicate directory entry during pagination');
      }
      setTop15(firstPage.top15 || []);
      setAllCraftsmen(craftsmen);
      measure('craft_search',{city:cId,profession:pId});
      if(!(firstPage.top15||[]).length&&!craftsmen.length)measure('craft_empty',{city:cId,profession:pId});
    } catch (err) {
      if (requestId !== searchRequestId.current) return;
      measure('craft_search_error',{city:cId,profession:pId});
      console.error('Failed to load search results:', err);
      setTop15([]);
      setAllCraftsmen([]);
      setSearchError(lang === 'ka'
        ? 'ძიება ვერ ჩაიტვირთა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.'
        : lang === 'ru'
          ? 'Не удалось загрузить результаты поиска. Проверьте соединение и попробуйте снова.'
          : 'Search results could not be loaded. Check your connection and try again.');
    } finally {
      if (requestId === searchRequestId.current) setLoading(false);
    }
  };

  const metaRequest = useRef(0);
  const loadMeta = async () => {
    const request = ++metaRequest.current;
    try {
      const [cList, pList] = await Promise.all([api.getCities(), api.getProfessions()]);
      if (request !== metaRequest.current) return;
      setCities(cList);
      setProfessions(pList);
      setFilterError('');
    } catch (e) {
      if (request !== metaRequest.current) return;
      console.error(e);
      setFilterError(lang === 'ka'
        ? 'ქალაქებისა და პროფესიების სია ვერ ჩაიტვირთა.'
        : lang === 'ru'
          ? 'Не удалось загрузить список городов и профессий.'
          : 'Could not load the city and profession lists.');
    }
  };

  useEffect(() => {
    loadMeta();
    fetchData(cityId, professionId);
    return () => { metaRequest.current++; searchRequestId.current++; };
  }, [lang, refreshVersion]);

  useEffect(() => {
    const nextCity = initialCityId || '';
    const nextProf = initialProfessionId || '';
    if (nextCity !== cityId || nextProf !== professionId) {
      setCityId(nextCity);
      setProfessionId(nextProf);
      setShowOtherCraftsmen(false, true);
      fetchData(nextCity, nextProf);
    }
  }, [initialCityId, initialProfessionId]);

  const handleFilterChange = (newCityId: string, newProfId: string) => {
    onFiltersChange?.(newCityId||undefined,newProfId||undefined);
    setCityId(newCityId);
    setProfessionId(newProfId);
    setShowOtherCraftsmen(false); // Reset on filter change
    fetchData(newCityId, newProfId);
  };

  const colorNow=useCardColorClock([...top15,...allCraftsmen]);
  const renderCraftsmanCard = (c: CraftsmanPublic, rankNumber?: number) => (
    <div
      key={c.id}
      data-top15-color={activeCardColor(c.highlightUntil,colorNow)?'on':undefined}
      className={`mb-craftsman-card rounded-2xl p-3.5 flex flex-col gap-2.5 transition-all border ${
        rankNumber
          ? 'bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-900 border-amber-500/50 shadow-md shadow-amber-950/20'
          : 'bg-slate-900/90 border-slate-800 hover:border-slate-700 shadow-sm'
      }`}
    >
      <a
        href={localizedCraftPath(profilePath(c), lang)}
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault(); onSelectCraftsman(c);
        }}
        aria-label={lang === 'ka' ? `პროფილი: ${c.name}` : lang === 'ru' ? `Профиль: ${c.name}` : `Profile: ${c.name}`}
        className="w-full text-left rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
      >
        <span className="flex items-start gap-3">
          {/* Photo with rank indicator */}
          <span className="w-16 h-16 rounded-xl overflow-hidden bg-slate-800 shrink-0 border border-slate-700/60 relative">
            {c.primaryPhotoUrl ? (
              <img src={c.primaryPhotoUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <span className="w-full h-full flex items-center justify-center bg-slate-800 text-amber-400 font-bold text-xl">
                {c.name.charAt(0)}
              </span>
            )}
            {rankNumber && (
              <span className="absolute top-0 right-0 bg-amber-500 text-slate-950 text-[10px] font-black px-1.5 py-0.5 rounded-bl flex items-center gap-0.5">
                <Star className="w-2.5 h-2.5 fill-slate-950" />
                <span>#{rankNumber}</span>
              </span>
            )}
          </span>
          <span className="flex-1 min-w-0">
            <span className="flex items-center justify-between gap-1 mb-0.5">
              <span data-nosnippet={containsSiteName(c.name) ? '' : undefined} className="text-sm font-bold text-white truncate">{c.name}</span>
            </span>
            <span className="text-xs text-amber-300 font-medium truncate mb-1 block">
              {c.professionName} • {c.cityName}
            </span>
            <span data-nosnippet={containsSiteName(c.description) ? '' : undefined} className="text-xs text-slate-400 line-clamp-2 leading-relaxed block">
              {c.description || (lang === 'ka' ? 'აღწერა არ არის მითითებული' : lang === 'ru' ? 'Описание не указано' : 'No description provided')}
            </span>
          </span>
        </span>
      </a>

      <div className="flex items-center justify-end pt-2 border-t border-slate-800/80 mt-1">
        {publicPhone(c) ? (
          <a
            href={`tel:${c.phone}`}
            onClick={event => { event.preventDefault(); onCall(c); }}
            className="mb-call-action flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl shadow-md shadow-emerald-900/30 transition-transform active:scale-95"
          >
            <Phone className="w-3.5 h-3.5 fill-white" />
            <span>{t.call} ({c.phone})</span>
          </a>
        ) : (
          <div className="flex items-center gap-1 text-[11px] text-slate-500 italic px-2">
            <EyeOff className="w-3 h-3 text-slate-500" />
            <span>{t.phoneHidden}</span>
          </div>
        )}
      </div>
    </div>
  );
  return localizeTree(lang, (
    <div className="mb-results flex-1 min-w-0 w-full max-w-full flex flex-col p-4 pb-20 space-y-4 animate-fade-in text-slate-100">
      {!cityId && professionId && professionInfo && (
        <section className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 text-sm leading-relaxed text-slate-300">
          <h1 className="mb-1 text-base font-bold text-white">{directory?.heading || (sewerIntro ? sewerServiceLabel(lang) : professions.find(p => p.id === professionId)?.name)}</h1>
          {sewerIntro && <p>{sewerDirectoryIntro[lang]}</p>}
          {!!directory?.contacts?.length && (
            <ul className="my-3 divide-y divide-slate-500/30">
              {directory.contacts.map(contact => (
                <li key={contact.href} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <a className="min-w-0 break-words underline" href={contact.href}>
                    <span data-nosnippet={containsSiteName(contact.name) ? '' : undefined}>{contact.name}</span>
                    {' — '}{contact.city}{contact.top ? ' · TOP 15' : ''}
                  </a>
                  {contact.phone && <a className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold"
                    href={`tel:${contact.phone}`}><Phone size={15} aria-hidden="true" />{contact.phone}</a>}
                </li>
              ))}
            </ul>
          )}
          {directory?.contacts?.length === 0 && <p className="my-2">{seoCopy.empty}</p>}
          {directory && [directory.locations, directory.related].map((links, index) => links.length > 0 && (
            <nav key={index} className="my-2 flex flex-wrap gap-2" aria-label={index ? seoCopy.related : seoCopy.other}>
              <span>{index ? seoCopy.related : seoCopy.other}</span>
              {links.map(link => <a key={link.href} className="underline break-words" href={link.href}>{link.label}</a>)}
            </nav>
          ))}
          <p>{professionInfo.service}</p>
          {tradeExamples(professionId, lang).length > 0 && (
            <details data-job-guide className="my-2">
              <summary className="cursor-pointer font-semibold">{jobGuide[lang].heading}</summary>
              <p>{jobGuide[lang].note}</p>
              <ul className="list-disc pl-5">{tradeExamples(professionId, lang).map(task => <li key={task}>{task}</li>)}</ul>
            </details>
          )}
          {directory?.advice?.map(({ title, text }) => (
            <details key={title} data-quote-guide className="my-2 break-words">
              <summary className="cursor-pointer py-1 font-semibold">{title}</summary>
              <p className="py-1">{text}</p>
            </details>
          ))}
          <p className="mt-2">{seoCopy.synonyms}: {professionInfo.also}.</p>
          <p className="mt-2">{professionInfo.ask}</p>
          <p className="mt-2 text-xs text-slate-400">{seoCopy.choose}</p>
          <p className="mt-2 text-xs text-slate-400">{seoCopy.top15Hint}</p>
          <nav aria-label={seoCopy.languages} className="mt-2 flex gap-3">
            {craftSeoLanguages.map(language => <a key={language} lang={language} hrefLang={language} className="underline" href={localizedCraftPath(`/profesiebi/${encodeURIComponent(professionId)}`, language)}>{{ka:'ქართული',ru:'Русский',en:'English'}[language]}</a>)}
          </nav>
        </section>
      )}
      {hasBothFilters && heading && (
        <div className="min-w-0 break-words">
          <h1 className="text-base font-bold">{heading}</h1>
          {question && <p className="text-sm leading-relaxed text-slate-300">{question}</p>}
        </div>
      )}
      {/* Top Filter Bar */}
      <div className="w-full min-w-0">
        <div className="mb-results-filters grid w-full min-w-0 gap-2" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
          <select
            value={cityId}
            onChange={(e) => handleFilterChange(e.target.value, professionId)}
            className="h-[66px] w-full min-w-0 bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-base text-white focus:outline-none focus:border-amber-500"
          >
            <option value="" disabled>{t.selectCity}...</option>
            {cities.map((ct) => (
              <option key={ct.id} value={ct.id}>
                {ct.name}
              </option>
            ))}
          </select>

          <ProfessionPicker
            professions={professions}
            value={professionId}
            onChange={(nextProfessionId) => handleFilterChange(cityId, nextProfessionId)}
            ariaLabel={t.selectProfession}
            placeholder={`${t.selectProfession}...`}
            allLabel={t.allProfessions}
            searchPlaceholder={t.searchProfession}
            noResultsLabel={t.noProfessionMatch}
            closeLabel={t.close}
            className="w-full min-w-0 max-w-full"
            buttonClassName="min-h-[66px] rounded-xl px-3 py-2.5 text-base"
          />
        </div>
      </div>

      {filterError && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-center justify-between gap-3 text-xs text-rose-300">
          <span>{filterError}</span>
          <button
            type="button"
            onClick={loadMeta}
            className="shrink-0 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {lang === 'ka' ? 'სცადეთ ხელახლა' : lang === 'ru' ? 'Повторить' : 'Try again'}
          </button>
        </div>
      )}

      {searchError ? (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-300 space-y-3">
          <p>{searchError}</p>
          <button
            type="button"
            onClick={() => fetchData(cityId, professionId)}
            className="rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            {lang === 'ka' ? 'სცადეთ ხელახლა' : lang === 'ru' ? 'Повторить' : 'Try again'}
          </button>
        </div>
      ) : loading ? (
        <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
          <div className="w-7 h-7 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs">
            {lang === 'ka' ? 'მიმდინარეობს ძიება...' : 'Searching...'}
          </span>
        </div>
      ) : !hasBothFilters ? (
        <p role="status" className="p-4 text-center text-sm text-slate-300">
          {!cityId && !professionId ? t.selectCity + ' · ' + t.selectProfession : !cityId ? t.selectCity : t.selectProfession}
        </p>
      ) : (
        <div className="space-y-5">
          {top15.length===0&&allCraftsmen.length===0&&<div data-empty-craftsman-search className="rounded-xl border border-slate-700 p-4 text-sm space-y-3">
            <p role="status" className="font-semibold">{lang==='ka'?'არჩეულ ქალაქსა და პროფესიაში ხელოსანი ამჟამად არ მოიძებნა.':lang==='ru'?'В выбранном городе по этой профессии сейчас нет мастеров.':'No craftsmen are currently listed for this city and profession.'}</p>
            <label className="block">{lang==='ka'?'შეცვალეთ ქალაქი და იგივე პროფესიით გააგრძელეთ ძიება':lang==='ru'?'Выберите другой город для той же профессии':'Choose another city for the same profession'}
              <select aria-label={lang==='ka'?'სხვა ქალაქი':lang==='ru'?'Другой город':'Another city'} value="" onChange={e=>{if(e.target.value)handleFilterChange(e.target.value,professionId);}} className="mt-2 block w-full rounded-lg border border-slate-600 bg-slate-900 p-3">
                <option value="">{t.selectCity}</option>
                {cities.filter(c=>c.id!==cityId&&c.isActive).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          </div>}
          {/* ⭐ TOP 15 Block (Strictly filtered to this City + Profession) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Star className="w-4 h-4 text-amber-400 fill-amber-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  {t.top15Badge} ({top15.length}/15)
                </h3>
              </div>
              <span className="text-sm text-slate-300 font-medium">
                {cities.find(c => c.id === cityId)?.name} • {professionDisplayNumber && `${professionDisplayNumber}. `}<a href={localizedCraftPath('/profesiebi/' + encodeURIComponent(professionId), lang)} className="underline">{sewerIntro ? sewerServiceLabel(lang) : trade}</a>
              </span>
            </div>

            {top15.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-4 text-center text-xs text-slate-400">
                {allCraftsmen.length===0 ? (lang==='ka'?'რჩეული ხელოსანი ამჟამად არ მოიძებნა.':lang==='ru'?'Рекомендованных мастеров пока нет.':'No featured craftsmen are currently listed.') : lang === 'ka'
                  ? 'ამ კატეგორიაში Top 15 სლოტი ჯერ თავისუფალია (ხელოსნებს შეუძლიათ ადგილის შეძენა).'
                  : 'Top 15 slots in this category are currently available for purchase.'}
              </div>
            ) : (
              <div className="mb-results-grid grid grid-cols-1 gap-2.5">
                {top15.map((c, index) => renderCraftsmanCard(c, index + 1))}
              </div>
            )}

            {/* BUTTON #16: "სხვა ხელოსნები" (User Rule Requirement) */}
            <div className="pt-2">
              <button
                onClick={() => setShowOtherCraftsmen(!showOtherCraftsmen)}
                className={`w-full rounded-2xl p-4 flex items-center justify-between text-left transition-all border shadow-lg ${
                  showOtherCraftsmen
                    ? 'bg-amber-500/10 border-amber-500/80 shadow-amber-500/10'
                    : 'bg-slate-900 hover:bg-slate-850 border-amber-500/40 hover:border-amber-500'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-slate-950 font-black flex items-center justify-center text-sm shadow">
                    #16
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <span>{lang === 'ka' ? 'სხვა ხელოსნები' : lang === 'ru' ? 'Другие мастера' : 'Other Craftsmen'}</span>
                      <span className="text-[10px] bg-slate-800 text-amber-300 px-2 py-0.5 rounded-full border border-slate-700">
                        {formatCraftsmanCount(lang, allCraftsmen.length)}
                      </span>
                    </h4>
                    <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                      <Users className="w-3 h-3 text-amber-400" />
                      <span>
                        {lang === 'ka'
                          ? 'სრული კატალოგი • პირდაპირი კონტაქტი'
                          : 'Full Directory • Direct Contact'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-xs font-bold text-amber-400 bg-slate-950 px-3 py-1.5 rounded-xl border border-amber-500/30 inline-flex items-center gap-1">
                    {showOtherCraftsmen ? (
                      <>
                        <span>{lang === 'ka' ? 'დახურვა' : 'Close'}</span>
                        <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        <span>{lang === 'ka' ? 'გახსნა' : 'Open'}</span>
                        <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </span>
                </div>
              </button>
            </div>
          </div>

          {/* 👷 UNLIMITED OTHER CRAFTSMEN LIST (Expanded upon clicking #16) */}
          {showOtherCraftsmen && (
            <div className="space-y-3 pt-2 animate-fade-in border-t border-slate-800">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-slate-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    {lang === 'ka' ? 'სხვა ხელოსნების ულიმიტო სია' : 'Unlimited Craftsmen List'} ({allCraftsmen.length})
                  </h3>
                </div>
                <span className="text-[10px] text-amber-400 font-mono bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  {lang === 'ka' ? '30 წუთიანი როტაცია' : '30-min shuffle'}
                </span>
              </div>

              {allCraftsmen.length === 0 ? (
                <div className="py-8 text-center text-slate-500 bg-slate-900/40 rounded-2xl border border-slate-800 text-xs">
                  {lang === 'ka' ? 'დამატებითი ხელოსნები ამ კატეგორიაში არ მოიძებნა' : 'No other craftsmen in this category'}
                </div>
              ) : (
                <div className="mb-results-grid grid grid-cols-1 gap-2.5">
                  {allCraftsmen.map((c) => renderCraftsmanCard(c))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  ));
};


