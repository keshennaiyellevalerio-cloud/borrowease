const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'borrowease_secret_key_2026';

const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function queryDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    if (typeof db.promise === 'function') {
      db.promise()
        .query(sql, params)
        .then(([rows]) => resolve(rows))
        .catch(reject);
      return;
    }

    const maybePromise = db.query(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });

    if (maybePromise && typeof maybePromise.then === 'function') {
      maybePromise.then(([rows]) => resolve(rows)).catch(reject);
    }
  });
}

// POST /api/auth/register — creates a borrower account by default
router.post('/register', async (req, res) => {
  const { full_name, student_id, email, password, confirm_password } = req.body;

  if (!full_name || !student_id || !email || !password) {
    return res
      .status(400)
      .json({ message: 'Full name, ID number, email, and password are required.' });
  }

  const cleanName = full_name.trim();
  const cleanId = String(student_id).trim();
  const cleanEmail = email.trim().toLowerCase();

  if (cleanId.length < 3) {
    return res.status(400).json({ message: 'Please enter a valid school ID number.' });
  }

  if (!STRONG_PASSWORD_REGEX.test(password)) {
    return res.status(400).json({
      message:
        'Password must be at least 8 characters and include an uppercase letter, lowercase letter, and number.',
    });
  }

  if (confirm_password !== undefined && password !== confirm_password) {
    return res.status(400).json({ message: 'Passwords do not match.' });
  }

  try {
    const existingEmail = await queryDb('SELECT id FROM users WHERE email = ?', [cleanEmail]);
    if (existingEmail.length > 0) {
      return res.status(409).json({ message: 'An account with this email already exists.' });
    }

    const existingId = await queryDb('SELECT id FROM users WHERE student_id = ?', [cleanId]);
    if (existingId.length > 0) {
      return res.status(409).json({ message: 'This ID number is already registered.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const result = await queryDb(
      'INSERT INTO users (full_name, student_id, email, password_hash, role) VALUES (?, ?, ?, ?, ?)',
      [cleanName, cleanId, cleanEmail, password_hash, 'borrower']
    );

    const user = {
      id: result.insertId,
      full_name: cleanName,
      student_id: cleanId,
      email: cleanEmail,
      role: 'borrower',
    };

    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '8h' });
    return res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ message: 'Server error while creating account.' });
  }
});

// POST /api/auth/login — signs in admin or borrower
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ message: 'Email and password are required.' });
  }

  try {
    const cleanEmail = email.trim().toLowerCase();
    const rows = await queryDb('SELECT * FROM users WHERE email = ?', [cleanEmail]);

    if (rows.length === 0) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const dbUser = rows[0];
    const isMatch = await bcrypt.compare(password, dbUser.password_hash);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    const user = {
      id: dbUser.id,
      full_name: dbUser.full_name,
      student_id: dbUser.student_id || null,
      email: dbUser.email,
      role: dbUser.role,
    };

    const token = jwt.sign(user, JWT_SECRET, { expiresIn: '8h' });
    return res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Server error while signing in.' });
  }
});

module.exports = router;