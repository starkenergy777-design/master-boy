import assert from 'node:assert/strict';
import {test} from 'node:test';
import {providerInput} from './agent-provider-privacy.js';
import {publicDraftFields} from './private-craftsman-draft.js';

test('provider keeps operational facts while omitting private fields and text',()=>{
  const input=providerInput(JSON.stringify({records:{items:[{
    name:'Fixture',owner_phone:'+995555012345',bankAccount:'GE00BG0000000000000001',
    status:'ACTIVE',expiresAt:'2030-01-01T10:00:00Z',address:'fixture address',
    notes:'555 01 23 45, GE00 BG00 0000 0000 0000 01, test@example.invalid',
  }]},registrationDrafts:{anything:'private draft'},overview:{phone:0,activeCraftsmen:1}}));
  for(const needle of ['555012345','555 01 23 45','GE00','example.invalid','fixture address','private draft'])assert.ok(!input.includes(needle));
  assert.deepEqual(JSON.parse(input).records.items[0],{
    name:'Fixture',status:'ACTIVE',expiresAt:'2030-01-01T10:00:00Z',notes:'[private phone], [private account], [private email]',
  });
  assert.equal(JSON.parse(input).overview.activeCraftsmen,1);
});

test('draft only preserves resumable profile inputs, never passwords or payment/OTP proofs',()=>{
  assert.deepEqual(publicDraftFields({
    name:'Fixture',phoneVisible:false,cityId:'city-test',photoUrl:'',password:'never retain',checkoutProof:'never retain',
    registrationSmsProof:'never retain',other:{password:'never retain'},workingHours:{monday:'09:00-17:00',tuesday:null,secret:'never retain'},
  }),{name:'Fixture',phoneVisible:false,cityId:'city-test',photoUrl:'',workingHours:{monday:'09:00-17:00',tuesday:null}});
});
