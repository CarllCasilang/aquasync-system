const crypto = require('crypto');
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const sendEmail = require('../utils/sendEmail');

// In-memory OTP store (keyed by challengeToken)
const otpChallenges = new Map();
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes

function cleanupExpiredOtps() {
  const now = Date.now();
  for (const [token, entry] of otpChallenges.entries()) {
    if (entry.expiresAt <= now) {
      otpChallenges.delete(token);
    }
  }
}

function normalizeRole(role) {
  if (role === 'admin') return 'owner';
  if (role === 'delivery_staff') return 'rider';
  return role || 'customer';
}

function maskEmail(email) {
  const str = String(email || '');
  const [userPart, domainPart] = str.split('@');
  if (!userPart || !domainPart) return str;
  const visible = userPart.slice(0, 2);
  return `${visible}${'*'.repeat(Math.max(2, userPart.length - 2))}@${domainPart}`;
}

async function dispatchEmail(req, to, subject, text, html) {
  const appMailer = req && req.app && req.app.locals && req.app.locals.sendAquaSyncEmail;
  if (typeof appMailer === 'function') {
    const res = await appMailer({ to, subject, text, html });
    return res !== false;
  }
  if (typeof sendEmail === 'function') {
    const res = await sendEmail(to, subject, text, html);
    return res !== false;
  }
  return false;
}

async function createRegistrationOtpChallenge(req, registrationData) {
  cleanupExpiredOtps();

  const code = String(crypto.randomInt(100000, 999999));
  const challengeToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + OTP_TTL_MS;

  otpChallenges.set(challengeToken, {
    purpose: 'register_customer',
    code,
    expiresAt,
    attempts: 0,
    payload: registrationData,
  });

  console.log('\n========================================');
  console.log(`[DEV REGISTER OTP] Email: ${registrationData.email}`);
  console.log(`[DEV REGISTER OTP] Code : ${code}`);
  console.log('========================================\n');

  const emailSubject = 'AquaSync Account Registration OTP';
  const emailText = `Hi ${registrationData.full_name}, your AquaSync account registration OTP is ${code}. It will expire in 5 minutes.`;
  const emailHtml = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
      <h2 style="color: #0284c7; margin-bottom: 6px;">Verify Your AquaSync Email</h2>
      <p>Hi <strong>${registrationData.full_name}</strong>,</p>
      <p>Enter this 6-digit One-Time Password (OTP) to complete your customer account registration for <strong>Rich In Wellness Purified Drinking Water</strong>:</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; padding: 12px 18px; background: #f1f5f9; border-radius: 8px; display: inline-block; color: #0f172a;">
        ${code}
      </div>
      <p style="margin-top: 12px; font-size: 13px; color: #475569;">This code expires in 5 minutes.</p>
    </div>
  `;

  let emailSent = false;
  try {
    emailSent = await dispatchEmail(req, registrationData.email, emailSubject, emailText, emailHtml);
  } catch (err) {
    console.warn('Registration OTP email failed:', err.message);
  }

  return {
    challenge_token: challengeToken,
    expires_in_seconds: 300,
    delivery_channels: emailSent ? [`Email (${maskEmail(registrationData.email)})`] : [],
    dev_otp: code,
  };
}

// 1A. Customer Registration Step 1: Validate & Send Email OTP Only (For New Account Creation)
exports.registerCustomer = async (req, res) => {
  const { full_name, email, password, phone, address, landmarks, map_link } = req.body;

  try {
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    const cleanAddress = String(address || '').trim();

    if (!cleanName || !cleanEmail || !password || !cleanPhone) {
      return res.status(400).json({ error: 'Full name, email, phone, and password are required.' });
    }

    const [existing] = await db.execute(
      'SELECT user_id FROM users WHERE LOWER(email) = LOWER(?)',
      [cleanEmail]
    );
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already registered. Please log in instead.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const otpMeta = await createRegistrationOtpChallenge(req, {
      full_name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      hashedPassword,
      address: cleanAddress,
      landmarks: String(landmarks || '').trim(),
      map_link: String(map_link || '').trim(),
    });

    const channelText =
      otpMeta.delivery_channels.length > 0
        ? ` to ${otpMeta.delivery_channels.join(', ')}`
        : '';

    return res.status(200).json({
      requires_otp: true,
      registration_otp: true,
      message: `Verification OTP sent${channelText}. Enter the 6-digit code to finish creating your account.`,
      challenge_token: otpMeta.challenge_token,
      expires_in_seconds: otpMeta.expires_in_seconds,
      delivery_channels: otpMeta.delivery_channels,
      dev_otp: otpMeta.dev_otp,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ error: error.message });
  }
};

// 1B. Customer Registration Step 2: Verify Email OTP & Create Account
exports.verifyRegistrationOtp = async (req, res) => {
  cleanupExpiredOtps();
  const { challenge_token, otp_code } = req.body;

  if (!challenge_token || !otp_code) {
    return res.status(400).json({ error: 'Challenge token and 6-digit OTP code are required.' });
  }

  const tokenKey = String(challenge_token).trim();
  const entry = otpChallenges.get(tokenKey);

  if (!entry || entry.purpose !== 'register_customer') {
    return res.status(400).json({ error: 'Registration OTP session expired or invalid. Please register again.' });
  }

  if (Date.now() > entry.expiresAt) {
    otpChallenges.delete(tokenKey);
    return res.status(400).json({ error: 'OTP has expired. Please register again to request a new code.' });
  }

  if (entry.attempts >= 5) {
    otpChallenges.delete(tokenKey);
    return res.status(429).json({ error: 'Too many invalid OTP attempts. Please start registration again.' });
  }

  if (String(otp_code).trim() !== entry.code) {
    entry.attempts += 1;
    return res.status(400).json({ error: 'Invalid OTP code. Please try again.' });
  }

  otpChallenges.delete(tokenKey);

  const data = entry.payload;

  try {
    const [existing] = await db.execute(
      'SELECT user_id FROM users WHERE LOWER(email) = LOWER(?)',
      [data.email]
    );
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already registered. Please log in instead.' });
    }

    const [custResult] = await db.execute(
      'INSERT INTO customers (full_name, phone, email, address, landmarks, map_link) VALUES (?, ?, ?, ?, ?, ?)',
      [data.full_name, data.phone, data.email, data.address, data.landmarks, data.map_link]
    );
    const customerId = custResult.insertId;

    const [userResult] = await db.execute(
      'INSERT INTO users (full_name, email, password, password_hash, phone, role, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        data.full_name,
        data.email,
        data.hashedPassword,
        data.hashedPassword,
        data.phone,
        'customer',
        customerId,
      ]
    );

    try {
      await dispatchEmail(
        req,
        data.email,
        'Welcome to AquaSync - Account Registered',
        `Hi ${data.full_name}, your AquaSync account for Rich In Wellness Purified Drinking Water is now active. Delivery Address: ${data.address || 'N/A'}.`,
        `
          <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="color: #0284c7;">Welcome to AquaSync!</h2>
            <p>Hi <strong>${data.full_name}</strong>,</p>
            <p>Your customer account for <strong>Rich In Wellness Purified Drinking Water</strong> is now verified and active.</p>
            <p><strong>Delivery Address:</strong> ${data.address || 'N/A'}</p>
            <p>Next time you log in, you can sign in directly with your email and password without needing an OTP.</p>
          </div>
        `
      );
    } catch (emailErr) {
      console.warn('Welcome email skipped:', emailErr.message);
    }

    return res.status(201).json({
      message: 'Email verified! Registration successful.',
      user: {
        user_id: userResult.insertId,
        customer_id: customerId,
        full_name: data.full_name,
        email: data.email,
        phone: data.phone,
        address: data.address,
        landmarks: data.landmarks,
        map_link: data.map_link,
        role: 'customer',
      },
    });
  } catch (error) {
    console.error('Verify registration OTP error:', error);
    return res.status(500).json({ error: error.message });
  }
};

// 1C. Resend Registration OTP
exports.resendRegistrationOtp = async (req, res) => {
  cleanupExpiredOtps();
  const { challenge_token } = req.body;

  if (!challenge_token) {
    return res.status(400).json({ error: 'Challenge token is required.' });
  }

  const tokenKey = String(challenge_token).trim();
  const oldEntry = otpChallenges.get(tokenKey);

  if (!oldEntry || oldEntry.purpose !== 'register_customer') {
    return res.status(400).json({ error: 'Registration OTP session expired. Please register again.' });
  }

  otpChallenges.delete(tokenKey);
  const otpMeta = await createRegistrationOtpChallenge(req, oldEntry.payload);

  return res.status(200).json({
    requires_otp: true,
    registration_otp: true,
    message: 'A new 6-digit verification OTP has been sent to your email.',
    challenge_token: otpMeta.challenge_token,
    expires_in_seconds: otpMeta.expires_in_seconds,
    delivery_channels: otpMeta.delivery_channels,
    dev_otp: otpMeta.dev_otp,
  });
};

// 2. Direct Login (No OTP for existing accounts; goes straight to dashboard)
exports.login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const [users] = await db.execute(
      `SELECT u.*, c.customer_id AS linked_customer_id, c.address, c.landmarks, c.map_link 
       FROM users u 
       LEFT JOIN customers c ON (u.customer_id = c.customer_id OR LOWER(u.email) = LOWER(c.email))
       WHERE LOWER(u.email) = ?
       LIMIT 1`,
      [cleanEmail]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = users[0];
    const storedHash = user.password || user.password_hash;

    let isMatch = false;
    if (storedHash && storedHash.startsWith('$2')) {
      isMatch = await bcrypt.compare(password, storedHash);
    } else if (storedHash) {
      isMatch = storedHash === password;
    }

    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const normalizedRole = normalizeRole(user.role);
    const safeUser = {
      user_id: user.user_id,
      customer_id: user.customer_id || user.linked_customer_id || null,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      address: user.address || '',
      landmarks: user.landmarks || '',
      map_link: user.map_link || '',
      role: normalizedRole,
    };

    return res.status(200).json({
      requires_otp: false,
      message: 'Login successful!',
      user: safeUser,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: error.message });
  }
};

// 3. Owner Adds a Rider Account
exports.addRider = async (req, res) => {
  const { full_name, email, password, phone } = req.body;

  try {
    const [existing] = await db.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already in use.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    let result;
    try {
      [result] = await db.execute(
        'INSERT INTO users (full_name, email, password, password_hash, phone, role) VALUES (?, ?, ?, ?, ?, ?)',
        [full_name, email, hashedPassword, hashedPassword, phone, 'rider']
      );
    } catch (insertErr) {
      [result] = await db.execute(
        'INSERT INTO users (full_name, email, password, password_hash, phone, role) VALUES (?, ?, ?, ?, ?, ?)',
        [full_name, email, hashedPassword, hashedPassword, phone, 'delivery_staff']
      );
    }

    try {
      await dispatchEmail(
        req,
        email,
        'AquaSync Rider Account Created',
        `Hi ${full_name}, the station owner created a Rider account for you. Log in using your email (${email}) to view assigned water deliveries.`,
        `
          <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="color: #0284c7;">AquaSync Rider Account Ready</h2>
            <p>Hi <strong>${full_name}</strong>,</p>
            <p>You have been registered as a delivery rider for <strong>Rich In Wellness Purified Drinking Water</strong>.</p>
            <p><strong>Login Email:</strong> ${email}</p>
          </div>
        `
      );
    } catch (emailErr) {
      console.warn('Rider welcome email skipped:', emailErr.message);
    }

    return res.status(201).json({
      message: 'Rider added successfully!',
      rider: {
        user_id: result.insertId,
        full_name,
        email,
        phone,
        role: 'rider',
      },
    });
  } catch (error) {
    console.error('Add rider error:', error);
    return res.status(500).json({ error: error.message });
  }
};

// 4. Get All Riders (For Owner dropdown & management)
exports.getAllRiders = async (req, res) => {
  try {
    const [riders] = await db.execute(
      "SELECT user_id, full_name, email, phone FROM users WHERE LOWER(role) IN ('rider', 'delivery_staff') ORDER BY user_id ASC"
    );
    return res.status(200).json(riders);
  } catch (error) {
    console.error('Get riders error:', error);
    return res.status(500).json({ error: error.message });
  }
};