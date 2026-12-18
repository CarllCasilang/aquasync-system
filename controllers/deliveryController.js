const db = require('../config/db');
const sendSMSModule = require('../utils/sendSms');
const sendEmailModule = require('../utils/sendEmail');

async function triggerSMS(phone, message) {
  const fn = typeof sendSMSModule === 'function'
    ? sendSMSModule
    : sendSMSModule?.sendSMS;
  if (typeof fn !== 'function' || !phone) return;
  try {
    await fn(phone, message);
  } catch (err) {
    console.error('SMS notification error:', err.message);
  }
}

async function triggerEmail(to, subject, text, html) {
  const fn = typeof sendEmailModule === 'function'
    ? sendEmailModule
    : sendEmailModule?.sendEmail;
  if (typeof fn !== 'function' || !to) return;
  try {
    await fn(to, subject, text, html);
  } catch (err) {
    console.error('Delivery email notification error:', err.message);
  }
}

function buildDetailedStatusSms({ customerName, orderId, status, totalAmount, riderName, deliveryAddress, remarks }) {
  const name = customerName || 'Customer';
  const amount = Number(totalAmount || 0).toFixed(2);
  const riderLine = riderName ? `\nRider/Deliverer: ${riderName}` : '';
  const addrLine = deliveryAddress ? `\nAddress: ${deliveryAddress}` : '';
  const remarkLine = remarks ? `\nRemarks: ${remarks}` : '';

  const header = `AquaSync Update - Rich In Wellness\nHi ${name},`;
  const baseDetails = `\nOrder ID: #${orderId}\nTotal Amount: PHP ${amount}${riderLine}${addrLine}${remarkLine}`;

  switch (status) {
    case 'confirmed':
      return `${header} confirmed na ang order mo!${baseDetails}\nStatus: CONFIRMED. Inihahanda na namin ang water refill mo.`;
    case 'preparing':
      return `${header} inihahanda at nililinis na ang water refill para sa order mo.${baseDetails}\nStatus: PREPARING. Maghintay lang sandali bago ang dispatch.`;
    case 'out_for_delivery':
      return `${header} out for delivery na ang order mo!${baseDetails}\nStatus: OUT FOR DELIVERY. Papunta na ang rider natin, paki-handa ang bayad/container mo.`;
    case 'delivered':
      return `${header} na-deliver na ang order mo!${baseDetails}\nStatus: DELIVERED. Maraming salamat sa pagtangkilik sa Rich In Wellness Purified Drinking Water!`;
    case 'cancelled':
      return `${header} nakansela ang order mo.${baseDetails}\nStatus: CANCELLED. Kung may tanong o gusto mag-reorder, mag-message lang sa system.`;
    default:
      return `${header} may bagong update sa order mo.${baseDetails}\nStatus: ${String(status || 'UPDATED').replace(/_/g, ' ').toUpperCase()}`;
  }
}

exports.updateDeliveryStatus = async (req, res) => {
  const { order_id, status, updated_by, delivery_staff_id, remarks } = req.body;

  try {
    if (delivery_staff_id) {
      await db.execute(
        `UPDATE orders SET order_status = ?, delivery_staff_id = ? WHERE order_id = ?`,
        [status, delivery_staff_id, order_id]
      );
    } else {
      await db.execute(
        `UPDATE orders SET order_status = ? WHERE order_id = ?`,
        [status, order_id]
      );
    }

    await db.execute(
      `INSERT INTO delivery_logs (order_id, status, updated_by, remarks) VALUES (?, ?, ?, ?)`,
      [order_id, status, updated_by || 1, remarks || null]
    );

    const [rows] = await db.execute(
      `SELECT 
         o.customer_id,
         o.total_amount,
         COALESCE(o.delivery_address, c.address) AS delivery_address,
         c.phone, 
         c.email, 
         c.full_name, 
         u.full_name AS rider_name
       FROM orders o 
       JOIN customers c ON o.customer_id = c.customer_id 
       LEFT JOIN users u ON o.delivery_staff_id = u.user_id
       WHERE o.order_id = ?`,
      [order_id]
    );

    if (rows.length > 0) {
      const customer = rows[0];
      const msgText = buildDetailedStatusSms({
        customerName: customer.full_name,
        orderId: order_id,
        status,
        totalAmount: customer.total_amount,
        riderName: customer.rider_name,
        deliveryAddress: customer.delivery_address,
        remarks
      });

      await db.execute(
        `INSERT INTO notifications (customer_id, order_id, message, type) VALUES (?, ?, ?, 'sms')`,
        [customer.customer_id, order_id, msgText]
      );

      await triggerSMS(customer.phone, msgText);

      if (customer.email) {
        const cleanStatus = String(status || '').replace(/_/g, ' ').toUpperCase();
        const htmlBody = `
          <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1e293b;">
            <h2 style="color: #0284c7; margin-bottom: 6px;">Order #${order_id} Status Update</h2>
            <p style="white-space: pre-line;">${msgText}</p>
            <p><strong>Current Status:</strong> ${cleanStatus}</p>
            ${customer.rider_name ? `<p><strong>Assigned Rider:</strong> ${customer.rider_name}</p>` : ''}
            <p><strong>Total Amount:</strong> PHP ${Number(customer.total_amount || 0).toFixed(2)}</p>
          </div>
        `;
        await triggerEmail(
          customer.email,
          `AquaSync Order #${order_id} Status: ${cleanStatus}`,
          msgText,
          htmlBody
        );
      }
    }

    res.status(200).json({ message: 'Delivery status updated, SMS and Email sent!' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: error.message });
  }
};

exports.getOrderTrackingLogs = async (req, res) => {
  const { orderId } = req.params;
  try {
    const [logs] = await db.execute(
      `SELECT dl.*, u.full_name AS updated_by_name 
       FROM delivery_logs dl 
       LEFT JOIN users u ON dl.updated_by = u.user_id 
       WHERE dl.order_id = ? 
       ORDER BY dl.updated_at ASC`,
      [orderId]
    );
    res.status(200).json(logs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};