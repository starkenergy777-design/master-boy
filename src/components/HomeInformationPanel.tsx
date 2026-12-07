import React from 'react';
import {Shield, Phone, Mail, Store} from 'lucide-react';
import {localizeTree} from '../i18n.js';
import {Language} from '../types.js';

export const HomeInformationPanel: React.FC<{lang: Language}> = ({lang}) => {
  return localizeTree(lang, (
    <div className="mb-home-details grid gap-2">
      {/* Platform Info */}
      <div className="mb-home-about hidden bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2 text-xs">
        <h3 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {lang === 'ka'
              ? 'პლატფორმის შესახებ'
              : lang === 'ru'
                ? 'О платформе'
                : 'About the platform'}
          </span>
        </h3>
        <ul className="space-y-1.5 text-slate-300 text-xs">
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'საქართველოს მასშტაბით ხელოსნებთან პირდაპირი დაკავშირება' : lang === 'ru' ? 'Прямой контакт с мастерами по всей Грузии' : 'Direct contact with craftsmen across Georgia'}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'Top 15 პრიორიტეტული და შემოწმებული პროფესიონალები' : lang === 'ru' ? 'Проверенные специалисты в приоритетном списке ТОП-15' : 'Top 15 premier verified professionals'}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            <span>{lang === 'ka' ? 'მომხმარებელთა კონფიდენციალურობა და უსაფრთხოება' : lang === 'ru' ? 'Конфиденциальность и безопасность пользователей' : 'User privacy and data security'}</span>
          </li>
        </ul>
      </div>



      {/* Public business contact information */}
      <div className="mb-home-contact bg-slate-900 border border-slate-800 rounded-3xl p-3 space-y-2 text-xs">
        <h3 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
          <Phone className="w-3.5 h-3.5" />
          <span>{lang === 'ka' ? 'საკონტაქტო ინფორმაცია' : lang === 'ru' ? 'Контактная информация' : 'Contact information'}</span>
        </h3>
        <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-slate-100">
          <Store className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">{lang === 'ka' ? 'მასტერ ბოი' : 'Master Boy'}</span>
        </div>
        <a href="tel:+995574777060" className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-sky-400 hover:bg-slate-800">
          <Phone className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">+995 574 777 060</span>
        </a>
        <a href="mailto:starkenergy777@gmail.com" className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/60 px-3 py-2.5 text-sky-400 hover:bg-slate-800 break-all">
          <Mail className="w-4 h-4 shrink-0 text-amber-400" />
          <span className="font-semibold">starkenergy777@gmail.com</span>
        </a>
      </div>

    </div>
  ));
};
