const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const authController = require('../controllers/authController');

// DIRECT LOGIN (EXISTING ACCOUNTS GO STRAIGHT TO DASHBOARD, NO OTP)
router.post('/login', authController.login);

// CUSTOMER REGISTRATION STEP 1 -> SEND EMAIL OTP FOR NEW ACCOUNT
router.post('/register', authController.registerCustomer);

// CUSTOMER REGISTRATION STEP 2 -> VERIFY EMAIL OTP & CREATE ACCOUNT
router.post('/verify-register-otp', authController.verifyRegistrationOtp);

// RESEND CUSTOMER REGISTRATION OTP
router.post('/resend-register-otp', authController.resendRegistrationOtp);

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

// GET ALL RIDERS
router.get('/riders', authController.getAllRiders);

// ADD NEW RIDER (OWNER ONLY) + CREDENTIALS EMAIL
router.post('/add-rider', authController.addRider);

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