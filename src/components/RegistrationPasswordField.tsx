import {useState,type ComponentPropsWithoutRef} from 'react';
import {Eye,EyeOff} from 'lucide-react';
import type {Language} from '../types.js';
import './registrationPasswordField.css';

const copy={
  ka:{show:'პაროლის ჩვენება',hide:'პაროლის დამალვა'},
  ru:{show:'Показать пароль',hide:'Скрыть пароль'},
  en:{show:'Show password',hide:'Hide password'},
} as const;

export function RegistrationPasswordToggle({lang,fieldId,label,visible,onToggle,disabled,iconOnly=false}:{
  lang:Language;fieldId:string;label:string;visible:boolean;onToggle:()=>void;disabled?:boolean;iconOnly?:boolean;
}){
  const action=copy[lang][visible?'hide':'show'];
  const Icon=visible?EyeOff:Eye;
  return <button type="button" disabled={disabled} aria-controls={fieldId} aria-label={action+': '+label} aria-pressed={visible} title={iconOnly?action:undefined}
    className={'mb-registration-password-toggle'+(iconOnly?' mb-registration-password-toggle-icon':'')} onClick={onToggle}>
    <Icon size={21} className="shrink-0" aria-hidden="true"/>{!iconOnly&&action}
  </button>;
}

type InputProps=Omit<ComponentPropsWithoutRef<'input'>,'id'|'type'|'autoComplete'>;
export function RegistrationPasswordField({lang,label,id,...input}:InputProps&{lang:Language;label:string;id:string}){
  const [visible,setVisible]=useState(false);
  return <div className="min-w-0 space-y-2">
    <label className="block" htmlFor={id}>{label}</label>
    <input {...input} id={id} type={visible?'text':'password'} autoComplete="new-password" autoCapitalize="none" spellCheck={false}/>
    <RegistrationPasswordToggle lang={lang} fieldId={id} label={label} visible={visible}
      disabled={input.disabled} onToggle={()=>setVisible(value=>!value)}/>
  </div>;
}
