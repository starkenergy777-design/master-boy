import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaffChatAdministrators, StaffChatAdministratorContact } from './StaffChatAdministrators.js';

test('full phone, call link and accessible green indicator render in every language', () => {
  const administrator = { code: '012345', phone: '+995555000001', online: true };
  for (const lang of ['ka', 'ru', 'en'] as const) {
    const html = renderToStaticMarkup(<StaffChatAdministrators administrators={[administrator]} lang={lang} />);
    assert.ok(html.includes(administrator.code)); assert.ok(html.includes(administrator.phone));
    assert.ok(html.includes(`href="tel:${administrator.phone}"`));
    assert.ok(html.includes('bg-emerald-400')); assert.ok(html.includes('role="status"'));
    assert.ok(html.includes('break-all')); assert.ok(!html.includes('truncate'));
    const offline = renderToStaticMarkup(<StaffChatAdministratorContact administrator={{ ...administrator, online: false }} lang={lang} />);
    assert.ok(offline.includes('bg-slate-600')); assert.ok(!offline.includes('bg-emerald-400'));
  }
});
