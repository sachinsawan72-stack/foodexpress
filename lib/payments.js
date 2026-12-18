// lib/payments.js - MOCK payment gateway (UPI / Card / Net banking).
// Replace charge() with Razorpay / Cashfree / PayU: create the order on their server, verify the
// payment signature in a webhook, then call confirmOrder(). The rest of the app does not change.
//
// Test values:  UPI  success@upi  -> success,   fail@upi -> declined
//               Card 4111 1111 1111 1111 -> success,  4000 0000 0000 0002 -> declined
const crypto = require('crypto');

const ref = (p) => p + crypto.randomBytes(5).toString('hex').toUpperCase();

function luhn(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let n = parseInt(num[i], 10);
    if (alt) { n *= 2; if (n > 9) n -= 9; }
    sum += n; alt = !alt;
  }
  return sum % 10 === 0;
}

function charge({ method, upi_id, card_number, card_expiry, card_cvv, bank }) {
  if (method === 'upi') {
    const id = String(upi_id || '').trim().toLowerCase();
    if (!/^[a-z0-9.\-_]{2,}@[a-z]{2,}$/.test(id)) return { ok: false, error: 'Enter a valid UPI ID (for example name@upi)' };
    if (id.startsWith('fail')) return { ok: false, error: 'Payment declined by your bank. Please try again.' };
    return { ok: true, reference: ref('UPI') };
  }
  if (method === 'card') {
    const n = String(card_number || '').replace(/\s/g, '');
    if (!/^\d{16}$/.test(n) || !luhn(n)) return { ok: false, error: 'Invalid card number' };
    const m = /^(\d{2})\/(\d{2})$/.exec(String(card_expiry || '').trim());
    if (!m || +m[1] < 1 || +m[1] > 12) return { ok: false, error: 'Enter expiry as MM/YY' };
    const exp = new Date(2000 + +m[2], +m[1], 0, 23, 59, 59);
    if (exp < new Date()) return { ok: false, error: 'Card has expired' };
    if (!/^\d{3,4}$/.test(String(card_cvv || ''))) return { ok: false, error: 'Invalid CVV' };
    if (n === '4000000000000002') return { ok: false, error: 'Card declined by issuing bank' };
    return { ok: true, reference: ref('CRD') };
  }
  if (method === 'netbanking') {
    if (!bank) return { ok: false, error: 'Select your bank' };
    return { ok: true, reference: ref('NB') };
  }
  return { ok: false, error: 'Unsupported payment method' };
}

module.exports = { charge };
