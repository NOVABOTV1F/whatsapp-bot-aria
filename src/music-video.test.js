import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { createMusicAnimation, parseSyncedLyrics, probeAudioMetadata, flowerVariantAt, flowerPaletteAt } from './music-video.js';

function makeWav(seconds=3) {
  const rate=8000, samples=rate*seconds, data=Buffer.alloc(samples*2), header=Buffer.alloc(44+data.length);
  for(let i=0;i<samples;i++)data.writeInt16LE(Math.round(Math.sin(2*Math.PI*440*i/rate)*7000),i*2);
  header.write('RIFF',0);header.writeUInt32LE(36+data.length,4);header.write('WAVEfmt ',8);header.writeUInt32LE(16,16);header.writeUInt16LE(1,20);header.writeUInt16LE(1,22);header.writeUInt32LE(rate,24);header.writeUInt32LE(rate*2,28);header.writeUInt16LE(2,32);header.writeUInt16LE(16,34);header.write('data',36);header.writeUInt32LE(data.length,40);data.copy(header,44);return header;
}

test('music visualizer renders animated flowers, displays timestamped lyrics and keeps original audio in sync',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'aria-music-test-'));
  try{
    const lrc=`[00:00.00]Bunga mekar di malam\n[00:01.50]Nada bergerak bersama`;const result=await createMusicAnimation(makeWav(),{title:'Lagu Uji',artist:'ARIA',lyrics:lrc,tempRoot:dir});
    assert.ok(result.buffer.length>1000);assert.equal(result.buffer.subarray(4,8).toString(),'ftyp');assert.equal(result.hasLyrics,true);assert.equal(result.lyrics,lrc);assert.equal(result.fps,15);assert.equal(result.flowerAnimation,true);assert.equal(result.flowerColor,'AMBER');
    const file=path.join(dir,'result.mp4');await fs.writeFile(file,result.buffer);
    const probe=spawnSync(process.env.FFPROBE_PATH||'ffprobe',['-v','error','-show_entries','format=duration:stream=codec_type,width,height','-of','json',file],{encoding:'utf8'});
    assert.equal(probe.status,0);const data=JSON.parse(probe.stdout);assert.ok(data.streams.some(x=>x.codec_type==='audio'));const video=data.streams.find(x=>x.codec_type==='video');assert.ok(video);assert.equal(video.width,1024);assert.equal(video.height,576);assert.ok(Math.abs(Number(data.format.duration)-3)<0.25);
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('music visualizer refuses non-audio input',async()=>{await assert.rejects(()=>createMusicAnimation(Buffer.from('not audio')),/tidak valid|tidak ditemukan/i);});

test('LRC parser keeps timestamp order, repeated timestamps and ignores metadata-only rows',()=>{const rows=parseSyncedLyrics('[ar:Artist]\n[offset:-500]\n[00:01.20][00:03.40]First line\n[00:02.00]Second line',5);assert.deepEqual(rows,[{time:1.2,text:'First line'},{time:2,text:'Second line'},{time:3.4,text:'First line'}]);});

test('audio metadata probe safely returns an empty result for untagged WAV',()=>{const result=probeAudioMetadata(makeWav());assert.equal(result.title,'');assert.equal(result.artist,'');});

test('one cosmos flower remains throughout the clip while a single color theme cycles by request',()=>{assert.equal(flowerVariantAt(0),'COSMOS');assert.equal(flowerVariantAt(8),'COSMOS');assert.equal(flowerVariantAt(24),'COSMOS');assert.deepEqual([0,1,2,3,4,5].map(i=>flowerPaletteAt(i).name),['AMBER','CORAL','ROSE','MAGENTA','GOLD','AMBER']);assert.notEqual(flowerPaletteAt(0).hueShift,flowerPaletteAt(1).hueShift);});

test('the only active flower sprite is the reference cosmos, with transparent edges',async()=>{const file=new URL('../assets/gtmp3-flowers/cosmos.png',import.meta.url),image=sharp(await fs.readFile(file)),meta=await image.metadata();assert.equal(meta.width,512);assert.equal(meta.height,512);assert.equal(meta.channels,4);const stats=await image.stats();assert.ok(stats.channels[3].min===0&&stats.channels[3].max===255);});
