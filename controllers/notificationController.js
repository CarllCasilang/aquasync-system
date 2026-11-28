const db = require('../config/db');

// Get notifications for a customer
exports.getCustomerNotifications = async (req, res) => {
  const { customerId } = req.params;
  try {
    const [notifications] = await db.execute(
      `SELECT * FROM notifications WHERE customer_id = ? ORDER BY created_at DESC`,
      [customerId]
    );
    res.status(200).json(notifications);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Mark notification as read
exports.markAsRead = async (req, res) => {
  const { id } = req.params;
  try {
    await db.execute(`UPDATE notifications SET is_read = TRUE WHERE notification_id = ?`, [id]);
    res.status(200).json({ message: 'Notification marked as read' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};