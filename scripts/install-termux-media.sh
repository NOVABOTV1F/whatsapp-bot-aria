#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail
pkg update -y
pkg install -y python ffmpeg ca-certificates
python -m pip install -U 'yt-dlp[default]'
command -v yt-dlp
command -v ffmpeg
command -v ffprobe
printf '\nMedia tools terpasang. Kelola restart bot hanya melalui prosedur server yang biasa.\n'
