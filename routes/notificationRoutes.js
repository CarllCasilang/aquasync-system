const express = require('express');
const router = express.Router();
const db = require('../config/db');

// GET ALL NOTIFICATIONS (FOR OWNER / ADMIN DASHBOARD & LOGS)
router.get('/', async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT 
        n.*, 
        c.full_name AS customer_name,
        c.email AS customer_email,
        c.phone AS customer_phone
      FROM notifications n
      LEFT JOIN customers c ON n.customer_id = c.customer_id
      ORDER BY n.created_at DESC
      LIMIT 100
    `);
    res.json(rows);
  } catch (err) {
    console.error('Fetch all notifications error:', err);
    res.status(500).json({ error: 'Failed to load notifications' });
  }
});

// GET NOTIFICATIONS FOR A SPECIFIC CUSTOMER
router.get('/:customerId', async (req, res) => {
  const { customerId } = req.params;
  try {
    const [rows] = await db.execute(
      `SELECT 
        n.*, 
        c.full_name AS customer_name
       FROM notifications n
       LEFT JOIN customers c ON n.customer_id = c.customer_id
       WHERE n.customer_id = ?
       ORDER BY n.created_at DESC`,
      [customerId]
    );
    res.json(rows);
  } catch (err) {
    console.error('Fetch customer notifications error:', err);
    res.status(500).json({ error: 'Failed to load customer notifications' });
  }
});

// CLEAR ALL NOTIFICATIONS
router.delete('/', async (req, res) => {
  try {
    await db.execute('DELETE FROM notifications');
    res.json({ message: 'Notifications cleared' });
  } catch (err) {
    console.error('Clear notifications error:', err);
    res.status(500).json({ error: 'Failed to clear notifications' });
  }
});

module.exports = router;