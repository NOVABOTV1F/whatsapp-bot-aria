import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeMusic } from './music-recognition.js';

test('music fingerprinting stays off unless explicitly enabled',async()=>{
  const oldMode=process.env.GTMP3_MUSIC_RECOGNITION,oldToken=process.env.AUDD_API_TOKEN;delete process.env.GTMP3_MUSIC_RECOGNITION;process.env.AUDD_API_TOKEN='test-token';let called=false;
  try{assert.equal(await recognizeMusic(Buffer.from('sample'),async()=>{called=true;throw Error('must stay off');}),null);assert.equal(called,false);}finally{if(oldMode===undefined)delete process.env.GTMP3_MUSIC_RECOGNITION;else process.env.GTMP3_MUSIC_RECOGNITION=oldMode;if(oldToken===undefined)delete process.env.AUDD_API_TOKEN;else process.env.AUDD_API_TOKEN=oldToken;}
});

test('paid fingerprinting sends the audio file privately and returns the exact recognized artist/title',async()=>{
  const oldMode=process.env.GTMP3_MUSIC_RECOGNITION,oldToken=process.env.AUDD_API_TOKEN;process.env.GTMP3_MUSIC_RECOGNITION='paid';process.env.AUDD_API_TOKEN='test-only-secret';let request;
  try{const result=await recognizeMusic(Buffer.from('sample-audio'),async(url,options)=>{request={url:String(url),options};return new Response(JSON.stringify({status:'success',result:{title:'Known Song',artist:'Known Artist',album:'Single'}}),{status:200});});assert.equal(request.url,'https://api.audd.io/');assert.equal(request.options.method,'POST');assert.equal(request.options.body.get('api_token'),'test-only-secret');assert.equal(request.options.body.get('file').name,'aria-gtmp3-sample.mp3');assert.deepEqual(result,{title:'Known Song',artist:'Known Artist',album:'Single',source:'AudD'});}finally{if(oldMode===undefined)delete process.env.GTMP3_MUSIC_RECOGNITION;else process.env.GTMP3_MUSIC_RECOGNITION=oldMode;if(oldToken===undefined)delete process.env.AUDD_API_TOKEN;else process.env.AUDD_API_TOKEN=oldToken;}
});

test('fingerprinting skips oversized samples and safely handles provider failures',async()=>{
  const oldMode=process.env.GTMP3_MUSIC_RECOGNITION,oldToken=process.env.AUDD_API_TOKEN;process.env.GTMP3_MUSIC_RECOGNITION='paid';process.env.AUDD_API_TOKEN='test-only-secret';let called=false;
  try{assert.equal(await recognizeMusic(Buffer.alloc(8*1024*1024+1),async()=>{called=true;}),null);assert.equal(called,false);assert.equal(await recognizeMusic(Buffer.from('small'),async()=>new Response('blocked',{status:503})),null);}finally{if(oldMode===undefined)delete process.env.GTMP3_MUSIC_RECOGNITION;else process.env.GTMP3_MUSIC_RECOGNITION=oldMode;if(oldToken===undefined)delete process.env.AUDD_API_TOKEN;else process.env.AUDD_API_TOKEN=oldToken;}
});
