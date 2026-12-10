import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createSoundSticker } from './media-tools.js';
test('creates a native audio-backed sticker from a video with sound',async()=>{
 const path='/tmp/aria-sound-sticker-test.mp4';
 await new Promise((resolve,reject)=>{const p=spawn(process.env.FFMPEG_PATH||'ffmpeg',['-y','-f','lavfi','-i','testsrc=size=320x240:rate=15:duration=3','-f','lavfi','-i','sine=frequency=440:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-shortest',path]);p.once('error',reject);p.once('close',c=>c===0?resolve():reject(Error(`ffmpeg exit ${c}`)));});
 try{const sound=await createSoundSticker(await fs.readFile(path));assert.equal(sound.isAnimated,true);assert.ok(sound.sticker.length>0);assert.ok(sound.audio.length>0);assert.equal(sound.seconds,3);assert.equal(sound.waveform.length,64);}finally{await fs.unlink(path).catch(()=>{});}
});
