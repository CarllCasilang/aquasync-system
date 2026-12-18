const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const db = require('./config/db');
const sendAquaSyncEmail = require('./utils/sendEmail');

const authRoutes = require('./routes/authRoutes');
const customerRoutes = require('./routes/customerRoutes');
const orderRoutes = require('./routes/orderRoutes');
const deliveryRoutes = require('./routes/deliveryRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const remittanceRoutes = require('./routes/remittanceRoutes');

const app = express();

// Make email helper accessible across all route files via req.app.locals.sendAquaSyncEmail
app.locals.sendAquaSyncEmail = sendAquaSyncEmail;

app.use(cors());
app.use(express.json());

// 1. Serve Static Files (HTML Frontend)
app.use(express.static(path.join(__dirname, 'public')));

// 2. Health Check Route (for UptimeRobot keep-alive)
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    res.status(200).json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({
      status: 'error',
      database: err.message,
    });
  }
});

// 3. API Routes
app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/remittances', remittanceRoutes);

// GET all customer feedback
app.get('/api/feedback', async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT feedback_id, customer_id, customer_name, order_id, rating,
              water_quality, delivery_speed, rider_service, comment, created_at
       FROM feedback
       ORDER BY created_at DESC, feedback_id DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('GET /api/feedback error:', err);
    res.status(500).json({ error: 'Failed to load feedback' });
  }
});

// POST new customer feedback
app.post('/api/feedback', async (req, res) => {
  try {
    const {
      customer_id = null,
      customer_name = 'Customer',
      order_id = null,
      rating = 5,
      water_quality = 5,
      delivery_speed = 5,
      rider_service = 5,
      comment = '',
    } = req.body;

    if (!String(comment).trim()) {
      return res.status(400).json({ error: 'Feedback comment is required' });
    }

    const clampRating = (val) => Math.max(1, Math.min(5, Number(val) || 5));

    const [result] = await db.query(
      `INSERT INTO feedback
        (customer_id, customer_name, order_id, rating, water_quality, delivery_speed, rider_service, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        customer_id ? Number(customer_id) : null,
        String(customer_name).trim() || 'Customer',
        order_id ? Number(order_id) : null,
        clampRating(rating),
        clampRating(water_quality),
        clampRating(delivery_speed),
        clampRating(rider_service),
        String(comment).trim(),
      ]
    );

    res.status(201).json({
      feedback_id: result.insertId,
      message: 'Feedback saved',
    });
  } catch (err) {
    console.error('POST /api/feedback error:', err);
    res.status(500).json({ error: 'Failed to save feedback' });
  }
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`AquaSync Server running on port ${PORT}`);
});