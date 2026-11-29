const nodemailer = require('nodemailer');
require('dotenv').config();

const emailUser = (process.env.EMAIL_USER || '').trim();
const emailPass = (process.env.EMAIL_PASS || '').trim();

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: emailUser,
    pass: emailPass,
  },
});

async function sendAquaSyncEmail(arg1, arg2, arg3, arg4 = null) {
  let toEmail, subject, textMessage, customHtml;

  // Suportahan ang object format: { to, subject, text, html }
  if (typeof arg1 === 'object' && arg1 !== null) {
    toEmail = arg1.to;
    subject = arg1.subject;
    textMessage = arg1.text;
    customHtml = arg1.html || null;
  } else {
    // Suportahan din ang lumang 4-argument format: (toEmail, subject, textMessage, customHtml)
    toEmail = arg1;
    subject = arg2;
    textMessage = arg3;
    customHtml = arg4;
  }

  if (!toEmail || !emailUser || !emailPass) {
    console.log('Email skipped (missing recipient or EMAIL_USER / EMAIL_PASS in environment)');
    return false;
  }

  const defaultHtml = `
    <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px; max-width: 500px;">
      <h2 style="color: #0284c7; margin-bottom: 10px;">AquaSync Water Refilling Station</h2>
      <p style="color: #334155; font-size: 14px; line-height: 1.6;">${textMessage}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
      <p style="color: #64748b; font-size: 12px;">Rich In Wellness Purified Drinking Water</p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"AquaSync - Rich In Wellness" <${emailUser}>`,
      to: toEmail,
      subject: subject,
      text: textMessage,
      html: customHtml || defaultHtml,
    });
    console.log(`Email sent to ${toEmail}`);
    return true;
  } catch (error) {
    console.error('Email send error:', error.message);
    return false;
  }
}

module.exports = { sendAquaSyncEmail };