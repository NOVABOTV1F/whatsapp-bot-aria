import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
const sessions = new Map();
const cooldown = new Map();
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const sha = (value) => createHash('sha256').update(String(value)).digest();
const normalize = (value) => String(value || '').trim().toLowerCase();
function ownerEmail() { return normalize(process.env.OWNER_EMAIL); }
function ownerNumber() { return String(process.env.OWNER_NUMBER || '').replace(/\D/g, ''); }
function digits(number) { return String(number || '').split('@')[0].split(':')[0].replace(/\D/g, ''); }
function fixedEqual(a, b) { const x = sha(a), y = sha(b); return timingSafeEqual(x, y); }
export async function requestOwnerOtp({ number, email, jid }) {
  const sender = digits(number);
  if (!sender || sender !== ownerNumber()) throw new Error('Nomor ini bukan owner yang terdaftar.');
  if (!jid || jid.endsWith('@g.us') || digits(jid) !== sender) throw new Error('OTP hanya dapat diminta dari chat pribadi owner.');
  const configured = ownerEmail();
  if (!configured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) throw new Error('OWNER_EMAIL belum disetel dengan benar di server.');
  const supplied = normalize(email);
  if (!supplied) throw new Error('Format: .otp_owner <email owner>.');
  if (!fixedEqual(supplied, configured)) throw new Error('Email tidak cocok dengan OWNER_EMAIL yang disetel di server.');
  const now = Date.now(), waitUntil = cooldown.get(sender) || 0;
  if (waitUntil > now) throw new Error(`Tunggu ${Math.ceil((waitUntil-now)/1000)} detik sebelum meminta OTP lagi.`);
  if (sessions.has(sender)) sessions.delete(sender);
  const from = normalize(process.env.GMAIL_USER), appPassword = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
  if (from !== 'raran6610@gmail.com' || !appPassword) throw new Error('Pengirim Gmail atau App Password belum dikonfigurasi privat di server.');
  const length = Math.min(32, Math.max(8, Number.parseInt(process.env.OTP_LENGTH || '10', 10) || 10));
  const code = Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const expiryMinutes = Math.min(15, Math.max(1, Number.parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10) || 5));
  const attempts = Math.min(2, Math.max(1, Number.parseInt(process.env.OTP_MAX_ATTEMPTS || '2', 10) || 2));
  const transporter = nodemailer.createTransport({ service: 'gmail', auth: { user: from, pass: appPassword }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
  try {
    await transporter.sendMail({ from: `ARIA_OWNER <${from}>`, to: configured, subject: 'Kode verifikasi OWNER ARIA', text: `Kode verifikasi Anda berlaku ${expiryMinutes} menit dan hanya dapat digunakan sekali.\n\nJangan bagikan kode ini kepada siapa pun.` });
  } finally { transporter.close(); }
  sessions.set(sender, { hash: sha(code), expiresAt: now + expiryMinutes*60000, attemptsLeft: attempts, verifiedUntil: 0, jid });
  cooldown.set(sender, now + 60000);
  return { message: 'Kode verifikasi dikirim ke OWNER_EMAIL yang cocok. Masukkan dengan .code:XXXXXXXXXX. Kode berlaku singkat dan sekali pakai.' };
}
export function verifyOwnerOtp(number, code) {
  const sender = digits(number), session = sessions.get(sender);
  if (!session || digits(session.jid) !== sender || (number.includes('@') && session.jid !== number)) return false;
  if (session.expiresAt <= Date.now() || session.attemptsLeft <= 0) { sessions.delete(sender); return false; }
  const candidate = String(code || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{8,32}$/.test(candidate) || !timingSafeEqual(session.hash, sha(candidate))) {
    session.attemptsLeft -= 1;
    if (session.attemptsLeft <= 0) sessions.delete(sender);
    return false;
  }
  session.hash.fill(0);
  session.expiresAt = 0;
  session.verifiedUntil = Date.now() + 10*60000;
  return true;
}
export function isOwnerOtpVerified(number) {
  const sender = digits(number), session = sessions.get(sender);
  if (!session || digits(session.jid) !== sender || (number.includes('@') && session.jid !== number) || !session.verifiedUntil || session.verifiedUntil <= Date.now()) {
    if (session?.verifiedUntil) sessions.delete(sender);
    return false;
  }
  return true;
}
export function resetOwnerOtpForTest() { for (const s of sessions.values()) s.hash.fill(0); sessions.clear(); cooldown.clear(); }
