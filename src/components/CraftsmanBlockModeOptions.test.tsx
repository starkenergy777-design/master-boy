import assert from 'node:assert/strict';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {CraftsmanBlockModeOptions} from './CraftsmanBlockModeOptions.js';

test('block picker renders two non-submitting options, with collateral warning only in full mode',()=>{
  const partial=renderToStaticMarkup(<CraftsmanBlockModeOptions lang="ka" mode="partial" onChange={()=>{}}/>);
  assert.equal((partial.match(/type="button"/g)??[]).length,2);
  assert.match(partial,/aria-pressed="true"[^>]*>ნაწილობრივი დაბლოკვა/);
  assert.match(partial,/aria-pressed="false"[^>]*>სრული დაბლოკვა/);
  assert.match(partial,/სხვას წვდომას არ შეუზღუდავს/);
  const full=renderToStaticMarkup(<CraftsmanBlockModeOptions lang="ka" mode="full" onChange={()=>{}}/>);
  assert.match(full,/aria-pressed="true"[^>]*>სრული დაბლოკვა/);
  assert.match(full,/იმავე IP-ით მოსარგებლე სხვა ადამიანებიც ვერ შემოვლენ/);
});
