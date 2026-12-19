import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createMusicAnimation } from './music-video.js';

function makeWav(seconds=3) {
  const rate=8000, samples=rate*seconds, data=Buffer.alloc(samples*2), header=Buffer.alloc(44+data.length);
  for(let i=0;i<samples;i++)data.writeInt16LE(Math.round(Math.sin(2*Math.PI*440*i/rate)*7000),i*2);
  header.write('RIFF',0);header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);data.copy(header,44);return header;
}

test('music visualizer renders an MP4 with the original audio track muxed and duration aligned',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aria-music-test-'));
  try{
    const result=await createMusicAnimation(makeWav(),{title:'Lagu Uji',artist:'ARIA',tempRoot:dir});
    assert.ok(result.buffer.length>1000);assert.equal(result.buffer.subarray(4,8).toString(),'ftyp');
    const file=path.join(dir,'result.mp4');await fs.writeFile(file,result.buffer);
    const probe=spawnSync(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-show_entries','format=duration','-show_entries','stream=codec_type','-of','json',file],{encoding:'utf8'});
    assert.equal(probe.status,0);const data=JSON.parse(probe.stdout);assert.ok(data.streams.some(x=>x.codec_type==='audio'));assert.ok(data.streams.some(x=>x.codec_type==='video'));assert.ok(Math.abs(Number(data.format.duration)-3)<0.25);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('music visualizer refuses non-audio input',async()=>{await assert.rejects(()=>createMusicAnimation(Buffer.from('not audio')),/tidak valid|tidak ditemukan/i);});
