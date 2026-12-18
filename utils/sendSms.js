const axios = require('axios');

const API_KEY = process.env.TEXTBEE_API_KEY || 'YOUR_TEXTBEE_API_KEY';
const DEVICE_ID = process.env.TEXTBEE_DEVICE_ID || 'YOUR_TEXTBEE_DEVICE_ID';

function formatPhPhone(phoneNumber) {
  let cleaned = String(phoneNumber || '').trim().replace(/[\s-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('09')) {
    return '+63' + cleaned.slice(1);
  }
  if (cleaned.startsWith('639')) {
    return '+' + cleaned;
  }
  return cleaned;
}

/**
 * Utility function para magpadala ng SMS gamit ang TextBee Android gateway
 * @param {string} phoneNumber
 * @param {string} message
 */
const sendSms = async (phoneNumber, message) => {
  try {
    const formattedPhone = formatPhPhone(phoneNumber);
    if (!formattedPhone) {
      return { success: false, error: 'Missing or invalid phone number' };
    }

    const response = await axios.post(
      `https://api.textbee.dev/api/v1/gateway/devices/${DEVICE_ID}/send-sms`,
      {
        recipients: [formattedPhone],
        message: String(message || '').trim()
      },
      {
        headers: {
          'x-api-key': API_KEY,
          'Content-Type': 'application/json'
        }
      }
    );

    console.log(`[SMS SUCCESS] Naisend ang text kay ${formattedPhone}:`, response.data);
    return { success: true, data: response.data };
  } catch (error) {
    console.error(`[SMS ERROR] Nag-fail magtext kay ${phoneNumber}:`, error.response?.data || error.message);
    return { success: false, error: error.response?.data?.message || error.message };
  }
};

module.exports = sendSms;