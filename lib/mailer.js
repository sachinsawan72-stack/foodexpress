// lib/mailer.js - email sending.
// Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS (and optionally MAIL_FROM) to send real emails.
// Without SMTP the email (and attachment) is saved into the ./outbox folder, so you can still demo it.
const nodemailer = require('nodemailer');
const fs = require('fs');
const path = require('path');

const transporter = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

async function sendMail({ to, subject, text, attachments = [] }) {
  const from = process.env.MAIL_FROM || 'FoodExpress <no-reply@foodexpress.example>';
  if (transporter) {
    await transporter.sendMail({ from, to, subject, text, attachments });
    return { sent: true };
  }
  const dir = path.join(__dirname, '..', 'outbox');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = Date.now();
  fs.writeFileSync(path.join(dir, `${stamp}-email.txt`), `To: ${to}\nSubject: ${subject}\n\n${text}\n`);
  for (const a of attachments) fs.writeFileSync(path.join(dir, `${stamp}-${a.filename}`), a.content);
  console.log(`[email:demo] To ${to} | ${subject} (saved in outbox/)`);
  return { sent: false, saved: true };
}

module.exports = { sendMail };
