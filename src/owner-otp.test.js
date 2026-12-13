import test from 'node:test';
import assert from 'node:assert/strict';
import {requestOwnerOtp,verifyOwnerOtp,isOwnerOtpVerified,resetOwnerOtpForTest} from './owner-otp.js';
const keys=['GMAIL_USER','GMAIL_APP_PASSWORD','OWNER_EMAIL','OWNER_NUMBER','OTP_LENGTH','OTP_MAX_ATTEMPTS','OTP_EXPIRY_MINUTES'];
function preserve(){return Object.fromEntries(keys.map(k=>[k,process.env[k]]));}
function restore(old){for(const k of keys){if(old[k]===undefined)delete process.env[k];else process.env[k]=old[k];}resetOwnerOtpForTest();}
test('rejects nonowner, group chat and mismatched email before connecting SMTP',async()=>{const old=preserve();Object.assign(process.env,{GMAIL_USER:'raran6610@gmail.com',GMAIL_APP_PASSWORD:'dummy-test-only',OWNER_EMAIL:'owner@example.com',OWNER_NUMBER:'628123456789'});try{await assert.rejects(requestOwnerOtp({number:'628000000000@s.whatsapp.net',email:'owner@example.com',jid:'628000000000@s.whatsapp.net'}),/bukan owner/);await assert.rejects(requestOwnerOtp({number:'628123456789@s.whatsapp.net',email:'owner@example.com',jid:'123@g.us'}),/chat pribadi/);await assert.rejects(requestOwnerOtp({number:'628123456789@s.whatsapp.net',email:'wrong@example.com',jid:'628123456789@s.whatsapp.net'}),/tidak cocok/);}finally{restore(old);}});
test('code cannot authenticate without an issued OTP session',()=>{assert.equal(verifyOwnerOtp('628123456789@s.whatsapp.net','AB12CD34EF'),false);assert.equal(isOwnerOtpVerified('628123456789@s.whatsapp.net'),false);});
