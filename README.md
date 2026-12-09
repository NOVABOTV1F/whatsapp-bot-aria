# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client, pairing-code login only (no QR login flow). The project includes a category menu branded ARIA, custom commands, local games, optional DKEY-backed AI, NaZe-backed image and media downloads, local sticker/image/video processing and public search adapters.

## Fast install from GitHub in Termux (phone)

From Termux (phone only as SSH client if using a remote host) or the server console, stop the old bot first. In the existing Git clone, run:

```sh
cd ~/whatsapp-bot-aria
git fetch origin && git reset --hard origin/aria-feature-continuation && git checkout -B aria-feature-continuation origin/aria-feature-continuation && bash setup.sh
```

This replaces tracked source files with the tested branch version; `.env` and `data/auth` are ignored by Git and are not removed. The setup script checks Node.js 22+, fills blank safe defaults in `.env` (prefix and the configured owner/pairing numbers), asks for optional NaZe/DKEY keys without echoing them, installs packages, runs tests and then starts the bot. Secrets are entered only into the local `.env`, never committed to GitHub. Pairing code appears in the bot terminal. If your folder is not a Git clone, clone the feature branch first, `cd` into it, then run `bash setup.sh`.

## Aria menu image and sound

The menu uses a directly-renderable anime portrait image by default: https://upload.wikimedia.org/wikipedia/commons/5/5d/Anime_girl_portrait.jpg. Wikimedia Commons file page identifies it as an AI-generated anime portrait and marks it CC0 1.0: https://commons.wikimedia.org/wiki/File:Anime_girl_portrait.jpg. Use `MENU_IMAGE_URL` to override it or `MENU_IMAGE` for a local file. The provided TikTok sample is linked in the menu as a sound reference, but is not converted or sent as MP3. To send an MP3, set `MENU_AUDIO` to a local file you own or have permission to use. `MENU_AUDIO_URL` can be used for a direct audio URL.

Never put provider keys in source control or chat; use the server `.env`.
