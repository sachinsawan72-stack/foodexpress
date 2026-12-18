// lib/auth.js - JWT auth + role/permission middleware
const jwt = require('jsonwebtoken');
const db = require('../db');
const { HttpError } = require('./util');
const { PERMISSIONS } = require('../seed');

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me-in-production';

const sign = (user) => jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '30d' });

const publicUser = (u) => {
  if (!u) return null;
  const { password, ...rest } = u;
  rest.has_password = !!password;
  return rest;
};

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  let token = h.startsWith('Bearer ') ? h.slice(7) : null;
  // allow ?token= only for direct PDF downloads (browser links cannot set headers)
  if (!token && req.method === 'GET' && req.originalUrl.split('?')[0].endsWith('.pdf')) token = req.query.token;
  if (!token) return next(new HttpError(401, 'Please login to continue'));
  let payload;
  try { payload = jwt.verify(token, SECRET); } catch { return next(new HttpError(401, 'Session expired. Please login again')); }
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(payload.id);
  if (!user) return next(new HttpError(401, 'Account not found'));
  if (user.blocked) return next(new HttpError(403, 'Your account has been blocked. Contact support.'));
  req.user = user;
  next();
}

const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : next(new HttpError(403, 'You do not have access to this area'));

const permissionsOf = (user) => {
  if (user.role !== 'admin') return [];
  if (!user.admin_role_id) return ['*'];
  const r = db.prepare('SELECT permissions FROM admin_roles WHERE id=?').get(user.admin_role_id);
  try { return r ? JSON.parse(r.permissions) : []; } catch { return []; }
};
const perm = (p) => (req, res, next) => {
  const list = permissionsOf(req.user);
  return list.includes('*') || list.includes(p) ? next() : next(new HttpError(403, `Your role does not have '${p}' permission`));
};

module.exports = { sign, auth, requireRole, perm, publicUser, permissionsOf, PERMISSIONS };
