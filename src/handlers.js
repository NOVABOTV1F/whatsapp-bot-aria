import { commandGroups, resolveCommand } from './commands.js';
import { categoryFromReply, sendCategory, sendMenu, rememberMenuMedia, rememberOwnerMenuMedia, menuMediaStatus, sendMenuMedia } from './menu.js';
import { askAI, extractAIProvider, selectAIProvider, selectedAIProvider } from './ai.js';
import { createBratSticker, createBratVideo, upscaleImage, stickerFromVideo, extractVideoAudio, createSoundSticker, improveVideo } from './media-tools.js';
import { downloadContentFromMessage, generateWAMessageFromContent, prepareWAMessageMedia } from '@whiskeysockets/baileys';
import { youtubeSearch, googleSearch } from './public-search.js';
import * as nazeApi from './naze-api.js';
import * as localDownloader from './local-downloader.js';
const { downloadNazeVideo, downloadNazeMp3 } = nazeApi;
const { downloadLocalVideo, downloadLocalMp3 } = localDownloader;
const downloaders={nazeVideo:downloadNazeVideo,nazeAudio:downloadNazeMp3,localVideo:downloadLocalVideo,localAudio:downloadLocalMp3};
export function setMediaDownloadersForTest({ nazeVideo, nazeAudio, localVideo, localAudio } = {}) { if(nazeVideo) downloaders.nazeVideo=nazeVideo; if(nazeAudio)downloaders.nazeAudio=nazeAudio; if(localVideo)downloaders.localVideo=localVideo; if(localAudio)downloaders.localAudio=localAudio; }
import { generateHordeImage } from './free-image.js';
import { keySpec, maskKey, storePrivateKey, validatePrivateKey } from './private-keys.js';
const prefix=process.env.BOT_PREFIX||'.';
const byName=new Map(Object.entries(commandGroups).flatMap(([g,cs])=>cs.map(c=>[c.toLowerCase(),g])));
const models={gpt:'🤖 GPT',deepseek:'🧠 DeepSeek',flash:'⚡ Flash',glm:'✨ GLM'};
