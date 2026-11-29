const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');

// LOGIN (OWNER, RIDER, CUSTOMER)
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const [users] = await db.query(
      `SELECT u.*, c.customer_id, c.address, c.landmarks, c.map_link 
       FROM users u 
       LEFT JOIN customers c ON u.email = c.email 
       WHERE u.email = ?`,
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = users[0];
    const storedHash = user.password_hash && user.password_hash.startsWith('$2')
      ? user.password_hash
      : user.password;

    let isMatch = false;
    if (storedHash && storedHash.startsWith('$2')) {
      isMatch = await bcrypt.compare(password, storedHash);
    } else {
      isMatch = (user.password === password);
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    res.json({ message: 'Login successful', user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error during login' });
  }
});

// FORGOT / RESET PASSWORD (CUSTOMER)
router.post('/reset-password', async (req, res) => {
  const { email, phone, new_password } = req.body;
  try {
    if (!email || !phone || !new_password) {
      return res.status(400).json({ error: 'Email, phone number, and new password are required.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPhone = String(phone).trim();

    const [users] = await db.query(
      `SELECT u.user_id, u.email, u.phone, u.password_hash
       FROM users u
       LEFT JOIN customers c ON LOWER(u.email) = LOWER(c.email)
       WHERE LOWER(u.email) = ? AND (u.phone = ? OR c.phone = ?)
       LIMIT 1`,
      [cleanEmail, cleanPhone, cleanPhone]
    );

    if (users.length === 0) {
      return res.status(404).json({ error: 'No matching account found with that email and phone number.' });
    }

    const hashedPassword = await bcrypt.hash(new_password, 10);

    await db.query(
      'UPDATE users SET password = ?, password_hash = ? WHERE user_id = ?',
      [hashedPassword, hashedPassword, users[0].user_id]
    );

    return res.json({ message: 'Password reset successful! You can now log in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: err.sqlMessage || err.message || 'Failed to reset password.' });
  }
});

// CUSTOMER REGISTRATION + WELCOME EMAIL
router.post('/register', async (req, res) => {
  const { full_name, email, phone, password, address, landmarks, map_link } = req.body;
  try {
    const [existing] = await db.query('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const [userResult] = await db.query(
      "INSERT INTO users (full_name, email, phone, password, password_hash, role) VALUES (?, ?, ?, ?, ?, 'customer')",
      [full_name, email, phone, hashedPassword, hashedPassword]
    );

    const userId = userResult.insertId;

    await db.query(
      'INSERT INTO customers (full_name, email, phone, address, landmarks, map_link) VALUES (?, ?, ?, ?, ?, ?)',
      [full_name, email, phone, address, landmarks || '', map_link || '']
    );

    const [newUser] = await db.query(
      `SELECT u.*, c.customer_id, c.address, c.landmarks, c.map_link 
       FROM users u 
       LEFT JOIN customers c ON u.email = c.email 
       WHERE u.user_id = ?`,
      [userId]
    );

    const sendAquaSyncEmail = req.app.locals.sendAquaSyncEmail;
    if (typeof sendAquaSyncEmail === 'function' && email) {
      try {
        await sendAquaSyncEmail({
          to: email,
          subject: 'Welcome to AquaSync - Account Registered',
          text: `Hi ${full_name}, your AquaSync account for Rich In Wellness Purified Drinking Water is now active. Delivery Address: ${address || 'N/A'}.`,
          html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
              <h2 style="color: #0284c7;">Welcome to AquaSync!</h2>
              <p>Hi <strong>${full_name}</strong>,</p>
              <p>Your customer account for <strong>Rich In Wellness Purified Drinking Water</strong> has been successfully created.</p>
              <p><strong>Delivery Address:</strong> ${address || 'N/A'}</p>
              <p>You can now sign in to order purified water online and track your delivery.</p>
            </div>
          `
        });
      } catch (emailErr) {
        console.warn('Welcome email skipped:', emailErr.message);
      }
    }

    res.json({ message: 'Registration successful', user: newUser[0] });
  } catch (err) {
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Server error during registration' });
  }
});

// GET ALL RIDERS
router.get('/riders', async (req, res) => {
  try {
    const [riders] = await db.query(
      "SELECT * FROM users WHERE LOWER(role) IN ('rider', 'delivery_staff') ORDER BY 1 ASC"
    );
    res.json(riders);
  } catch (err) {
    console.error('Fetch riders error:', err);
    res.status(500).json({ error: 'Failed to fetch riders', details: err.sqlMessage || err.message });
  }
});

// ADD NEW RIDER (OWNER ONLY) + CREDENTIALS EMAIL
router.post('/add-rider', async (req, res) => {
  const { full_name, email, phone, password } = req.body;
  try {
    const [existing] = await db.query('SELECT * FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already registered' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    let result;
    try {
      [result] = await db.query(
        'INSERT INTO users (full_name, email, phone, password, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
        [full_name, email, phone, hashedPassword, hashedPassword, 'rider']
      );
    } catch (insertErr) {
      [result] = await db.query(
        'INSERT INTO users (full_name, email, phone, password, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
        [full_name, email, phone, hashedPassword, hashedPassword, 'delivery_staff']
      );
    }

    const sendAquaSyncEmail = req.app.locals.sendAquaSyncEmail;
    if (typeof sendAquaSyncEmail === 'function' && email) {
      try {
        await sendAquaSyncEmail({
          to: email,
          subject: 'AquaSync Rider Account Created',
          text: `Hi ${full_name}, your Rider account for AquaSync is ready. Login Email: ${email}`,
          html: `
            <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
              <h2 style="color: #0284c7;">AquaSync Rider Account Ready</h2>
              <p>Hi <strong>${full_name}</strong>,</p>
              <p>You have been registered as a delivery rider for <strong>Rich In Wellness Purified Drinking Water</strong>.</p>
              <p><strong>Login Email:</strong> ${email}</p>
            </div>
          `
        });
      } catch (emailErr) {
        console.warn('Rider email skipped:', emailErr.message);
      }
    }

    res.json({ message: 'Rider added successfully', rider_id: result.insertId });
  } catch (err) {
    console.error('Add rider error:', err);
    res.status(500).json({ error: 'Failed to add rider', details: err.sqlMessage || err.message });
  }
});

// DELETE RIDER ACCOUNT (SAFE DELETE)
router.delete('/riders/:id', async (req, res) => {
  const riderId = req.params.id;
  try {
    await db.query('SET FOREIGN_KEY_CHECKS = 0');
    await db.query('UPDATE orders SET delivery_staff_id = NULL WHERE delivery_staff_id = ?', [riderId]);
    await db.query("DELETE FROM users WHERE user_id = ? AND LOWER(role) IN ('rider', 'delivery_staff')", [riderId]);
    await db.query('SET FOREIGN_KEY_CHECKS = 1');
    res.json({ message: 'Rider deleted successfully' });
  } catch (err) {
    await db.query('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    console.error('Delete rider error:', err);
    res.status(500).json({ error: err.sqlMessage || 'Failed to delete rider' });
  }
});

module.exports = router;