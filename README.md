# WhatsApp Bot Aria

Node.js 22+ and Baileys WhatsApp client; pairing-code login only (no QR flow). It includes Aria category menu, custom commands, local games, optional DKEY AI, server-side yt-dlp media downloads, local media processing and public-search adapters.

## Safe update on your server

Run commands in the server panel terminal or an SSH session that is already connected to the server. Termux on your phone can be the SSH client; **do not install or run the bot on the phone**. Back up `data/auth` and `.env` privately. Do not upload or paste either backup. Stop Aria from your server panel, then in the bot folder:

```sh
cd ~/whatsapp-bot-aria
git status --short
git fetch origin
# Review existing changes first. Do not use git reset --hard.
git checkout aria-feature-continuation
git pull --ff-only origin aria-feature-continuation
npm install
npm run check
```

Only restart the bot from the panel after `npm run check` passes. `setup.sh` installs, tests and starts the bot immediately; use it only if you want that behavior. Preserve `.env` and `data/auth`. Pairing code is only needed if the linked session is actually lost; no QR login.

## `.play` and `.tt` media requirements

Both commands take a public YouTube/TikTok URL. In production, they depend on `yt-dlp` and FFmpeg being installed in the **same server/container environment that runs Aria**. `.play`/`.tt` try to send the MP4 video, then MP3 audio, then synchronized lyrics only when LRCLIB gives an exact track/artist match; otherwise they reply `no lirik`. Source restrictions, unavailable/deleted videos, region/login restrictions, extractor changes, copyright restrictions, server egress and 80 MB/2-minute limits can prevent downloads. The bot does not bypass them. This has only been tested with stub downloaders and mocked metadata/lyrics; live TikTok/YouTube/WhatsApp operation still needs a smoke test on your server after update.

For a Debian server, install yt-dlp and FFmpeg via the server's package/environment manager, then restart Aria. The optional `scripts/install-termux-media.sh` is for a bot hosted in Termux only; it does not install dependencies on a separate VPS/panel.

## Menu, feature limits and privacy

`.menu` uses a WhatsApp interactive category selector and falls back to numbered text where interactive sends fail. `.menuall` lists only Aria features. Image API failures use a text fallback. Feature availability varies with configured external services. Keep provider keys in the private server `.env`; never commit or send them in chat.