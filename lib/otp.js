// lib/otp.js - mobile OTP generation / verification.
// DEMO MODE: no SMS provider is configured, so the OTP is printed in the server console and
// returned in the API response as `dev_otp`. For production plug MSG91 / Twilio / Fast2SMS into sendSms()
// and set SMS_PROVIDER=1 (this stops OTPs from being returned in the API response).
const crypto = require('crypto');
const db = require('../db');
const { bad, normPhone } = require('./util');
const fraud = require('./fraud');

const DEV_MODE = !process.env.SMS_PROVIDER;

function sendSms(phone, message) {
  // TODO (production): call your SMS gateway here, e.g. await fetch('https://api.msg91.com/...')
  console.log(`[sms:demo] to ${phone}: ${message}`);
}

function sendOtp(rawPhone) {
  const phone = normPhone(rawPhone);
  const now = Date.now();
  const o = db.prepare('SELECT * FROM otps WHERE phone=?').get(phone);
  if (o && now - o.last_sent < 20000) bad('Please wait 20 seconds before requesting another OTP', 429);
  let sent = o ? o.sent_count : 0;
  let windowStart = o ? o.window_start : now;
  if (now - windowStart > 3600000) { sent = 0; windowStart = now; }
  if (sent >= 6) {
    fraud.flag('otp_abuse', { severity: 'medium', detail: `Mobile ${phone} requested more than 6 OTPs within an hour` });
    bad('Too many OTP requests. Please try again after some time.', 429);
  }
  const code = String(crypto.randomInt(100000, 1000000));
  db.prepare(`INSERT INTO otps (phone,code,expires_at,attempts,sent_count,window_start,last_sent) VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(phone) DO UPDATE SET code=excluded.code, expires_at=excluded.expires_at, attempts=0,
    sent_count=excluded.sent_count, window_start=excluded.window_start, last_sent=excluded.last_sent`)
    .run(phone, code, now + 5 * 60000, 0, sent + 1, windowStart, now);
  sendSms(phone, `${code} is your FoodExpress OTP. Valid for 5 minutes. Do not share it.`);
  return { phone, dev_otp: DEV_MODE ? code : undefined };
}

// Throws if the OTP is wrong/expired; consumes the OTP on success
function checkOtp(rawPhone, code) {
  const phone = normPhone(rawPhone);
  const o = db.prepare('SELECT * FROM otps WHERE phone=?').get(phone);
  if (!o) bad('Please request an OTP first');
  if (Date.now() > o.expires_at) bad('OTP expired. Please request a new one');
  if (o.attempts >= 5) bad('Too many wrong attempts. Please request a new OTP');
  if (String(code || '').trim() !== o.code) {
    db.prepare('UPDATE otps SET attempts=attempts+1 WHERE phone=?').run(phone);
    bad('Incorrect OTP');
  }
  db.prepare('DELETE FROM otps WHERE phone=?').run(phone);
  return phone;
}

module.exports = { sendOtp, checkOtp, DEV_MODE };
