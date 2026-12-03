import React from 'react';
import { ArrowRight, Crown } from 'lucide-react';
import { ProfessionIcon } from './ProfessionPicker.js';
import { Language, Profession } from '../types.js';

const categories = ['prof-plumber', 'prof-electrician', 'prof-house-cleaning', 'prof-apartment-renovation'];
const labels = {
  ka: ['სანტექნიკა', 'ელექტრობა', 'დასუფთავება', 'რემონტი'],
  ru: ['Сантехника', 'Электрика', 'Уборка', 'Ремонт'],
  en: ['Plumbing', 'Electrical', 'Cleaning', 'Renovation'],
};

// Presentation for the desktop stylesheet only; normal mobile/PWA views hide it.
export const DesktopHomeShowcase: React.FC<{
  lang: Language;
  professions: Profession[];
  onSelectProfession: (id: string) => void;
  onOpenPromotion: () => void;
}> = ({ lang, professions, onSelectProfession, onOpenPromotion }) => (
  <div className="mb-desktop-showcase hidden">
    <section className="mb-desktop-promotion" aria-label="TOP 15">
      <Crown className="mb-promotion-crown" aria-hidden="true" strokeWidth={1.4} />
      <div className="mb-promotion-copy">
        <h2>{lang === 'ka' ? <>გამოჩნდი <strong>TOP 15</strong>-ში</> : lang === 'ru' ? <>Будьте в <strong>ТОП-15</strong></> : <>Stand out in <strong>TOP 15</strong></>}</h2>
        <p>{lang === 'ka' ? 'გაზარდე ხილვადობა MASTER_BOY-ზე' : lang === 'ru' ? 'Станьте заметнее на MASTER_BOY' : 'Get noticed on MASTER_BOY'}</p>
      </div>
      <button type="button" onClick={onOpenPromotion}>
        {lang === 'ka' ? 'დაწყება' : lang === 'ru' ? 'Начать' : 'Get started'}
        <ArrowRight aria-hidden="true" size={18} />
      </button>
    </section>
    <nav className="mb-desktop-categories" aria-label={lang === 'ka' ? 'პოპულარული პროფესიები' : lang === 'ru' ? 'Популярные профессии' : 'Popular professions'}>
      {categories.map((id, index) => professions.some(p => p.id === id) && (
        <button key={id} type="button" className={`mb-category-tile mb-category-${index}`} onClick={() => onSelectProfession(id)}>
          <ProfessionIcon professionId={id} size="sm" />
          <span>{labels[lang][index]}</span>
          <ArrowRight className="mb-category-arrow" aria-hidden="true" size={18} />
        </button>
      ))}
    </nav>
  </div>
);
