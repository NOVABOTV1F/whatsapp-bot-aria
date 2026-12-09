import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { storePrivateKey, validatePrivateKey } from './private-keys.js';

const fakeNaze='nz_live_test_key_0123456789';
const fakeDkey='dkeysk-bansos-test_key_0123456789';
const legacyFakeDkey='sk-bansos-test_key_0123456789';
test('owner key format validation does not echo submitted secrets',()=>{
 assert.equal(validatePrivateKey('naze',fakeNaze),null);
 assert.equal(validatePrivateKey('dkey',fakeDkey),null);
 assert.equal(validatePrivateKey('dkey',legacyFakeDkey),null);
 const error=validatePrivateKey('naze',fakeDkey);
 assert.match(error,/prefix/);assert.doesNotMatch(error,new RegExp(fakeDkey));
});
test('key rotation atomically persists a private env file and does not expose key in result',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aria-owner-key-'));
 try{
  const env=path.join(dir,'.env');await fs.writeFile(env,['BOT_PREFIX=.', 'NAZE_API_KEY=oldvalue', 'OTHER=value', ''].join(String.fromCharCode(10)),{mode:0o600});
  const prior=process.env.NAZE_API_KEY;
  const result=await storePrivateKey('naze',fakeNaze,env);
  const file=await fs.readFile(env,'utf8');
  assert.deepEqual(file.split(/\r?\n/).filter(Boolean),['BOT_PREFIX=.',`NAZE_API_KEY=${fakeNaze}`,'OTHER=value']);
  assert.equal((await fs.stat(env)).mode&0o777,0o600);
  assert.deepEqual(result,{env:'NAZE_API_KEY',label:'NaZe'});assert.equal(process.env.NAZE_API_KEY,fakeNaze);
  if(prior===undefined)delete process.env.NAZE_API_KEY;else process.env.NAZE_API_KEY=prior;
 } finally {await fs.rm(dir,{recursive:true,force:true});}
});
test('owner panel commands are owner-only and key rotation is processed in private chat', async()=>{
 const previousOwner=process.env.OWNER_NUMBER,previousNaze=process.env.NAZE_API_KEY;
 process.env.OWNER_NUMBER='628765432100';
 const {handleMessages}=await import('./handlers.js');
 const sent=[];const sock={sendMessage:async(...args)=>{sent.push(args);return{key:{id:'test'}}}};
 try{
  const user={key:{remoteJid:'628765432100@s.whatsapp.net'},message:{conversation:'.o'}};
  await handleMessages(sock,[user]);
  assert.match(sent.at(-1)[1].text,/PANEL OWNER MUTLAK/);
  assert.ok(sent.at(-1)[1].text.includes('.newkey-dkey'));
  assert.doesNotMatch(sent.at(-1)[1].text,/(?:sk-bansos|nz_live)_/);
  sent.length=0;
  await handleMessages(sock,[{key:{remoteJid:'628000000001@s.whatsapp.net'},message:{conversation:'.newkey-naze nz_live_test_key_0123456789'}}]);
  assert.match(sent.at(-1)[1].text,/Akses owner ditolak/);
  sent.length=0;
  await handleMessages(sock,[{key:{remoteJid:'628765432100-1@g.us'},message:{conversation:'.newkey-naze nz_live_test_key_0123456789'}}]);
  assert.match(sent.at(-1)[1].text,/chat pribadi/);
  assert.notEqual(process.env.NAZE_API_KEY,'nz_live_test_key_0123456789');
 } finally {if(previousOwner===undefined)delete process.env.OWNER_NUMBER;else process.env.OWNER_NUMBER=previousOwner;if(previousNaze===undefined)delete process.env.NAZE_API_KEY;else process.env.NAZE_API_KEY=previousNaze;}
});
