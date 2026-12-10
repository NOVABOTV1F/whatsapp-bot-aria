# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client; pairing-code login only (no QR flow). It includes Aria category menu, custom commands, local games, optional DKEY AI, server-side yt-dlp media downloads, local media processing and public-search adapters.

## Safe update on your server

Run commands in the server panel terminal or an SSH session already connected to the server. Termux may be an SSH client; **do not install or run the bot on your phone**. Back up `data/auth` and `.env` privately. Do not upload or paste either backup. Stop Aria from the server panel, then inspect local changes:

```sh
cd ~/whatsapp-bot-aria
git status --short
```

If `git pull --ff-only origin aria-feature-continuation` reports that a local `package-lock.json` would be overwritten, do not delete/reset/stash it blindly. Preserve a private copy outside the repository first, inspect any other changed files, then move only the reviewed conflicting file outside the checkout and retry fast-forward. Do not use `git reset --hard`.

After the update succeeds, run:

```sh
npm install
npm run check
```

Restart from the panel only after the full check passes. `setup.sh` installs, tests and starts the bot immediately; use it only if you explicitly want that behavior. Preserve `.env` and `data/auth`. Pairing code only if the existing linked session is lost; no QR login.

## `.play`, `.tt`, and `.ytmch` media requirements

`.play` and `.tt` take a public YouTube/TikTok URL; `.ytmch <kata>` searches YouTube and sends numbered results with direct links. `.ytmusicsearch` remains an alias for compatibility. In production, `.play`/`.tt` depend on `yt-dlp` and FFmpeg being available in the same process/container PATH. They independently try video MP4 and audio MP3 so one output can still be sent if the other fails; a synchronized `.lrc` is attached only when LRCLIB returns an exact track/artist match. Otherwise the bot reports `no lirik`. Source restrictions, unavailable/deleted content, region/login restrictions, extractor changes, copyright restrictions, server egress and 80 MB/2-minute limits may prevent downloads. No protections are bypassed. Unit tests use stub downloaders and mocked metadata/lyrics; live YouTube/TikTok/WhatsApp operation still requires a server smoke test.

## Anime menu and selected video

`.menu` sends one anime-style image with a short list of main commands in the image caption, followed by the configured menu video only. It tries a fresh online image first and falls back to the bundled anime illustration if the endpoint is down (for example HTTP 503). It uses no buttons or category list; run commands directly by name. `.menuall` remains a separate text listing.

An owner can configure the clip from a private chat: reply to the chosen video with `.menuvideo`. Reply to a video with `.menusound` to extract and save its audio (FFmpeg required), or reply to an audio message with `.menusound`. After `npm run check`, configure your chosen video privately; do not commit it to GitHub. `.menustatus` reports saved assets and `.menuclear` removes them. Menu clips/audio are kept in `data/menu-assets/` (ignored by Git). The uploaded example is not automatically installed to your server; use the owner command after pulling the update.

## Privacy and feature limits

Keep provider keys in the private server `.env`; never commit or send them in chat. Feature availability depends on external services and server configuration. `data/menu-assets/` contains user-provided media and stays local to the server checkout.