import test from 'node:test';
import assert from 'node:assert/strict';
import { handleMessages } from './handlers.js';
import { setOwnerOtpTransportForTest, resetOwnerOtpForTest } from './owner-otp.js';
const keys=['OWNER_EMAIL','GMAIL_USER','GMAIL_APP_PASSWORD','OWNER_NUMBER','OTP_LENGTH','OTP_EXPIRY_MINUTES','OTP_MAX_ATTEMPTS'];
test('.otp_gmail works without exposing the owner email, .code:<OTP> verifies, and non-owners are denied',async()=>{
 const old=Object.fromEntries(keys.map(key=>[key,process.env[key]])),sent=[],mails=[];
 Object.assign(process.env,{OWNER_EMAIL:'owner@example.com',GMAIL_USER:'aria-test@gmail.com',GMAIL_APP_PASSWORD:'test-only-password',OTP_LENGTH:'10',OTP_EXPIRY_MINUTES:'5',OTP_MAX_ATTEMPTS:'2'});
 setOwnerOtpTransportForTest(()=>({sendMail:async mail=>mails.push(mail),close(){}}));
 const sock={sendMessage:async(jid,content)=>{sent.push({jid,content});}};
 try{
  await handleMessages(sock,[{key:{remoteJid:'6280000000000@s.whatsapp.net'},message:{conversation:'.otp_gmail'}}]);
  assert.match(sent.at(-1).content.text,/hanya tersedia di chat pribadi owner/i);assert.equal(mails.length,0);
  await handleMessages(sock,[{key:{remoteJid:'6285194654911@s.whatsapp.net'},message:{conversation:'.otp_gmail'}}]);
  assert.match(sent.at(-1).content.text,/OTP berhasil dikirim/i);assert.equal(mails.length,1);assert.equal(mails[0].to,'owner@example.com');
  const code=mails[0].text.match(/: ([A-Z0-9]{10})/)[1];
  await handleMessages(sock,[{key:{remoteJid:'6285194654911@s.whatsapp.net'},message:{conversation:`.code:${code}`}}]);
  assert.match(sent.at(-1).content.text,/OTP benar/i);
 }finally{resetOwnerOtpForTest();for(const key of keys){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}}
});
