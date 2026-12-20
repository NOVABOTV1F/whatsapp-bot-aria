import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { OWNER_NUMBER } from './owner-number.js';
const sessions = new Map(), cooldown = new Map();
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const sha = value => createHash('sha256').update(String(value)).digest();
const normalize = value => String(value || '').trim().toLowerCase();
const digits = value => String(value || '').split('@')[0].split(':')[0].replace(/\D/g, '');
let transportFactory = options => nodemailer.createTransport(options);
export function setOwnerOtpTransportForTest(factory) { transportFactory = factory || (options => nodemailer.createTransport(options)); }
function ownerEmail() { return normalize(process.env.OWNER_EMAIL); }
function fixedEqual(a, b) { return timingSafeEqual(sha(a), sha(b)); }
export async function requestOwnerOtp({ number, email, jid }) {
 const sender = digits(number);
 if (!sender || sender !== OWNER_NUMBER) throw Error('Nomor ini bukan owner terdaftar.');
 if (!jid || jid.endsWith('@g.us') || !/@(?:s\.whatsapp\.net|lid)$/.test(jid)) throw Error('OTP hanya tersedia di chat pribadi owner.');
 if (jid.endsWith('@s.whatsapp.net') && digits(jid) !== sender) throw Error('JID WhatsApp tidak cocok dengan owner terdaftar.');
 const configured = ownerEmail(), supplied = normalize(email) || configured;
 if (!configured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) throw Error('OWNER_EMAIL belum dikonfigurasi dengan benar di server.');
 if (!fixedEqual(supplied, configured)) throw Error('Email tidak cocok dengan OWNER_EMAIL server.');
 const now = Date.now(), wait = cooldown.get(sender) || 0;
 if (wait > now) throw Error(`Tunggu ${Math.ceil((wait - now) / 1000)} detik sebelum meminta kode lagi.`);
 const from = normalize(process.env.GMAIL_USER), password = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, '');
 if (!/^[^\s@]+@gmail\.com$/i.test(from) || !password) throw Error('GMAIL_USER/GMAIL_APP_PASSWORD belum dikonfigurasi privat di server.');
 const len = Math.min(32, Math.max(8, Number.parseInt(process.env.OTP_LENGTH || '10', 10) || 10));
 const expiry = Math.min(15, Math.max(1, Number.parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10) || 5));
 const attempts = Math.min(2, Math.max(1, Number.parseInt(process.env.OTP_MAX_ATTEMPTS || '2', 10) || 2));
 const code = Array.from({ length: len }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
 const transport = transportFactory({ service: 'gmail', auth: { user: from, pass: password }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
 try { await transport.sendMail({ from: `ARIA_OWNER <${from}>`, to: configured, subject: 'Kode verifikasi OWNER ARIA', text: `Kode verifikasi OWNER ARIA Anda: ${code}\n\nKode berlaku ${expiry} menit dan hanya dapat digunakan sekali. Jangan bagikan kode ini kepada siapa pun.` }); }
 finally { transport.close(); }
 sessions.set(sender, { hash: sha(code), expiresAt: now + expiry * 60000, attempts, verifiedUntil: 0, jid }); cooldown.set(sender, now + 60000);
 return { message: `OTP berhasil dikirim ke email owner terdaftar. Kode berlaku ${expiry} menit dan sekali pakai. Balas dengan .code:<kode>.` };
}
function sessionFor(number, jid) {
 const sender = digits(number), session = sessions.get(sender);
 const candidateJid = jid || (String(number).includes('@') ? String(number) : '');
 if (!session || sender !== OWNER_NUMBER || !session.jid || (candidateJid && session.jid !== candidateJid)) return null;
 return { sender, session };
}
export function verifyOwnerOtp(number, code, jid) {
 const found = sessionFor(number, jid); if (!found) return false;
 const { sender, session } = found;
 if (session.expiresAt <= Date.now() || session.attempts <= 0) { session.hash.fill(0); sessions.delete(sender); return false; }
 const candidate = String(code || '').trim().toUpperCase();
 if (!/^[A-Z0-9]{8,32}$/.test(candidate) || !timingSafeEqual(session.hash, sha(candidate))) { session.attempts--; if (session.attempts <= 0) { session.hash.fill(0); sessions.delete(sender); } return false; }
 session.hash.fill(0); session.expiresAt = 0; session.verifiedUntil = Date.now() + 10 * 60000; return true;
}
export function isOwnerOtpVerified(number, jid) {
 const found = sessionFor(number, jid); if (!found) return false;
 const { sender, session } = found;
 if (!session.verifiedUntil || session.verifiedUntil <= Date.now()) { if (session.verifiedUntil) { session.hash.fill(0); sessions.delete(sender); } return false; }
 return true;
}
export function resetOwnerOtpForTest() { for (const session of sessions.values()) session.hash.fill(0); sessions.clear(); cooldown.clear(); transportFactory = options => nodemailer.createTransport(options); }
