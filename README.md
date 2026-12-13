# Aria WhatsApp Bot

Node.js ES Modules bot using Baileys. Requires Node.js 22+ and FFmpeg for video-related functions. Prefixes are `.` and `!`.

## Setup on Ubuntu / Debian VPS

1. Install Node.js 22+, npm, FFmpeg, and git using your host's supported package source.
2. In the repository directory run `npm install` and `npm run check`.
3. Copy `.env.example` to `.env`; fill only the configuration needed on your server. Restrict file permissions (`chmod 600 .env`). Never paste `.env`, app passwords, API keys, or session files into chat or commit them.
4. Configure the WhatsApp pairing method privately on the host. Keep `data/auth` backed up and private.
5. Start with `npm start` only after `npm run check` passes. Use the hosting panel's controlled restart; do not run duplicate bot sessions.

## Gmail OTP OWNER

Privately set `GMAIL_USER=raran6610@gmail.com`, `GMAIL_APP_PASSWORD` (Google App Password; the owner creates this in Google Account after enabling 2-Step Verification), `OWNER_EMAIL`, `OWNER_NUMBER`, `OWNER_NAME=ARIA_OWNER`, `OTP_LENGTH=10`, `OTP_MAX_ATTEMPTS=2`, and `OTP_EXPIRY_MINUTES=5`. Keep the App Password only in server `.env`; never send it to WhatsApp or include it in logs/menu. In a private chat from the registered owner number, request `.otp_owner <OWNER_EMAIL>`, then enter `.code:<code>` received by email. OTP session expires after 10 minutes after successful verification. This workflow has automated tests with mocked SMTP; real Gmail SMTP still requires configuration and live verification.

## Scope and truthful status

`.menuall` is built from the command handler registry and lists available implemented commands only. The repository does not yet implement the full requested target of 60 user and 45 owner commands, and does not yet provide the requested allowlisted `.env` manager. Do not describe this branch as complete or production-ready for that target. Existing external services depend on provider/network availability. Unit tests do not prove WhatsApp/provider live connectivity.

Latest snapshot validation on commit `e59d800ba027c054ac486b5f83e7d4c040e18d29`: `npm run check` PASS, 42 tests / 0 failures. This only verifies automated tests, not external provider or production WhatsApp behavior.
