const axios = require('axios');

const API_KEY = process.env.TEXTBEE_API_KEY || 'YOUR_TEXTBEE_API_KEY';
const DEVICE_ID = process.env.TEXTBEE_DEVICE_ID || 'YOUR_TEXTBEE_DEVICE_ID';

/**
 * Utility function para magpadala ng SMS gamit ang nakakabit na Android phone
 * @param {string} phoneNumber - Cellphone number ng customer (e.g. 09693625682)
 * @param {string} message - Ang SMS notification message
 */
const sendSms = async (phoneNumber, message) => {
  try {
    // Formatting: Siguraduhing malinis ang phone number format
    let formattedPhone = phoneNumber.trim().replace(/\s+/g, '');
    
    // I-convert ang local 09xx papuntang +639xx kung kinakailangan
    if (formattedPhone.startsWith('09')) {
      formattedPhone = '+63' + formattedPhone.slice(1);
    }

    const response = await axios.post(
      `https://api.textbee.dev/api/v1/gateway/devices/${DEVICE_ID}/send-sms`,
      {
        recipients: [formattedPhone],
        message: message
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
    return { success: false, error: error.message };
  }
};

module.exports = sendSms;