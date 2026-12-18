// lib/notify.js - in-app notifications (apps poll /api/notifications)
const db = require('../db');

function notify(userId, title, body, data) {
  if (!userId) return;
  db.prepare('INSERT INTO notifications (user_id,title,body,data) VALUES (?,?,?,?)')
    .run(userId, title, body || '', JSON.stringify(data || {}));
}

module.exports = { notify };
