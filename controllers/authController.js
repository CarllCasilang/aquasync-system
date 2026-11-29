const db = require('../config/db');
const bcrypt = require('bcryptjs');
const sendEmail = require('../utils/sendEmail');

// 1. Customer Self-Registration
exports.registerCustomer = async (req, res) => {
  const { full_name, email, password, phone, address, landmarks, map_link } = req.body;

  try {
    // Check if email already exists
    const [existing] = await db.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (existing.length > 0) {
      return res.status(400).json({ error: 'Email is already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Insert into customers table first
    const [custResult] = await db.execute(
      'INSERT INTO customers (full_name, phone, email, address, landmarks, map_link) VALUES (?, ?, ?, ?, ?, ?)',
      [full_name, phone, email, address, landmarks || '', map_link || '']
    );
    const customerId = custResult.insertId;

    // Insert into users table with role = 'customer'
    const [userResult] = await db.execute(
      'INSERT INTO users (full_name, email, password, password_hash, phone, role, customer_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [full_name, email, hashedPassword, hashedPassword, phone, 'customer', customerId]
    );

    // Send Welcome Email
    await sendEmail(
      email,
      'Welcome to AquaSync - Registration Successful',
      `Hi ${full_name}, your customer account has been created! You can now log in and order purified drinking water online.`
    );

    res.status(201).json({
      message: 'Registration successful! You can now log in.',
      user: {
        user_id: userResult.insertId,
        customer_id: customerId,
        full_name,
        email,
        phone,
        address,
        landmarks,
        map_link,
        role: 'customer',
      },
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: error.message });
  }
};

// 2. Login for Owner, Customer, and Rider
exports.login = async (req, res) => {
  const { email, password } = req.body;

  try {
    const [users] = await db.execute(
      `SELECT u.*, c.address, c.landmarks, c.map_link 
       FROM users u 
       LEFT JOIN customers c ON u.customer_id = c.customer_id 
       WHERE u.email = ?`,
      [email]
    );

    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = users[0];
    const storedHash = user.password || user.password_hash;

    const isMatch = storedHash ? await bcrypt.compare(password, storedHash) : false;
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Normalize role ('admin' -> 'owner', 'delivery_staff' -> 'rider')
    let normalizedRole = user.role;
    if (normalizedRole === 'admin') normalizedRole = 'owner';
    if (normalizedRole === 'delivery_staff') normalizedRole = 'rider';

    res.status(200).json({
      message: 'Login successful',
      user: {
        user_id: user.user_id,
        customer_id: user.customer_id,
        full_name: user.full_name,
        email: user.email,
        phone: user.phone,
        address: user.address || '',
        landmarks: user.landmarks || '',
        map_link: user.map_link || '',
        role: normalizedRole,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: error.message });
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
      // Fallback kung 'delivery_staff' ang nakalagay sa ENUM ng database
      [result] = await db.execute(
        'INSERT INTO users (full_name, email, password, password_hash, phone, role) VALUES (?, ?, ?, ?, ?, ?)',
        [full_name, email, hashedPassword, hashedPassword, phone, 'delivery_staff']
      );
    }

    // Huwag hayaang mag-crash ang addRider kung walang email config sa cloud
    try {
      await sendEmail(
        email,
        'AquaSync Rider Account Created',
        `Hi ${full_name}, the station owner created a Rider account for you. Log in using your email (${email}) to view assigned water deliveries.`
      );
    } catch (emailErr) {
      console.warn('Rider welcome email skipped:', emailErr.message);
    }

    res.status(201).json({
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
    res.status(500).json({ error: error.message });
  }
};

// 4. Get All Riders (For Owner dropdown & management)
exports.getAllRiders = async (req, res) => {
  try {
    const [riders] = await db.execute(
      "SELECT user_id, full_name, email, phone FROM users WHERE role IN ('rider', 'delivery_staff') ORDER BY user_id DESC"
    );
    res.status(200).json(riders);
  } catch (error) {
    console.error('Get riders error:', error);
    res.status(500).json({ error: error.message });
  }
};