const express = require('express');
const router = express.Router();
const db = require('../config/db');

// GET ALL CUSTOMERS
router.get('/', async (req, res) => {
  try {
    const [customers] = await db.execute(
      'SELECT * FROM customers ORDER BY customer_id DESC'
    );
    res.json(customers);
  } catch (err) {
    console.error('Fetch customers error:', err);
    res.status(500).json({ error: 'Failed to load customers' });
  }
});

// ADD NEW CUSTOMER (WALK-IN / OWNER)
router.post('/', async (req, res) => {
  const { full_name, email, phone, address, landmarks, map_link } = req.body;
  try {
    const [result] = await db.execute(
      'INSERT INTO customers (full_name, email, phone, address, landmarks, map_link) VALUES (?, ?, ?, ?, ?, ?)',
      [full_name, email || null, phone, address, landmarks || '', map_link || '']
    );
    res.status(201).json({
      message: 'Customer added successfully',
      customer_id: result.insertId
    });
  } catch (err) {
    console.error('Add customer error:', err);
    res.status(500).json({ error: 'Failed to add customer' });
  }
});

// DELETE CUSTOMER ACCOUNT & RECORD (SAFE DELETE)
router.delete('/:id', async (req, res) => {
  const customerId = req.params.id;
  try {
    const [custRows] = await db.execute(
      'SELECT customer_id, email FROM customers WHERE customer_id = ?',
      [customerId]
    );

    if (custRows.length === 0) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    const customerEmail = custRows[0].email;

    await db.execute('SET FOREIGN_KEY_CHECKS = 0');
    await db.execute('DELETE FROM notifications WHERE customer_id = ?', [customerId]);
    await db.execute('DELETE FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE customer_id = ?)', [customerId]);
    await db.execute('DELETE FROM orders WHERE customer_id = ?', [customerId]);
    await db.execute('DELETE FROM customers WHERE customer_id = ?', [customerId]);

    if (customerEmail) {
      await db.execute('DELETE FROM users WHERE email = ? AND role = "customer"', [customerEmail]);
    }

    await db.execute('SET FOREIGN_KEY_CHECKS = 1');

    res.json({ message: 'Customer deleted successfully' });
  } catch (err) {
    await db.execute('SET FOREIGN_KEY_CHECKS = 1').catch(() => {});
    console.error('Delete customer error:', err);
    res.status(500).json({ error: err.sqlMessage || 'Failed to delete customer' });
  }
});

module.exports = router;