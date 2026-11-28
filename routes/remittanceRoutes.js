const express = require('express');
const router = express.Router();
const db = require('../config/db');

async function ensureRemittancesTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS rider_remittances (
      remittance_id INT AUTO_INCREMENT PRIMARY KEY,
      rider_id INT NOT NULL,
      rider_name VARCHAR(255) NOT NULL,
      amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
      order_count INT NOT NULL DEFAULT 0,
      order_ids_json TEXT,
      status VARCHAR(32) NOT NULL DEFAULT 'pending',
      confirmed_by VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      confirmed_at TIMESTAMP NULL DEFAULT NULL
    )
  `);
}

// GET ALL REMITTANCES
router.get('/', async (req, res) => {
  try {
    await ensureRemittancesTable();
    const [rows] = await db.query(
      'SELECT * FROM rider_remittances ORDER BY remittance_id DESC'
    );
    res.json(rows);
  } catch (err) {
    console.error('Fetch remittances error:', err);
    res.status(500).json({ error: 'Failed to load remittances.' });
  }
});

// RIDER SUBMITS CASH REMITTANCE
router.post('/', async (req, res) => {
  try {
    await ensureRemittancesTable();
    const { rider_id, rider_name, amount, order_count, order_ids } = req.body;

    if (!rider_id || Number(amount) <= 0) {
      return res.status(400).json({ error: 'Invalid remittance details.' });
    }

    const idsArray = Array.isArray(order_ids) ? order_ids : [];
    const [result] = await db.query(
      `INSERT INTO rider_remittances 
        (rider_id, rider_name, amount, order_count, order_ids_json, status) 
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [
        Number(rider_id),
        rider_name || 'Rider',
        Number(amount),
        Number(order_count || idsArray.length || 0),
        JSON.stringify(idsArray)
      ]
    );

    const [created] = await db.query(
      'SELECT * FROM rider_remittances WHERE remittance_id = ?',
      [result.insertId]
    );

    res.json({
      message: 'Cash remittance submitted to Admin for confirmation.',
      remittance: created[0]
    });
  } catch (err) {
    console.error('Submit remittance error:', err);
    res.status(500).json({ error: 'Failed to submit cash remittance.' });
  }
});

// ADMIN CONFIRMS REMITTANCE + SENDS NOTIFY
router.put('/:id/confirm', async (req, res) => {
  try {
    await ensureRemittancesTable();
    const remittanceId = Number(req.params.id);
    const confirmedBy = req.body?.confirmed_by || 'Owner / Admin';

    const [rows] = await db.query(
      'SELECT * FROM rider_remittances WHERE remittance_id = ?',
      [remittanceId]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Remittance record not found.' });
    }

    const rem = rows[0];

    await db.query(
      `UPDATE rider_remittances 
       SET status = 'received', confirmed_by = ?, confirmed_at = NOW() 
       WHERE remittance_id = ?`,
      [confirmedBy, remittanceId]
    );

    try {
      const ids = JSON.parse(rem.order_ids_json || '[]');
      if (Array.isArray(ids) && ids.length > 0) {
        const placeholders = ids.map(() => '?').join(',');
        await db.query(
          `UPDATE orders SET payment_status = 'paid' WHERE order_id IN (${placeholders})`,
          ids
        );
      }
    } catch (e) {}

    const notifyMsg = `Remittance Received: Admin (${confirmedBy}) confirmed PHP ${Number(rem.amount).toFixed(2)} cash remittance from Rider ${rem.rider_name}.`;

    try {
      await db.query(
        'INSERT INTO notifications (customer_id, order_id, type, message) VALUES (?, ?, ?, ?)',
        [null, null, 'sms', notifyMsg]
      );
    } catch (e) {}

    const sendAquaSyncEmail = req.app.locals.sendAquaSyncEmail;
    if (typeof sendAquaSyncEmail === 'function') {
      try {
        const [riderRows] = await db.query(
          'SELECT email FROM users WHERE user_id = ? LIMIT 1',
          [rem.rider_id]
        );
        if (riderRows.length > 0 && riderRows[0].email) {
          await sendAquaSyncEmail({
            to: riderRows[0].email,
            subject: 'AquaSync - Cash Remittance Received by Admin',
            text: notifyMsg,
            html: `<p>${notifyMsg}</p>`
          });
        }
      } catch (e) {}
    }

    res.json({
      message: `Remittance #${remittanceId} marked as received and notified!`,
      notify_message: notifyMsg
    });
  } catch (err) {
    console.error('Confirm remittance error:', err);
    res.status(500).json({ error: 'Failed to confirm remittance.' });
  }
});

module.exports = router;