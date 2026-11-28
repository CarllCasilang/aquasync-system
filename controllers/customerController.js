const db = require('../config/db');

// GET all customers
exports.getAllCustomers = async (req, res) => {
  try {
    if (db.query) {
      const [rows] = await db.query('SELECT * FROM customers ORDER BY customer_id DESC');
      return res.json(rows);
    } else {
      db.all('SELECT * FROM customers ORDER BY customer_id DESC', [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
      });
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
};

// ADD new customer
exports.addCustomer = async (req, res) => {
  try {
    const { full_name, phone, address, landmarks } = req.body;
    if (db.query) {
      const [result] = await db.query(
        'INSERT INTO customers (full_name, phone, address, landmarks) VALUES (?, ?, ?, ?)',
        [full_name, phone, address, landmarks]
      );
      return res.status(201).json({ id: result.insertId, full_name, phone, address, landmarks });
    } else {
      db.run(
        'INSERT INTO customers (full_name, phone, address, landmarks) VALUES (?, ?, ?, ?)',
        [full_name, phone, address, landmarks],
        function (err) {
          if (err) return res.status(500).json({ error: err.message });
          res.status(201).json({ id: this.lastID, full_name, phone, address, landmarks });
        }
      );
    }
  } catch (error) {
    res.status(500).json({ error: 'Failed to add customer' });
  }
};

// DELETE customer (Clears foreign key dependencies first)
exports.deleteCustomer = async (req, res) => {
  try {
    const { id } = req.params;

    if (db.query) {
      // 1. Burahin muna ang kahit anong kaugnay na order items / orders
      await db.query('DELETE FROM order_items WHERE order_id IN (SELECT order_id FROM orders WHERE customer_id = ?)', [id]).catch(() => {});
      await db.query('DELETE FROM orders WHERE customer_id = ?', [id]).catch(() => {});
      await db.query('DELETE FROM container_inventory WHERE customer_id = ?', [id]).catch(() => {});
      
      // 2. Burahin na ang mismong customer record
      await db.query('DELETE FROM customers WHERE customer_id = ?', [id]);
      
      return res.status(200).json({ message: 'Customer deleted successfully' });
    } else {
      db.serialize(() => {
        db.run('DELETE FROM orders WHERE customer_id = ?', [id]);
        db.run('DELETE FROM customers WHERE customer_id = ?', [id], (err) => {
          if (err) return res.status(500).json({ error: err.message });
          return res.status(200).json({ message: 'Customer deleted successfully' });
        });
      });
    }
  } catch (error) {
    console.error('Delete error:', error);
    return res.status(500).json({ error: 'Failed to delete customer from database' });
  }
};