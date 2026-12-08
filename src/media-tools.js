import sharp from 'sharp';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_INPUT = 20 * 1024 * 1024;
const MAX_DURATION = 60;
const tempDir = path.resolve('data/media');
await fs.mkdir(tempDir, { recursive: true });

export async function createBratSticker(text) {
  const value = String(text || '').trim().slice(0, 160);
  if (!value) throw new Error('Ketik .brat <teks>.');
  const escaped = value.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const lines = escaped.match(/.{1,18}(?:\s|$)|.{1,18}/g)?.slice(0, 7) || [escaped];
  const tspans = lines.map((line, i) => `<tspan x="256" dy="${i ? 60 : 0}">${line.trim()}</tspan>`).join('');
  return sharp(Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="#8acb58"/><text x="256" y="${256-(lines.length-1)*30}" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="52" font-weight="900" fill="#111">${tspans}</text></svg>`)).webp({quality:85}).toBuffer();
}

export async function upscaleImage(input) {
  const data = Buffer.from(input);
  if (!data.length || data.length > MAX_INPUT) throw new Error('Foto kosong atau terlalu besar (batas 20 MB).');
  const meta = await sharp(data, {limitInputPixels: 40_000_000}).metadata();
  if (!meta.width || !meta.height || !['jpeg','png','webp'].includes(meta.format)) throw new Error('Format foto harus JPG, PNG, atau WEBP.');
  return sharp(data, {limitInputPixels: 40_000_000}).rotate().resize({width: Math.min(2048, Math.max(meta.width, meta.height) * 2), height: Math.min(2048, Math.max(meta.width, meta.height) * 2), fit:'inside', withoutEnlargement:false}).jpeg({quality:93}).toBuffer();
}

function runFfmpeg(args, timeoutMs=90000) {
  return new Promise((resolve,reject)=>{
    const proc=spawn(process.env.FFMPEG_PATH||'ffmpeg',args,{stdio:['ignore','ignore','pipe']});
    let stderr=''; proc.stderr.on('data',d=>{stderr+=d.toString().slice(-2000);});
    const timer=setTimeout(()=>{proc.kill('SIGKILL');reject(new Error('Pemrosesan media timeout.'));},timeoutMs);
    proc.once('error',e=>{clearTimeout(timer);reject(new Error(`ffmpeg tidak tersedia: ${e.message}`));});
    proc.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(new Error(stderr.includes('No such file')?'Tidak dapat memproses video.':'Konversi media gagal.'));});
  });
}

export async function stickerFromVideo(input) {
  const data=Buffer.from(input); if(!data.length||data.length>MAX_INPUT) throw new Error('Video kosong atau terlalu besar (batas 20 MB).');
  const source=path.join(tempDir,`${randomUUID()}.mp4`),out=path.join(tempDir,`${randomUUID()}.webp`);
  try { await fs.writeFile(source,data,{mode:0o600,flag:'wx'}); await runFfmpeg(['-y','-i',source,'-t',String(MAX_DURATION),'-vf','fps=15,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000','-loop','0','-an','-vcodec','libwebp','-lossless','0','-q:v','70','-preset','default',out]); const webp=await fs.readFile(out); if(webp.length>1024*1024)throw new Error('Sticker melebihi 1 MB.'); return webp; }
  finally { await fs.unlink(source).catch(()=>{}); await fs.unlink(out).catch(()=>{}); }
}

export async function extractVideoAudio(input) {
 const data=Buffer.from(input); if(!data.length||data.length>MAX_INPUT) throw new Error('Video kosong atau terlalu besar (batas 20 MB).');
 const source=path.join(tempDir,`${randomUUID()}.mp4`),out=path.join(tempDir,`${randomUUID()}.mp3`);
 try { await fs.writeFile(source,data,{mode:'600',flag:'wx'}); await runFfmpeg(['-y','-i',source,'-t',String(MAX_DURATION),'-vn','-acodec','libmp3lame','-b:a','128k',out],90000); const audio=await fs.readFile(out);if(audio.length>8*1024*1024)throw new Error('Audio hasil terlalu besar.');return audio; }
 finally { await fs.unlink(source).catch(()=>{}); await fs.unlink(out).catch(()=>{}); }
}

export async function improveVideo(input) {
 const data=Buffer.from(input); if(!data.length||data.length>MAX_INPUT) throw new Error('Video kosong atau lebih dari 20 MB.');
 const source=path.join(tempDir,`${randomUUID()}.mp4`),out=path.join(tempDir,`${randomUUID()}.mp4`);
 try { await fs.writeFile(source,data,{mode:0o600,flag:'wx'}); await runFfmpeg(['-y','-i',source,'-t',String(MAX_DURATION),'-vf','scale=1280:720:force_original_aspect_ratio=decrease:flags=lanczos,pad=1280:720:(ow-iw)/2:(oh-ih)/2','-c:v','libx264','-preset','veryfast','-crf','20','-c:a','aac','-b:a','128k','-movflags','+faststart',out],120000); return await fs.readFile(out); }
 finally { await fs.unlink(source).catch(()=>{}); await fs.unlink(out).catch(()=>{}); }
}
