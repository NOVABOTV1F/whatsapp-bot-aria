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
- `.sa`: makes a silent animated WebP sticker from a video (ffmpeg). WhatsApp stickers cannot contain playable audio. Sound is not attached and the bot does not detect sighing/moaning or classify adult audio.
- `.search <query>` and `.ytscan <query>`: public Google/YouTube search extraction with a fallback link. Public pages can block/alter scraping; no API key is embedded. YouTube top-15 extraction may be incomplete due upstream page changes.
- `.artikan <text>`: translate to Indonesian through Google Translate's public endpoint; availability/rate limits are controlled by that external service.
- `.kamus <word>`: English dictionary lookup via dictionaryapi.dev (where available).
- `.open` / `.close`: group settings, only if the bot and requesting user are group admins.
- `.ai`, `.gpt`, `.deepseek`, `.flash`, `.glm`: optional DKEY chat. Credentials stay in `.env`; model availability and any charge depend on DKEY account. `.glm` requires a valid `AI_MODEL_GLM` model in `.env`.
- `.link`: sends supported public direct files from allowlisted HTTPS hosts (default raw.githubusercontent.com), max 25 MB. This is not a TikTok/YouTube downloader.
- `.play` can return Apple iTunes Search preview links/audio where an item is available; it does not download media from YouTube/TikTok. Lyrics are not fetched, and results say “no lirik”. `.tt` currently provides a search link but does not download and send the TikTok video.
- `.genefoto` cannot generate images without a compatible locally hosted model/service.
- `.infocuaca <adm4>` queries the official BMKG open forecast feed using a village/urban-ward administrative code, returns available forecast slots, and attributes BMKG as the data source. Find the `adm4` code for the desired village/ward before use. BMKG documents 3-day forecasts in 3-hour slots, updates twice daily and a rate limit of 60 requests per minute per IP. Non-Indonesian locations are not covered by this endpoint.
- `.nolink` and `.nohina` have basic in-memory toggles (`.nolink off` / `.nohina off` to disable), but the link/insult patterns are heuristic, settings reset at restart, and link deletion requires bot-admin privileges. `.nosa18+` only reports stickers; it cannot reliably identify sighing/adult content or auto-delete. `.noubhpgm` does not restore group descriptions because a dependable change-audit hook is not implemented. Do not rely on these as comprehensive moderation.

## Notes

Free operation is not guaranteed for third-party services, mobile data, hosting, DKEY usage, or account quotas. Features are not tested against a live WhatsApp session here. Baileys is an unofficial client; account restrictions may apply. Obtain permission to process and share media. Review `npm run check`; it checks source syntax and local tests, not provider availability or WhatsApp behavior.
