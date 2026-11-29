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

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`AquaSync Server running on port ${PORT}`);
});