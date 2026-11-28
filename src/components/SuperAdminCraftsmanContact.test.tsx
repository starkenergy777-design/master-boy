import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {SuperAdminCraftsmanContact} from './SuperAdminCraftsmanContact.js';

test('contact details render completely in each language and remain absent for staff',()=>{
  const phone='+995555000001',bankAccount='GE00SUPERADMINONLY00000001';
  for(const lang of ['ka','ru','en'] as const){
    const props={lang,phone,bankAccount};
    assert.equal(renderToStaticMarkup(<SuperAdminCraftsmanContact {...props} isSuperAdmin={false}/>),'');
    const markup=renderToStaticMarkup(<SuperAdminCraftsmanContact {...props} isSuperAdmin/>);
    assert.ok(markup.includes(phone));assert.ok(markup.includes(bankAccount));
  }
});
test('missing bank details are explicit and stored values cannot inject markup',()=>{
  const missing=renderToStaticMarkup(<SuperAdminCraftsmanContact lang="ka" isSuperAdmin/>);
  assert.ok(missing.includes('არ არის მითითებული'));
  const escaped=renderToStaticMarkup(<SuperAdminCraftsmanContact lang="ka" isSuperAdmin bankAccount="<script>fixture</script>"/>);
  assert.ok(escaped.includes('&lt;script&gt;'));assert.ok(!escaped.includes('<script>'));
});
