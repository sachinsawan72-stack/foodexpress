// lib/invoice.js - PDF tax invoice (pdfkit). Uses "Rs." because the built-in PDF fonts have no rupee glyph.
const PDFDocument = require('pdfkit');
const db = require('../db');
const S = require('./settings');
const { bad } = require('./util');

const invoiceNo = (o) => `FE-${(o.created_at || '').slice(0, 4)}-${String(o.id).padStart(6, '0')}`;
const money = (n) => 'Rs. ' + (Math.round(n * 100) / 100).toFixed(2);
const istStr = (utc) => new Date(utc.replace(' ', 'T') + 'Z').toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

function buildInvoice(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
  if (!o) bad('Order not found', 404);
  const r = db.prepare('SELECT * FROM restaurants WHERE id=?').get(o.restaurant_id);
  const u = db.prepare('SELECT name,email,phone FROM users WHERE id=?').get(o.user_id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id=?').all(orderId);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor('#e23744').fontSize(22).font('Helvetica-Bold').text(S.get('platform_name', 'FoodExpress'), { continued: false });
    doc.fillColor('#555').fontSize(9).font('Helvetica').text(S.get('company_name', '') + '  |  GSTIN ' + S.get('gstin', ''));
    doc.moveDown(0.6).fillColor('#000').fontSize(15).font('Helvetica-Bold').text('TAX INVOICE');
    doc.fontSize(10).font('Helvetica').text(`Invoice no: ${invoiceNo(o)}`).text(`Order #${o.id}   |   ${istStr(o.delivered_at || o.created_at)}`)
      .text(`Order type: ${o.order_type.replace('_', '-')}${o.table_no ? ' (table ' + o.table_no + ')' : ''}   |   Payment: ${o.payment_method.toUpperCase()} (${o.payment_status})`);

    doc.moveDown().font('Helvetica-Bold').text('Restaurant').font('Helvetica').text(r.name).text(r.address)
      .text(`GSTIN: ${r.gst_no || 'N/A'}   FSSAI: ${r.fssai_no || 'N/A'}`);
    doc.moveDown(0.6).font('Helvetica-Bold').text('Billed to').font('Helvetica').text(u.name + (u.phone ? '  |  ' + u.phone : '')).text(o.address || '');

    // table
    let y = doc.moveDown().y + 4;
    const col = { name: 40, qty: 330, rate: 380, amt: 470 };
    doc.rect(40, y - 3, 515, 18).fill('#f3f3f3').fillColor('#000').font('Helvetica-Bold').fontSize(10);
    doc.text('Item', col.name + 4, y, { lineBreak: false }).text('Qty', col.qty, y, { lineBreak: false }).text('Rate', col.rate, y, { lineBreak: false }).text('Amount', col.amt, y, { lineBreak: false });
    y += 22; doc.font('Helvetica').fontSize(10);
    for (const it of items) {
      let addons = []; try { addons = JSON.parse(it.addons); } catch { /* ignore */ }
      const label = it.name + (addons.length ? ' (+ ' + addons.map((a) => a.name).join(', ') + ')' : '');
      doc.text(label, col.name + 4, y, { width: 280 });
      const h = doc.heightOfString(label, { width: 280 });
      doc.text(String(it.qty), col.qty, y, { lineBreak: false }).text(money(it.unit_price), col.rate, y, { lineBreak: false }).text(money(it.line_total), col.amt, y, { lineBreak: false });
      y += Math.max(h, 14) + 4;
      if (y > 720) { doc.addPage(); y = 50; }
    }
    doc.moveTo(40, y).lineTo(555, y).strokeColor('#ccc').stroke();
    y += 8;
    const row = (label, val, bold) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 11 : 10).fillColor('#000');
      doc.text(label, 300, y, { lineBreak: false }).text(val, 470, y, { lineBreak: false });
      y += bold ? 20 : 15;
    };
    row('Item total', money(o.subtotal));
    if (o.offer_discount > 0) row(`Restaurant offer (${o.offer_title || 'discount'})`, '- ' + money(o.offer_discount));
    row('Taxable value', money(o.taxable));
    row('CGST', money(o.gst / 2));
    row('SGST', money(o.gst / 2));
    if (o.order_type === 'delivery') row('Delivery fee', money(o.delivery_fee));
    if (o.platform_fee > 0) row('Platform fee', money(o.platform_fee));
    if (o.coupon_discount > 0 && o.coupon_code) row(`Coupon ${o.coupon_code}`, '- ' + money(o.coupon_discount));
    if (o.loyalty_discount > 0) row(`Loyalty points (${o.loyalty_points_used})`, '- ' + money(o.loyalty_discount));
    row('Grand total', money(o.total), true);
    if (o.wallet_used > 0) row('Paid from wallet', money(o.wallet_used));
    row('Amount payable / paid', money(o.payable));

    doc.fontSize(8).fillColor('#777').text('This is a computer generated invoice and does not require a signature. Thank you for ordering with FoodExpress.', 40, 780, { width: 515, align: 'center' });
    doc.end();
  });
}

module.exports = { buildInvoice, invoiceNo };
