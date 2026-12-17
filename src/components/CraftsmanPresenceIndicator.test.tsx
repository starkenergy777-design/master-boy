import assert from 'node:assert/strict';
import {test} from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CraftsmanPresenceIndicator} from './CraftsmanPresenceIndicator.js';
test('green LED only for online craftsman, last observed visit in Tbilisi time otherwise',()=>{
  for(const lang of ['ka','ru','en'] as const){
    const presence={id:'cm-test',online:true,lastSeenAt:'2026-12-17T08:15:00.000Z'};
    const online=renderToStaticMarkup(<CraftsmanPresenceIndicator lang={lang} presence={presence}/>);
    assert.match(online,/data-craftsman-presence="online"/);
    assert.match(online,/bg-emerald-400/);
    assert.doesNotMatch(online,/<time/);
    const offline=renderToStaticMarkup(<CraftsmanPresenceIndicator lang={lang} presence={{...presence,online:false}}/>);
    assert.match(offline,/data-craftsman-presence="offline"/);
    assert.match(offline,/12:15/);
    assert.match(offline,/dateTime="2026-12-17T08:15:00.000Z"/i);
    assert.doesNotMatch(offline,/bg-emerald-400/);
    const missing=renderToStaticMarkup(<CraftsmanPresenceIndicator lang={lang} presence={{...presence,online:false,lastSeenAt:null}}/>);
    assert.doesNotMatch(missing,/<time/);
    assert.match(renderToStaticMarkup(<CraftsmanPresenceIndicator lang={lang}/>),/data-craftsman-presence="unknown"/);
  }
});
