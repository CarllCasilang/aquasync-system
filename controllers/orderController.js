const db = require('../config/db');
const sendEmailModule = require('../utils/sendEmail');

async function triggerEmail(to, subject, text, html) {
  const fn = typeof sendEmailModule === 'function'
    ? sendEmailModule
    : sendEmailModule?.sendEmail;

  if (typeof fn !== 'function' || !to) return;
  try {
    await fn(to, subject, text, html);
  } catch (err) {
    console.error('Order email notification error:', err.message);
  }
}

// Create new order (Online Customer or Owner)
exports.createOrder = async (req, res) => {
  const { customer_id, delivery_staff_id, order_type, delivery_address, payment_method, total_amount, items, items_summary } = req.body;

  try {
    const [orderResult] = await db.execute(
      `INSERT INTO orders (customer_id, delivery_staff_id, order_type, delivery_address, payment_method, total_amount, order_status) 
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [customer_id, delivery_staff_id || null, order_type || 'delivery', delivery_address || null, payment_method || 'cash', total_amount]
    );

    const orderId = orderResult.insertId;

    if (items && items.length > 0) {
      for (const item of items) {
        await db.execute(
          `INSERT INTO order_items (order_id, product_id, quantity, price_per_unit, is_refill) 
           VALUES (?, ?, ?, ?, ?)`,
          [orderId, item.product_id, item.quantity, item.price_per_unit, item.is_refill ?? true]
        );
      }
    }

    const summaryText = items_summary || 'Water Refill';
    const formattedTotal = Number(total_amount || 0).toFixed(2);
    const msg = `Your AquaSync Order #${orderId} (${summaryText}) amounting to PHP ${formattedTotal} has been placed and is pending confirmation.`;

    await db.execute(
      `INSERT INTO notifications (customer_id, order_id, message, type) VALUES (?, ?, ?, 'in_app')`,
      [customer_id, orderId, msg]
    );

    // Send Email Notification to Customer
    const [custRows] = await db.execute('SELECT full_name, email FROM customers WHERE customer_id = ?', [customer_id]);
    if (custRows.length > 0 && custRows[0].email) {
      const cust = custRows[0];
      const htmlBody = `
        <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
          <h2 style="color: #0284c7; margin-bottom: 6px;">AquaSync Order Confirmation</h2>
          <p>Hi <strong>${cust.full_name}</strong>,</p>
          <p>We have received your order from <strong>Rich In Wellness Purified Drinking Water</strong>:</p>
          <ul>
            <li><strong>Order ID:</strong> #${orderId}</li>
            <li><strong>Items:</strong> ${summaryText}</li>
            <li><strong>Fulfillment:</strong> ${(order_type || 'delivery').replace(/_/g, ' ').toUpperCase()}</li>
            <li><strong>Payment Method:</strong> ${(payment_method || 'cash').toUpperCase()}</li>
            <li><strong>Total Amount:</strong> PHP ${formattedTotal}</li>
          </ul>
          <p>Status: <strong>PENDING CONFIRMATION</strong></p>
        </div>
      `;
      await triggerEmail(cust.email, `AquaSync Order #${orderId} Confirmation`, msg, htmlBody);
    }

    res.status(201).json({ message: 'Order created successfully', order_id: orderId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Reorder functionality
exports.reorder = async (req, res) => {
  const { previous_order_id } = req.body;

  try {
    const [originalOrders] = await db.execute(`SELECT * FROM orders WHERE order_id = ?`, [previous_order_id]);
    if (originalOrders.length === 0) {
      return res.status(404).json({ message: 'Previous order not found' });
    }

    const prevOrder = originalOrders[0];
    const [items] = await db.execute(`SELECT * FROM order_items WHERE order_id = ?`, [previous_order_id]);

    const [newOrder] = await db.execute(
      `INSERT INTO orders (customer_id, order_type, delivery_address, payment_method, total_amount, order_status) 
       VALUES (?, ?, ?, ?, ?, 'pending')`,
      [prevOrder.customer_id, prevOrder.order_type, prevOrder.delivery_address, prevOrder.payment_method, prevOrder.total_amount]
    );

    const newOrderId = newOrder.insertId;

    for (const item of items) {
      await db.execute(
        `INSERT INTO order_items (order_id, product_id, quantity, price_per_unit, is_refill) 
         VALUES (?, ?, ?, ?, ?)`,
        [newOrderId, item.product_id, item.quantity, item.price_per_unit, item.is_refill]
      );
    }

    const [custRows] = await db.execute('SELECT full_name, email FROM customers WHERE customer_id = ?', [prevOrder.customer_id]);
    if (custRows.length > 0 && custRows[0].email) {
      const cust = custRows[0];
      const msg = `Hi ${cust.full_name}, your reorder (#${newOrderId}) worth PHP ${Number(prevOrder.total_amount || 0).toFixed(2)} has been placed and is pending confirmation.`;
      await triggerEmail(cust.email, `AquaSync Reorder #${newOrderId} Confirmation`, msg);
    }

    res.status(201).json({ message: 'Reorder placed successfully', new_order_id: newOrderId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Fetch all orders with customer location & assigned rider/deliverer
exports.getAllOrders = async (req, res) => {
  const { period = 'all' } = req.query;

  try {
    let whereClause = '';
    const params = [];

    if (period === 'this_month') {
      whereClause = `WHERE YEAR(o.created_at) = YEAR(CURDATE()) AND MONTH(o.created_at) = MONTH(CURDATE())`;
    } else if (period === 'today') {
      whereClause = `WHERE DATE(o.created_at) = CURDATE()`;
    }

    const [orders] = await db.execute(
      `
      SELECT 
        o.order_id, 
        o.customer_id,
        o.delivery_staff_id,
        c.full_name AS customer_name, 
        c.phone,
        c.email AS customer_email,
        COALESCE(o.delivery_address, c.address) AS address,
        c.landmarks,
        c.map_link,
        u.full_name AS deliverer_name,
        o.order_type, 
        o.order_status, 
        o.payment_status,
        o.total_amount, 
        o.created_at 
      FROM orders o 
      JOIN customers c ON o.customer_id = c.customer_id 
      LEFT JOIN users u ON o.delivery_staff_id = u.user_id
      ${whereClause}
      ORDER BY o.created_at DESC
    `,
      params
    );
    res.status(200).json(orders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};