const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

async function sendAquaSyncEmail({ to, subject, text, html }) {
  if (!to) {
    return { sent: false, reason: 'No recipient email address provided' };
  }

  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    console.log('[EMAIL PREVIEW - SET EMAIL_USER AND EMAIL_PASS IN .ENV]', {
      to,
      subject,
      text
    });
    return { sent: false, preview: true };
  }

  try {
    const info = await transporter.sendMail({
      from: `"${process.env.STATION_NAME || 'AquaSync'}" <${process.env.EMAIL_USER}>`,
      to,
      subject,
      text,
      html
    });
    console.log('Email sent successfully to:', to, '| Message ID:', info.messageId);
    return { sent: true, messageId: info.messageId };
  } catch (err) {
    console.error('Error sending email:', err.message);
    return { sent: false, error: err.message };
  }
}

module.exports = { sendAquaSyncEmail };