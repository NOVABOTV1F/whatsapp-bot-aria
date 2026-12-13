import test from 'node:test';
import assert from 'node:assert/strict';
import { requestOwnerOtp, verifyOwnerOtp, isOwnerOtpVerified, resetOwnerOtpForTest } from './owner-otp.js';
function env(){return {GMAIL_USER:'raran6610@gmail.com',GMAIL_APP_PASSWORD:'FAKE_TEST_PASSWORD',OWNER_EMAIL:'owner@example.com',OWNER_NUMBER:'628123456789',OTP_LENGTH:'10',OTP_MAX_ATTEMPTS:'2',OTP_EXPIRY_MINUTES:'5'};}
test('owner OTP rejects nonowner and mismatched email before SMTP',async()=>{const old={...process.env};Object.assign(process.env,env());try{await assert.rejects(requestOwnerOtp({number:'628000000000@s.whatsapp.net',email:'owner@example.com',jid:'628000000000@s.whatsapp.net'}),/bukan owner/);await assert.rejects(requestOwnerOtp({number:'628123456789@s.whatsapp.net',email:'other@example.com',jid:'628123456789@s.whatsapp.net'}),/tidak cocok/);}finally{resetOwnerOtpForTest();for(const k of Object.keys(env()))delete process.env[k];Object.assign(process.env,old);}});
test('OTP verification refuses sessions that were not issued',()=>{assert.equal(verifyOwnerOtp('628123456789@s.whatsapp.net','AB12CD34EF'),false);assert.equal(isOwnerOtpVerified('628123456789@s.whatsapp.net'),false);});
