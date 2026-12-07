import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaffChatAdministrators, StaffChatAdministratorContact } from './StaffChatAdministrators.js';

test('full phone, call link and accessible green indicator render in every language', () => {
  const administrator = { code: '012345', phone: '+995555000001', online: true, lastCabinetAt: '2026-12-07T08:15:00.000Z' };
  for (const lang of ['ka', 'ru', 'en'] as const) {
    const html = renderToStaticMarkup(<StaffChatAdministrators administrators={[administrator]} lang={lang} />);
    assert.ok(html.includes(administrator.code)); assert.ok(html.includes(administrator.phone));
    assert.ok(html.includes(`href="tel:${administrator.phone}"`));
    assert.ok(html.includes('bg-emerald-400')); assert.ok(html.includes('role="status"'));
    assert.match(html, /datetime="2026-12-07T08:15:00[.]000Z"/i);
    assert.ok(html.includes('12:15 (UTC+4)'));
    const noLogin = renderToStaticMarkup(<StaffChatAdministrators administrators={[{ ...administrator, lastCabinetAt: null }]} lang={lang} />);
    assert.ok(!noLogin.includes('<time'));
    assert.ok(noLogin.includes({ ka: 'არ დაფიქსირებულა', ru: 'нет записи', en: 'Not recorded' }[lang]));
    assert.ok(html.includes('break-all')); assert.ok(!html.includes('truncate'));
    const offline = renderToStaticMarkup(<StaffChatAdministratorContact administrator={{ ...administrator, online: false }} lang={lang} />);
    assert.ok(offline.includes('bg-slate-600')); assert.ok(!offline.includes('bg-emerald-400'));
  }
});
