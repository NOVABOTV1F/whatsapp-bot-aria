import test from 'node:test';
import assert from 'node:assert/strict';
import {downloadLocalMp3} from './local-downloader.js';
test('local downloader reports Termux installation instruction when yt-dlp absent',async()=>{const previous=process.env.YT_DLP_PATH;process.env.YT_DLP_PATH='/no/such/aria-yt-dlp';try{await assert.rejects(downloadLocalMp3('https://youtu.be/abc'),/pip install -U/);}finally{if(previous===undefined)delete process.env.YT_DLP_PATH;else process.env.YT_DLP_PATH=previous;}});
test('local downloader rejects host outside downloader allowlist',async()=>{await assert.rejects(downloadLocalMp3('https://example.com/video'),/Host yang didukung/);});
