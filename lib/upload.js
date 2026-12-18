// lib/upload.js - image upload (multer). Files are saved in public/uploads and served statically.
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { HttpError } = require('./util');

const DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(DIR, { recursive: true });

const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(10).toString('hex') + (ALLOWED[file.mimetype] || '.bin')),
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (ALLOWED[file.mimetype] ? cb(null, true) : cb(new HttpError(400, 'Only JPG, PNG or WEBP images up to 3 MB are allowed'))),
});

const urlOf = (file) => (file ? '/uploads/' + file.filename : null);

module.exports = { upload, urlOf };
