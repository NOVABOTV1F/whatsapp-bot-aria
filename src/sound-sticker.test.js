import test from 'node:test';
import assert from 'node:assert/strict';
import { proto } from '@whiskeysockets/baileys';
import { patchBaileysProto, Sticker } from 'wa-sticker-formatter';
test('sound sticker API and Baileys proto patch are available',()=>{
 assert.equal(typeof Sticker.prototype.toSoundSticker,'function');
 assert.equal(typeof patchBaileysProto,'function');
 assert.doesNotThrow(()=>patchBaileysProto(proto));
});
