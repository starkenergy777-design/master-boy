import { localizedCraftPath } from '../craftSeo.js';
import { containsSiteName, jobGuide, profileSeo } from '../profileSeo.js';
import {parseWorkRange,workStatus} from '../../server/shared/craftsman-input.js';
import {measure} from '../growthAnalytics.js';
import {activeCardColor,useCardColorClock} from '../components/cardColorClock.js';
import {api} from '../api.js';
import {usePageRefresh} from '../pageRefresh.js';
import { localizeTree } from '../i18n.js';
import React, { useState,useEffect } from 'react';
import { ArrowLeft, Phone, MapPin, Clock, ShieldCheck, Star, EyeOff, Info, Share2, MessageSquare, Check, MessageCircle } from 'lucide-react';
import { translations } from '../i18n.js';
import { Language, CraftsmanPublic } from '../types.js';

interface CraftsmanDetailScreenProps {
  craftsman: CraftsmanPublic;
  lang: Language;
  onBack: () => void;
  onCall: (craftsman: CraftsmanPublic) => void;
}

export const CraftsmanDetailScreen: React.FC<CraftsmanDetailScreenProps> = ({
  craftsman,
  lang,
  onBack,
  onCall,
}) => {
  const detail = profileSeo(craftsman, lang);
  const t = translations[lang] || translations.ka;
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [shareError, setShareError] = useState(false);
  const [colorState,setColorState]=useState({id:craftsman.id,until:craftsman.highlightUntil});
  const colorUntil=colorState.id===craftsman.id?colorState.until:craftsman.highlightUntil;
  const refreshVersion=usePageRefresh();
  useEffect(()=>{
    let live=true,serial=0;
    setColorState({id:craftsman.id,until:craftsman.highlightUntil});
    const refresh=()=>{
      if(document.hidden)return;
      const current=++serial;
      void api.getCraftsman(craftsman.id,craftsman.isAdditionalProfession?craftsman.professionId:undefined).then((profile:CraftsmanPublic)=>{
        if(live&&current===serial&&profile?.id===craftsman.id)setColorState({id:profile.id,until:profile.highlightUntil});
      }).catch(error=>{if(live&&current===serial&&error?.status===404)setColorState({id:craftsman.id,until:undefined});});
    };
    refresh();const timer=setInterval(refresh,60_000);
    document.addEventListener('visibilitychange',refresh);
    return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[craftsman.id,craftsman.professionId,craftsman.isAdditionalProfession,craftsman.highlightUntil,refreshVersion]);
  useEffect(()=>{measure('craft_profile',{city:craftsman.cityId,profession:craftsman.professionId});},[craftsman.id]);
  const colorNow=useCardColorClock([{highlightUntil:colorUntil}]);

  const photos = craftsman.photos && craftsman.photos.length > 0
    ? craftsman.photos
    : craftsman.primaryPhotoUrl
    ? [{ id: '1', url: craftsman.primaryPhotoUrl, displayOrder: 0, isPrimary: true, craftsmanId: craftsman.id, createdAt: '', updatedAt: '' }]
    : [];

  const daysOfWeek = [
    { key: 'monday', ka: 'ორშაბათი', ru: 'Понедельник', en: 'Monday' },
    { key: 'tuesday', ka: 'სამშაბათი', ru: 'Вторник', en: 'Tuesday' },
    { key: 'wednesday', ka: 'ოთხშაბათი', ru: 'Среда', en: 'Wednesday' },
    { key: 'thursday', ka: 'ხუთშაბათი', ru: 'Четверг', en: 'Thursday' },
    { key: 'friday', ka: 'პარასკევი', ru: 'Пятница', en: 'Friday' },
    { key: 'saturday', ka: 'შაბათი', ru: 'Суббота', en: 'Saturday' },
    { key: 'sunday', ka: 'კვირა', ru: 'Воскресенье', en: 'Sunday' },
  ];

  const [now,setNow]=useState(()=>new Date());
  useEffect(()=>{
    const update=()=>setNow(new Date());
    const timer=setInterval(update,60_000);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update);};
  },[]);
  const hoursUnspecified=!craftsman.workingHours||!Object.keys(craftsman.workingHours).length;
  const status=workStatus(craftsman.workingHours,now);
  const hoursUnknownLabel=lang==='ka'?'სამუშაო საათები არ არის მითითებული':lang==='ru'?'Часы работы не указаны':'Working hours not specified';
  const openStatus={isOpen:status==='open',label:status==='unknown'?hoursUnknownLabel:status==='open'?t.openNow:t.closedNow};

  // Normalize phone for WhatsApp and Viber links (e.g. 599112233 -> 995599112233)
  const getNormalizedPhone = (rawPhone?: string | null): string => {
    if (!rawPhone) return '';
    let digits = rawPhone.replace(/[^0-9]/g, '');
    if (digits.length === 9) {
      digits = '995' + digits;
    }
    return digits;
  };
  const cleanPhone = getNormalizedPhone(craftsman.phone);

  const handleShare = async () => {
    const url = window.location.href;
    setCopiedLink(false);
    setShareError(false);

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${craftsman.name} - ${craftsman.professionName} (MASTER_BOY)`,
          text: lang === 'ka'
            ? `სანდო ხელოსანი ${craftsman.cityName}-ში: ${craftsman.name} (${craftsman.professionName})`
            : lang === 'ru'
              ? `Надёжный мастер в городе ${craftsman.cityName}: ${craftsman.name} (${craftsman.professionName})`
              : `Trusted craftsman in ${craftsman.cityName}: ${craftsman.name} (${craftsman.professionName})`,
          url,
        });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    const copyWithFallback = () => {
      const textArea = document.createElement('textarea');
      textArea.value = url;
      textArea.setAttribute('readonly', '');
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      document.body.appendChild(textArea);
      try {
        textArea.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard copy failed');
      } finally {
        textArea.remove();
      }
    };

    try {
      if (navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          copyWithFallback();
        }
      } else {
        copyWithFallback();
      }
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      setShareError(true);
    }
  };
  return localizeTree(lang, (
    <div className="flex-1 flex flex-col p-4 pb-28 space-y-4 animate-fade-in text-slate-100">
      {/* Top Breadcrumb & Share */}
      <div className="flex items-center justify-between pb-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-amber-400 bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-800 shadow-sm">
            {craftsman.cityName} • {craftsman.professionName}
          </span>
          <span
            className={`text-[11px] font-bold px-2 py-0.5 rounded-lg border ${
              status==='unknown'?'bg-slate-500/10 text-slate-400 border-slate-500/30':openStatus.isOpen
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-400 border-rose-500/30'
            }`}
          >
            {openStatus.label}
          </span>
        </div>

        <button
          type="button"
          aria-label={t.shareProfile}
          onClick={handleShare}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-800 hover:bg-slate-800 text-slate-300 hover:text-white transition-colors text-xs font-semibold shadow-sm"
          title={t.shareProfile}
        >
          {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
          <span className="text-[11px]">{copiedLink ? t.linkCopied : t.shareProfile}</span>
        </button>
      </div>

      {copiedLink && (
        <div role="status" className="bg-emerald-950/80 border border-emerald-800/80 text-emerald-400 text-xs py-2 px-3 rounded-xl text-center font-medium animate-scale-up">
          ✓ {t.linkCopied}
        </div>
      )}
      {shareError && (
        <div role="alert" className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs py-2 px-3 rounded-xl text-center">
          {lang === 'ka' ? 'ბმულის გაზიარება ვერ მოხერხდა. სცადეთ ხელახლა.' : lang === 'ru' ? 'Не удалось поделиться ссылкой. Попробуйте ещё раз.' : 'Could not share the link. Please try again.'}
        </div>
      )}

      {/* Photo Gallery Carousel */}
      <div className="space-y-2">
        <div className="mb-craftsman-photo w-full h-32 sm:h-40 rounded-3xl overflow-hidden bg-slate-900 border border-slate-800 relative shadow-md">
          {photos.length > 0 ? (
            <img
              src={photos[selectedPhotoIndex]?.url}
              alt={craftsman.name}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-slate-900 text-amber-400 font-bold text-4xl">
              {craftsman.name.charAt(0)}
            </div>
          )}

          {craftsman.isTop15 && (
            <div className="absolute top-3 left-3 bg-amber-500 text-slate-950 px-2.5 py-1 rounded-full text-xs font-black flex items-center gap-1 shadow-lg">
              <Star className="w-3.5 h-3.5 fill-slate-950" />
              <span>TOP 15</span>
            </div>
          )}

          {/* Working Status Badge */}
          <div className="absolute top-3 right-3">
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold shadow-md flex items-center gap-1.5 backdrop-blur-md ${
                status==='unknown'?'bg-slate-950/80 text-slate-300 border-slate-700/60':openStatus.isOpen
                  ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-700/60'
                  : 'bg-slate-950/80 text-rose-400 border border-rose-800/60'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${status==='unknown'?'bg-slate-400':openStatus.isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
              <span>{openStatus.label}</span>
            </span>
          </div>
        </div>

        {/* Thumbnail Selector */}
        {photos.length > 1 && (
          <div className="flex gap-2 overflow-x-auto py-1 scrollbar-none">
            {photos.map((photo, idx) => (
              <button
                key={photo.id || idx}
                onClick={() => setSelectedPhotoIndex(idx)}
                className={`w-14 h-14 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                  selectedPhotoIndex === idx
                    ? 'border-amber-400 scale-105'
                    : 'border-slate-800 opacity-60 hover:opacity-100'
                }`}
              >
                <img src={photo.url} alt="" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Info Card */}
      <div data-top15-color={activeCardColor(colorUntil,colorNow)?'on':undefined} className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <h1 className="min-w-0 break-words">
            <span className="block text-xl font-black text-white" data-nosnippet={containsSiteName(craftsman.name) ? '' : undefined}>{craftsman.name}</span>
            <span className="block text-xs font-semibold text-amber-400 mt-0.5">
              <a href={localizedCraftPath('/xelosnebi/' + encodeURIComponent(craftsman.cityId) + '/' + encodeURIComponent(craftsman.professionId), lang)} className="underline">{detail.heading}</a>
            </span>
          </h1>
          <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            <span>{craftsman.status}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 pt-1">
          <span className="flex items-center gap-1 bg-slate-950 px-2.5 py-1 rounded-lg border border-slate-800">
            <MapPin className="w-3.5 h-3.5 text-amber-400" />
            <span>{craftsman.cityName}</span>
          </span>

        </div>

        {detail.phone && (
          <a className="block font-bold text-emerald-400 underline" href={`tel:${detail.phone}`}
            onClick={event => { event.preventDefault(); onCall(craftsman); }}>
            {detail.phone}
          </a>
        )}

        {/* Quick Georgian Contact Channels (WhatsApp, Viber, SMS) */}
        {craftsman.phoneVisible && craftsman.phone && (
          <div className="pt-2 border-t border-slate-800/80">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-2">
              სწრაფი დაკავშირების არხები:
            </span>
            <div className="grid grid-cols-3 gap-2">
              <a
                onClick={()=>measure('craft_message',{city:craftsman.cityId,profession:craftsman.professionId})} href={`https://wa.me/${cleanPhone}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1.5 py-2 px-2 bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-700/50 rounded-xl text-emerald-400 text-xs font-bold transition-all active:scale-95"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </a>

              <a
                onClick={()=>measure('craft_message',{city:craftsman.cityId,profession:craftsman.professionId})} href={`viber://chat?number=${cleanPhone}`}
                className="flex items-center justify-center gap-1.5 py-2 px-2 bg-purple-950/60 hover:bg-purple-900/60 border border-purple-700/50 rounded-xl text-purple-400 text-xs font-bold transition-all active:scale-95"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Viber</span>
              </a>

              <a
                href={`sms:${craftsman.phone}`}
                className="flex items-center justify-center gap-1.5 py-2 px-2 bg-slate-950 hover:bg-slate-800 border border-slate-700 rounded-xl text-slate-300 text-xs font-bold transition-all active:scale-95"
              >
                <Phone className="w-3.5 h-3.5 text-amber-400" />
                <span>SMS</span>
              </a>
            </div>
          </div>
        )}

        {/* Description */}
        <div className="pt-2 border-t border-slate-800/80">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-1">
            {t.aboutCraftsman}
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
            <span data-nosnippet={containsSiteName(craftsman.description) ? '' : undefined}>{craftsman.description || (lang === 'ka' ? 'აღწერა არ არის მითითებული.' : 'No description provided.')}</span>
          </p>
        </div>

      </div>

      {detail.tasks.length > 0 && (
        <details data-job-guide className="rounded-2xl border border-slate-800 bg-slate-900 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{jobGuide[lang].heading}</summary>
          <p className="my-2">{jobGuide[lang].note}</p>
          <ul className="list-disc pl-5">{detail.tasks.map(task => <li key={task}>{task}</li>)}</ul>
        </details>
      )}

      {/* Working Hours (§7.1) */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-3xl p-4 shadow-sm space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 mb-2">
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          <span>{t.workingHours}</span>
          <span className="text-[10px] text-slate-500 lowercase">(Georgia Local Time)</span>
        </h3>

        <div className="space-y-1 text-xs">
          {hoursUnspecified?<p className="text-slate-400">{hoursUnknownLabel}</p>:daysOfWeek.map((day) => {
            const hours = (craftsman.workingHours as any)?.[day.key];
            const isClosed = !hours;
            const dayName = (day as any)[lang] || day.ka;

            return (
              <div
                key={day.key}
                className="flex items-center justify-between py-1 px-1 border-b border-slate-800/50 last:border-none"
              >
                <span className="text-slate-400">{dayName}</span>
                <span className={`font-mono ${isClosed ? 'text-rose-400/80 text-[11px]' : 'text-slate-200'}`}>
                  {isClosed ? (lang === 'ka' ? 'დასვენება' : lang==='ru'?'Выходной':'Closed') : parseWorkRange(hours)?hours:hoursUnknownLabel}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Strict Section 1 Notice: NO REVIEWS */}
      <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-3 flex items-start gap-2.5 text-[11px] text-slate-400">
        <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-snug">
          {t.noReviewsNotice}
        </p>
      </div>

      {/* Bottom Sticky Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 p-3 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 z-40 max-w-5xl mx-auto flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <span data-nosnippet={containsSiteName(craftsman.name) ? '' : undefined} className="text-[10px] text-slate-400 block truncate">
            {craftsman.name}
          </span>
          <span className="text-xs font-bold text-white block truncate">
            {craftsman.professionName}
          </span>
        </div>

        {/* If phoneVisible === false: Button is completely hidden! (§3.4) */}
        {craftsman.phoneVisible && craftsman.phone ? (
          <button
            onClick={() => onCall(craftsman)}
            className="mb-call-action flex items-center gap-2 bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-white font-bold py-2.5 px-6 rounded-2xl shadow-lg shadow-emerald-900/40 active:scale-95 transition-all text-sm"
          >
            <Phone className="w-4 h-4 fill-white" />
            <span>{t.call}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-slate-400 bg-slate-900 px-4 py-2 rounded-xl border border-slate-800 italic">
            <EyeOff className="w-4 h-4 text-slate-500" />
            <span>{t.phoneHidden}</span>
          </div>
        )}
      </div>
    </div>
  ));
};

