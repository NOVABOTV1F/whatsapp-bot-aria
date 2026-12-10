import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { handleMessages } from './handlers.js';
import { maskKey } from './private-keys.js';
const makeSock=sent=>({sendMessage:async(...args)=>{sent.push(args);return{key:{id:`m${sent.length}`}}}});
test('owner command is owner-only and never reveals an unmasked credential',async()=>{
 const previous=process.env.OWNER_NUMBER,previousKey=process.env.DKEY_API_KEY;
 process.env.OWNER_NUMBER='628765432100';process.env.DKEY_API_KEY='dkeysk-test-hidden-secret-value';
 const sent=[];const sock=makeSock(sent);
 try{
  await handleMessages(sock,[{key:{remoteJid:'628765432100@s.whatsapp.net'},message:{conversation:'.owner'}}]);
  assert.match(sent.at(-1)[1].text,/DKEY:/);assert.equal(sent.at(-1)[1].text.includes(process.env.DKEY_API_KEY),false);assert.match(sent.at(-1)[1].text,/dkey…alue/);
  await handleMessages(sock,[{key:{remoteJid:'628111111111@s.whatsapp.net'},message:{conversation:'.owner'}}]);
  assert.match(sent.at(-1)[1].text,/ditolak/i);
  assert.equal(maskKey('short'),'belum disetel');
 }finally{if(previous===undefined)delete process.env.OWNER_NUMBER;else process.env.OWNER_NUMBER=previous;if(previousKey===undefined)delete process.env.DKEY_API_KEY;else process.env.DKEY_API_KEY=previousKey;}
});

test('private key command refuses chat-supplied key values',async()=>{
 const previous=process.env.OWNER_NUMBER,previousKey=process.env.DKEY_API_KEY;
 process.env.OWNER_NUMBER='628765432100';process.env.DKEY_API_KEY='kept-private-env-value';
 const sent=[];
 try{
  await handleMessages(makeSock(sent),[{key:{remoteJid:'628765432100@s.whatsapp.net'},message:{conversation:'.newkey-dkey do-not-save-this'}}]);
  assert.match(sent.at(-1)[1].text,/secure server environment/i);assert.equal(process.env.DKEY_API_KEY,'kept-private-env-value');assert.equal(sent.at(-1)[1].text.includes('do-not-save-this'),false);
 }finally{if(previous===undefined)delete process.env.OWNER_NUMBER;else process.env.OWNER_NUMBER=previous;if(previousKey===undefined)delete process.env.DKEY_API_KEY;else process.env.DKEY_API_KEY=previousKey;}
});
