import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isRejectedSession} from '../src/sessionRestore.ts';

for(const code of ['UNAUTHORIZED','SESSION_EXPIRED','INVALID_TOKEN','USER_NOT_FOUND','USER_DELETED'])
  assert.equal(isRejectedSession({status:401,code}),true);
for(const code of ['USER_BLOCKED','ACCESS_RESTRICTED','AD_PARTNER_ACCESS_EXPIRED'])
  assert.equal(isRejectedSession({status:403,code}),true);
for(const error of [new TypeError('offline'),{status:503},{status:500,code:'UNAUTHORIZED'},{status:429},{status:403},{status:401,code:'unrecognized-proxy-error'},null])
  assert.equal(isRejectedSession(error),false);
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const login=read('src/screens/LoginScreen.tsx');
assert.match(login,/name="username"[\s\S]*?autoComplete="username"/);
assert.match(login,/name="password"[\s\S]*?autoComplete="current-password"/);
assert.match(login,/new FormData\(e.currentTarget\)/);
const app=read('src/App.tsx');
assert.match(app,/if\(isRejectedSession\(err\)\)\{\s*api.setToken\(null\)/);
assert.match(app,/retry=setTimeout\(\(\)=>void checkSession\(\),15000\)/);
assert.match(app,/epoch===sessionRestoreEpoch.current/);
for(const file of ['src/screens/RegistrationWizard.tsx','src/restaurants/RestaurantOwnerRegistration.tsx','src/components/PasswordRecovery.tsx'])
  assert.match(read(file),/autoComplete="new-password"/,file);
const guided=read('src/components/GuidedRegistration.tsx');
assert.match(guided,/import \{RegistrationPasswordField\} from '\.\/RegistrationPasswordField\.js'/);
assert.match(guided,/<RegistrationPasswordField[^>]* id="guided-password" name="guided-password"/);
assert.match(guided,/<RegistrationPasswordField[^>]* id="guided-password-confirmation" name="guided-password-confirmation"/);
assert.match(read('src/components/RegistrationPasswordField.tsx'),/<input[^>]*autoComplete="new-password"/);
const restaurant=read('src/restaurants/RestaurantOwnerRegistration.tsx');
assert.match(restaurant,/onPointerDownCapture=\{syncAccountPhone\}/);
assert.match(restaurant,/const submittedPhone=String\(new FormData\(form\).get\('accountPhone'\)/);
assert.match(restaurant,/if\(submittedPhone!==accountPhone\)setAccountPhone\(submittedPhone\);/);
assert.match(restaurant,/const enabled=await sms\.refresh\(\)\.catch\(\(\)=>sms.enabled\);\s*if\(enabled&&\(submittedPhone!==accountPhone\|\|!sms.proof\)\)\{\s*setError\(registrationSmsError\(lang,\{code:'REGISTRATION_SMS_REQUIRED'\}\)!\);return;\s*\}\s*const \{user,sessionEstablished,payment\}=await registerOwner/);
console.log('PASS: only authoritative session rejection clears the marker; credential field semantics and submit-time DOM reads');
