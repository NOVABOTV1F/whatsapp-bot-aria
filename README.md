# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu patterned on the supplied DILZ BOT screenshots, custom commands, local games, optional DKEY-backed AI, NaZe-backed image and media downloads, local sticker/image/video processing and public search adapters.

## Install on Kalo (Node.js 22)

1. Set the app/runtime to **Node.js 22**.
2. Upload/extract this project ZIP into the app folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env` on the server; fill in your own values privately. At minimum set `BOT_PREFIX=.` and `OWNER_NUMBER` (digits with country code, e.g. 62…); no API credentials are needed for local features. Optional DKEY AI credentials go only in server `.env` as `DKEY_API_KEY`; NaZe-backed image/download commands need `NAZE_API_KEY` from your own NaZe account. Put it in `.env` on the server only. **Never upload `.env` to GitHub or paste API keys in chat. If a key was pasted in chat, revoke/rotate it in NaZe first.**
5. Run `npm run check` once, then run `npm start`.
6. In the console, enter the WhatsApp number with country code. Use WhatsApp → Linked devices → Link a device → Link with phone number, then enter the pairing code printed in the console. QR login is not used.

## Install by SSH on a Linux server or in Termux

### Linux VPS over SSH (best option for genuine 24/7 service)

Connect from your phone/PC: `ssh USER@SERVER_IP`. On Ubuntu/Debian, install Node.js 22 (or select it from the hosting panel), then run:

```sh
sudo apt update && sudo apt install -y git curl
# Install Node.js 22 using your distro's trusted NodeSource instructions, then verify:
node -v   # must report v22.x
npm -v
git clone -b aria-feature-continuation https://github.com/NOVABOTV1F/whatsapp-bot-aria.git
cd whatsapp-bot-aria
npm install
cp .env.example .env
nano .env   # set BOT_PREFIX, OWNER_NUMBER, NAZE_API_KEY and other needed values
npm run check
```

Keep the `.env` private. Start the bot under `tmux` so it survives an SSH disconnect:

```sh
sudo apt install -y tmux
tmux new -s aria
npm start
# detach without stopping it: Ctrl+B, then D
# reconnect later: tmux attach -t aria
```

`tmux` survives a terminal disconnect, not a server reboot. For restart-on-boot/crash, use a process manager such as `pm2` (`npm install -g pm2`, then `pm2 start src/index.js --name aria`, `pm2 save`, and `pm2 startup`; run the exact privileged command printed by `pm2 startup`). A VPS must remain powered and network-connected; 24/7 availability depends on its provider.

### Android Termux (best effort, not guaranteed 24/7)

Install Termux from its official F-Droid/GitHub source, open it, then run:

```sh
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git tmux
node -v   # confirm Node.js 22 or later
git clone -b aria-feature-continuation https://github.com/NOVABOTV1F/whatsapp-bot-aria.git
cd whatsapp-bot-aria
npm install
cp .env.example .env
nano .env   # set credentials privately; do not send them in chat
npm run check
tmux new -s aria
npm start
# detach: Ctrl+B, then D; return: tmux attach -t aria
```

On Android, run `termux-wake-lock` while the bot is running and keep the phone charging with network access. Battery optimization, Android/phone vendor process limits, reboots, heat, Wi-Fi/mobile-data drops, and Termux being force-stopped can still interrupt it. Termux on a phone cannot promise reliable 24/7 operation; use a VPS if continuous uptime matters. Pair WhatsApp once using the pairing code printed at startup. Do not share `.env` or the pairing code.

### Owner panel and private API key rotation

Set `OWNER_NUMBER` in `.env` to the bot owner's WhatsApp number with country code (digits only). In a **private chat with the bot**, `.o`, `.aw`, or `.owner` opens the owner panel; it displays only masked key status. To rotate a key from WhatsApp send `.newkey-naze <new NaZe key>` or `.newkey-dkey <new DKEY key>` in that private chat. The bot checks the sender against `OWNER_NUMBER`, deletes the key command message where WhatsApp permits, writes/replaces only `NAZE_API_KEY` or `DKEY_API_KEY` in the server's `.env` with restrictive file permissions, and never echoes the key value. Do not run key commands in groups. The server account must have permission to write the bot's `.env`; if not, update it through SSH privately. Rotate/revoke old keys in the provider dashboard as well.

## Commands implemented

- `.menu`: Aria/DILZ-style welcome card and interactive list. The list includes request features and the original category menus. `.menuall` prints category entries.
- `.ping`: runtime, Node version, memory estimate and prefix.
- `.brat <text>`: local green text sticker (requires native `sharp` installation).
- `.hd`: upscale supported JPG/PNG/WebP image locally (up to 20 MB); enlargement is interpolation, not AI restoration.
- `.hdv`: local ffmpeg transcode to 720p H.264/AAC, up to 60 seconds and 20 MB. This is re-encoding/upscaling, not AI super-resolution. Install ffmpeg on the server. On failure the bot apologizes.
- `.sa`: makes an animated WebP sticker and, if the video contains audio, sends extracted MP3 separately (requires ffmpeg). WhatsApp stickers themselves cannot play audio. The bot does not detect sighing/moaning or classify adult audio.
- `.search <query>` and `.ytscan <query>`: public Google/YouTube search extraction with fallback link. Public pages can block/alter scraping; YouTube top-15 extraction may be incomplete.
- `.ytmusicsearch <title>`: searches YouTube and replies with up to 20 music-video links and channel names. YouTube may return fewer than 20 results or block scraping.
- `.play <URL>`: requests MP3 128 kbps from NaZe and sends the audio; then attempts to find lyrics using free metadata/lyrics sources, sending them if found or `no lirik` otherwise. Requires `NAZE_API_KEY`.
- `.tt <URL>`: with `NAZE_API_KEY`, attempts to fetch both the video through NaZe `/download/9xbuddy` and MP3 128 kbps through `/download/y2meta/mp3`, then sends each successful file separately. Supported sources are TikTok, YouTube, and Twitter/X; each result is limited to 25 MB. If one route fails, the bot still sends the other successful result. Endpoint access, quota, and response compatibility depend on the NaZe account/service; the API has not been live-tested.
- `.genefoto <prompt>`: request an image from NaZe Aiseek image API; requires `NAZE_API_KEY`. Result may be an image file or recognized HTTPS image URL; other response formats will be rejected with a message.
- `.infocuaca <adm4>` queries the official BMKG open forecast API using an Indonesian village/ward administrative code. BMKG is named in the response. Obtain the location's `adm4` first (BMKG's documented example: `31.71.03.1001`). The feed covers three days in three-hour slots, updates twice daily, and permits 60 requests/minute/IP; non-Indonesian places are unsupported.
- `.nolink` and `.nohina` are heuristic in-memory toggles; state resets after restart, and link removal requires bot-admin privileges. `.nosa18+` does not reliably identify or delete adult/sighing stickers. `.noubhpgm` does not restore group descriptions. Do not rely on these as comprehensive moderation.

## Notes

Free operation is not guaranteed for third-party services, mobile data, hosting, DKEY usage, or quotas. No live WhatsApp/Kalo session was used to test this build. NaZe API endpoints require the user's own key in `NAZE_API_KEY`; verify your account's quota/tier in NaZe dashboard. Baileys is unofficial; account restrictions may apply. Process/share only media you have permission to use. `npm run check` verifies source and local tests, not external APIs or live WhatsApp behavior.
