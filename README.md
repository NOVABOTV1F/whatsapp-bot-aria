# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu patterned on the supplied DILZ BOT screenshots, custom commands, local games, optional DKEY-backed AI, NaZe-backed image and media downloads, local sticker/image/video processing and public search adapters.

## Install on Kalo (Node.js 22)

1. Set the app/runtime to **Node.js 22**.
2. Upload/extract this project ZIP into the app folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env` on the server; fill in your own values privately. At minimum set `BOT_PREFIX=.` and `OWNER_NUMBER` (digits with country code, e.g. 62…); no API credentials are needed for local features. Optional DKEY AI credentials go only in server `.env` as `DKEY_API_KEY`; NaZe-backed image/download commands need `NAZE_API_KEY` from your own NaZe account. Put it in `.env` on the server only. **Never upload `.env` to GitHub or paste API keys in chat. If a key was pasted in chat, revoke/rotate it in NaZe first.**
5. Run `npm run check` once, then run `npm start`.
6. In the console, enter the WhatsApp number with country code. Use WhatsApp → Linked devices → Link a device → Link with phone number, then enter the pairing code printed in the console. QR login is not used.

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
- `.tt <URL>`: with `NAZE_API_KEY`, requests and sends only the video through NaZe `/download/9xbuddy`. Supported source URLs are TikTok, YouTube, and Twitter/X; files are limited to 25 MB. Endpoint access, quota, and response compatibility depend on the NaZe account/service; the API has not been live-tested.
- `.genefoto <prompt>`: request an image from NaZe Aiseek image API; requires `NAZE_API_KEY`. Result may be an image file or recognized HTTPS image URL; other response formats will be rejected with a message.
- `.infocuaca <adm4>` queries the official BMKG open forecast API using an Indonesian village/ward administrative code. BMKG is named in the response. Obtain the location's `adm4` first (BMKG's documented example: `31.71.03.1001`). The feed covers three days in three-hour slots, updates twice daily, and permits 60 requests/minute/IP; non-Indonesian places are unsupported.
- `.nolink` and `.nohina` are heuristic in-memory toggles; state resets after restart, and link removal requires bot-admin privileges. `.nosa18+` does not reliably identify or delete adult/sighing stickers. `.noubhpgm` does not restore group descriptions. Do not rely on these as comprehensive moderation.

## Notes

Free operation is not guaranteed for third-party services, mobile data, hosting, DKEY usage, or quotas. No live WhatsApp/Kalo session was used to test this build. NaZe API endpoints require the user's own key in `NAZE_API_KEY`; verify your account's quota/tier in NaZe dashboard. Baileys is unofficial; account restrictions may apply. Process/share only media you have permission to use. `npm run check` verifies source and local tests, not external APIs or live WhatsApp behavior.
