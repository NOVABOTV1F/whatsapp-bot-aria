#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Node.js/npm belum tersedia. Di Termux jalankan: pkg install -y nodejs-lts git"
  exit 1
fi
node -e 'const v=+process.versions.node.split(".")[0]; if(v<22){console.error("Perlu Node.js 22+. Versi terdeteksi:",process.versions.node);process.exit(1)}'

if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  echo "Konfigurasi dasar dibuat (.env; tidak masuk Git)."
else
  chmod 600 .env
  echo "Memakai .env yang sudah ada; nilainya tidak ditampilkan."
fi

write_env() {
  local name="$1" value="$2" tmp
  tmp="$(mktemp .env.tmp.XXXXXX)"
  (grep -v "^${name}=" .env || true) > "$tmp"
  printf '%s=%s\n' "$name" "$value" >> "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" .env
}

# Seed safe, non-secret defaults from the tracked template even if .env already existed.
seed_default() {
  local name="$1" current template
  current="$(sed -n "s/^${name}=//p" .env | tail -n 1)"
  if [ -z "$current" ]; then
    template="$(sed -n "s/^${name}=//p" .env.example | tail -n 1)"
    if [ -n "$template" ]; then write_env "$name" "$template"; fi
  fi
}
seed_default BOT_PREFIX
seed_default OWNER_NUMBER
seed_default PAIRING_NUMBER

read -r -s -p "NaZe API key baru (Enter untuk lewati): " naze_key; printf '\n'
if [ -n "$naze_key" ]; then write_env NAZE_API_KEY "$naze_key"; fi
unset naze_key
read -r -s -p "DKEY API key (Enter untuk lewati): " dkey_key; printf '\n'
if [ -n "$dkey_key" ]; then write_env DKEY_API_KEY "$dkey_key"; fi
unset dkey_key
chmod 600 .env

npm install
npm run check
printf '\nSetup selesai. Nomor pairing & owner sudah disiapkan; API keys tetap privat dalam .env lokal.\n'
printf 'Bot mulai sekarang. Pairing code akan muncul di terminal; jangan bagikan.\n\n'
exec npm start
