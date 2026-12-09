# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu patterned on the supplied DILZ BOT screenshots, custom commands, local games, optional DKEY-backed AI, NaZe-backed image and media downloads, local sticker/image/video processing and public search adapters.

## Fast install from GitHub in Termux (phone)

From Termux (phone only as SSH client if using a remote host) or the server console, stop the old bot first. In the existing Git clone, run:

```sh
cd ~/whatsapp-bot-aria
git fetch origin && git reset --hard origin/aria-feature-continuation && git checkout -B aria-feature-continuation origin/aria-feature-continuation && bash setup.sh
```

This replaces tracked source files with the tested branch version; `.env` and `data/auth` are ignored by Git and are not removed. The setup script checks Node.js 22+, fills blank safe defaults in `.env` (prefix and the configured owner/pairing numbers), asks for optional NaZe/DKEY keys without echoing them, installs packages, runs tests and then starts the bot. Secrets are entered only into the local `.env`, never committed to GitHub. Pairing code appears in the bot terminal. If your folder is not a Git clone, clone the feature branch first, `cd` into it, then run `bash setup.sh`.

If `whatsapp-bot-aria` already exists from an earlier clone and fails with a missing-export error, the safe option is to stop it and use a fresh folder name for the clone (for example `whatsapp-bot-aria-new`) then `cd whatsapp-bot-aria-new` before running the setup script. Keep the old `data/auth` private if you need the current linked session; do not publish or delete it accidentally.

## Install on a hosting panel (Kalo/Pterodactyl-style container)

Panel containers commonly run as an unprivileged `container` user. Do **not** use `sudo`, `apt install`, or assume `tmux` is available. Use the panel's file manager, console, and Start/Stop/Restart controls; the panel supervises the bot process.

1. Stop the app in the panel. Upload the latest complete ZIP into a **new/clean app directory** and extract the **whole archive**, not individual source files. Do not edit `menu.js` in the project root: the actual module is `src/menu.js`. The current source exports `categoryFromReply` from that path. Keep an existing `data/auth` directory only if intentionally preserving the paired session; back it up privately before replacing files.
2. Set runtime to **Node.js 22**. Open the panel Console in the project directory and run:
   ```sh
   pwd
   ls -la
   cp .env.example .env
   nano .env
   chmod 600 .env
   ```
   `.env.example` is only the template. The `cp` step creates `.env`; `chmod 600 .env` before that will fail. If `nano` is not installed, use the panel's file editor to create/edit `.env` in the project root.
3. In `.env`, set `BOT_PREFIX=.`, `OWNER_NUMBER=` to the owner's WhatsApp number with country code and digits only, and keep any provider keys in this server-side file only. Save nano with `Ctrl+O`, Enter, then exit with `Ctrl+X`. If the panel offers secret/environment variables, you may set the same names there instead; do not also commit secrets to GitHub.
4. Install/check/start using the panel console:
   ```sh
   npm install
   npm run check
   ```
   Configure the panel's **Startup Command** as `npm start` (or `node src/index.js`), then press **Start** in the panel. Do not run a second copy using the console after the panel has started one.
5. Pair WhatsApp: enter the requested phone number in the app console, then use WhatsApp → Linked devices → Link a device → Link with phone number and enter the pairing code. Keep `data/auth` on persistent storage so restarts retain the session. Never share the pairing code.
6. If you see `does not provide an export named categoryFromReply`, the installed files are mixed or stale: stop the app, extract the latest full ZIP into a clean directory, and confirm `grep -n categoryFromReply src/menu.js` shows an exported function. Do not try editing `menu.js` in the project root. If owner-key tests say `Format key tidak valid`, ensure `src/private-keys.js` is the file from the same ZIP (the validator expects the provider's matching prefix); do not patch several files from different releases by hand.

For reliable all-day operation, confirm the panel plan keeps a worker active and preserves files across restarts. A terminal disconnect is not relevant when the panel runs/supervises the process. Availability still depends on the host and plan.

## Use Termux to SSH into a VPS (bot runs on the VPS)

Termux is only an SSH client in this setup; bot files, `.env`, and WhatsApp session stay on the VPS. In Termux install the SSH client, then connect using the host's supplied account details:

```sh
pkg update -y
pkg install -y openssh
ssh USER@VPS_HOST
```

Once connected, check Node.js with `node -v` (use v22), clone the feature branch and install. A restricted hosting-panel container may not allow cloning or sudo; in that case use its file manager to upload/extract the ZIP and its Startup Command settings instead:

```sh
git clone -b aria-feature-continuation https://github.com/NOVABOTV1F/whatsapp-bot-aria.git
cd whatsapp-bot-aria
cp .env.example .env
nano .env
chmod 600 .env
npm install
npm run check
```

Fill `.env` privately as above. Pair once when starting. If the VPS gives you a regular shell with permission to install packages, you can use `tmux` or PM2 as its provider allows. A restricted hosting container may block `sudo` and lack `tmux`—in that case use the hosting panel's Startup Command and Start/Restart controls, not `sudo apt`.

### Run directly in Termux on an Android phone (not a VPS)

```sh
pkg update -y && pkg upgrade -y
pkg install -y nodejs-lts git
# Confirm `node -v` is v22 or later, then:
git clone -b aria-feature-continuation https://github.com/NOVABOTV1F/whatsapp-bot-aria.git
cd whatsapp-bot-aria
cp .env.example .env
nano .env
chmod 600 .env
npm install
npm run check
termux-wake-lock
npm start
```

Keep Termux open, the phone charging, and network available. Android may stop Termux because of battery/process limits, reboot, heat, or connectivity; this is not reliable 24/7 hosting. On Android, `tmux` is optional only if installed and available; do not assume it. Use an always-on VPS/panel for continuous service.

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
- `.artikan <text>`: translate to Indonesian through Google Translate's public endpoint; availability/rate limits depend on that service.
- `.kamus <word>`: English dictionary lookup via dictionaryapi.dev (where available).
- `.open` / `.close`: group settings, only if the bot and requesting user are group admins.
- `.ai`, `.gpt`, `.deepseek`, `.flash`, `.glm`: optional DKEY chat. Credentials stay in `.env`; model availability/charges depend on the DKEY account. `.glm` requires a valid `AI_MODEL_GLM` model in `.env`.
- `.ytmusicsearch <title>`: searches YouTube and replies with up to 20 music-video links and channel names. YouTube may return fewer than 20 results or block scraping.
- `.tt <URL>`: with `NAZE_API_KEY`, attempts to fetch both the video through NaZe `/download/9xbuddy` and MP3 128 kbps through `/download/y2meta/mp3`, then sends each successful file separately. Supported sources are TikTok, YouTube, and Twitter/X; each result is limited to 25 MB. If one route fails, the bot still sends the other successful result. Endpoint access, quota, and response compatibility depend on the NaZe account/service; the API has not been live-tested.
- `.play <URL>`: requests MP3 128 kbps from NaZe and sends the audio; then attempts to find lyrics using free metadata/lyrics sources, sending them if found or `no lirik` otherwise. Requires `NAZE_API_KEY`.
- `.genefoto <prompt>`: request an image from NaZe Aiseek image API; requires `NAZE_API_KEY`. Result may be an image file or recognized HTTPS image URL; other response formats will be rejected with a message.
- NaZe endpoints require a working account key configured in `NAZE_API_KEY`. The service's exact free quotas and response schema were not verified; a successful local source check does not guarantee a successful remote request.
- `.infocuaca <adm4>` queries the official BMKG open forecast API using an Indonesian village/ward administrative code. BMKG is named in the response. Obtain the location's `adm4` first (BMKG's documented example: `31.71.03.1001`). The feed covers three days in three-hour slots, updates twice daily, and permits 60 requests/minute/IP; non-Indonesian places are unsupported.
- `.nolink` and `.nohina` are heuristic in-memory toggles; state resets after restart, and link removal requires bot-admin privileges. `.nosa18+` does not reliably identify or delete adult/sighing stickers. `.noubhpgm` does not restore group descriptions. Do not rely on these as comprehensive moderation.

## Notes

Free operation is not guaranteed for third-party services, mobile data, hosting, DKEY usage, or quotas. No live WhatsApp/Kalo session was used to test this build. NaZe API endpoints require the user's own key in `NAZE_API_KEY`; verify your account's quota/tier in NaZe dashboard. Baileys is unofficial; account restrictions may apply. Process/share only media you have permission to use. `npm run check` verifies source and local tests, not external APIs or live WhatsApp behavior.
