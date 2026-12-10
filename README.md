# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu branded ARIA, custom commands, local games, optional DKEY-backed AI, NaZe-backed image and media downloads, local sticker/image/video processing and public search adapters.

## Fast install from GitHub in Termux (phone)

From Termux (phone only as SSH client if using a remote host) or the server console, stop the old bot first. In the existing Git clone, run:

```sh
cd ~/whatsapp-bot-aria
git fetch origin && git reset --hard origin/aria-feature-continuation && git checkout -B aria-feature-continuation origin/aria-feature-continuation && bash setup.sh
```

This replaces tracked source files with the tested branch version; `.env` and `data/auth` are ignored by Git and are not removed. The setup script checks Node.js 22+, fills blank safe defaults in `.env` (prefix and the configured owner/pairing numbers), asks for optional NaZe/DKEY keys without echoing them, installs packages, runs tests and then starts the bot. Secrets are entered only into the local `.env`, never committed to GitHub. Pairing code appears in the bot terminal. If your folder is not a Git clone, clone the feature branch first, `cd` into it, then run `bash setup.sh`.

## Local media downloads (Termux)

`.play` and `.tt` first try NaZe; when that service rejects/fails, they fall back to local `yt-dlp` on the same Termux server. This avoids the observed NaZe HTTP 400/502 path, but source-site restrictions, network availability and legal rights still apply. Files are capped at 80 MB, and the bot removes each completed/failed yt-dlp temporary job. The local fallback needs Python, `yt-dlp[default]` and FFmpeg. In the bot directory, run once in Termux:

```sh
bash scripts/install-termux-media.sh
```

Then restart Aria. Or install manually following yt-dlp's official Android/Termux guide: <https://github.com/yt-dlp/yt-dlp/wiki/Installation#android>. This optional script uses Termux `pkg` and pip; it does not install anything on a separate remote VPS/panel.

## Menu media forwarding and storage cleanup

To let `.menu` and `.menuall` auto-forward the sound and video, send/forward each permitted media item to the owner bot's private chat, then reply to the audio with `.menusound` and to the video with `.menuvideo`. The bot keeps those original WhatsApp messages in memory and forwards them with WhatsApp's forwarded label on menu calls. Re-send the source media after restarting the bot because this setup is session-memory-only. Do not assume the bot can read or copy items pinned in a group/channel unless it is a member and the media is available to that account.

A janitor checks only `data/media/` and `data/downloads/` every 30 minutes and at startup. If their combined file size is above 2.5 GiB, it deletes the oldest files (older than one hour) until the total is at or below 2 GiB. It never targets `data/auth/`, `.env`, or other user files. This cleanup is not a full-disk/database cleaner.

The menu uses a directly-renderable anime portrait image by default: https://upload.wikimedia.org/wikipedia/commons/5/5d/Anime_girl_portrait.jpg. Wikimedia Commons file page identifies it as an AI-generated anime portrait and marks it CC0 1.0: https://commons.wikimedia.org/wiki/File:Anime_girl_portrait.jpg. Use `MENU_IMAGE_URL` to override it or `MENU_IMAGE` for a local file. The provided TikTok sample is linked in the menu as a sound reference, but is not converted or sent as MP3. The previous `MENU_AUDIO` local-file fallback remains optional; the bot also supports owner-supplied forwarded audio/video as described above.

Never put provider keys in source control or chat; use the server `.env`.
