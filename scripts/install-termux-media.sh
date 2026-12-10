#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
pkg update -y
pkg install -y python ffmpeg
python -m pip install -U 'yt-dlp[default]'
command -v yt-dlp
command -v ffmpeg
printf '\nMedia tools installed. Restart Aria through your usual Telegram control.\n'
