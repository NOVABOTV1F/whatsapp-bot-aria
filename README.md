# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu patterned on the supplied DILZ BOT screenshots, custom commands, local games, optional DKEY-backed AI, safe direct-media sending, local sticker/image/video processing and public search adapters.

## Install on Kalo (Node.js 22)

1. Set the app/runtime to **Node.js 22**.
2. Upload/extract this project ZIP into the app folder.
3. Run `npm install`.
4. Copy `.env.example` to `.env` on the server; fill in your own values privately. At minimum set `BOT_PREFIX=.` and `OWNER_NUMBER` (digits with country code, e.g. 62…); no API credentials are needed for local features. Optional AI credentials go only in server `.env` as `DKEY_API_KEY`. **Never upload `.env` to GitHub or send secrets in chat.**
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
- `.artikan <text>`: translate to Indonesian through Google Translate's public endpoint; availability/rate limits depend on that service.
- `.kamus <word>`: English dictionary lookup via dictionaryapi.dev (where available).
- `.open` / `.close`: group settings, only if the bot and requesting user are group admins.
- `.ai`, `.gpt`, `.deepseek`, `.flash`, `.glm`: optional DKEY chat. Credentials stay in `.env`; model availability/charges depend on the DKEY account. `.glm` requires a valid `AI_MODEL_GLM` model in `.env`.
- `.link`: supported public direct files from allowlisted HTTPS hosts (default raw.githubusercontent.com), max 25 MB. This is not a TikTok/YouTube downloader.
- `.play` can return Apple iTunes Search preview links/audio if an item is available; it does not download YouTube/TikTok media. Lyrics are not fetched and output says “no lirik”. `.tt` currently provides a search link but does not download/send a TikTok video.
- `.genefoto` needs a compatible locally hosted image model/service, which is not connected.
- `.infocuaca <adm4>` queries the official BMKG open forecast API using an Indonesian village/ward administrative code. BMKG is named in the response. Obtain the location's `adm4` first (BMKG's documented example: `31.71.03.1001`). The feed covers three days in three-hour slots, updates twice daily, and permits 60 requests/minute/IP; non-Indonesian places are unsupported.
- `.nolink` and `.nohina` are heuristic in-memory toggles; state resets after restart, and link removal requires bot-admin privileges. `.nosa18+` does not reliably identify or delete adult/sighing stickers. `.noubhpgm` does not restore group descriptions. Do not rely on these as comprehensive moderation.

## Notes

Free operation is not guaranteed for third-party services, mobile data, hosting, DKEY usage, or quotas. No live WhatsApp/Kalo session was used to test this build. Baileys is unofficial; account restrictions may apply. Process/share only media you have permission to use. `npm run check` verifies source and local tests, not external APIs or live WhatsApp behavior.
