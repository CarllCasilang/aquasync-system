require('dotenv').config();
const nodemailer = require('nodemailer');

async function sendAquaSyncEmail(arg1, arg2, arg3, arg4 = null) {
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const emailUser = (process.env.EMAIL_USER || '').trim();
  const emailPass = (process.env.EMAIL_PASS || '').replace(/\s+/g, '').trim();
  const stationName = (process.env.STATION_NAME || 'Rich In Wellness Purified Drinking Water').trim();

  let toEmail, subject, textMessage, customHtml;

  if (typeof arg1 === 'object' && arg1 !== null) {
    toEmail = arg1.to;
    subject = arg1.subject;
    textMessage = arg1.text;
    customHtml = arg1.html || null;
  } else {
    toEmail = arg1;
    subject = arg2;
    textMessage = arg3;
    customHtml = arg4;
  }

  if (!toEmail) {
    console.log('Email skipped (missing recipient)');
    return false;
  }

  const defaultHtml = `
    <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px; max-width: 500px;">
      <h2 style="color: #0284c7; margin-bottom: 10px;">AquaSync Water Refilling Station</h2>
      <p style="color: #334155; font-size: 14px; line-height: 1.6;">${textMessage}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 16px 0;" />
      <p style="color: #64748b; font-size: 12px;">${stationName}</p>
    </div>
  `;

  // 1. Subukan muna ang Brevo API kung may BREVO_API_KEY
  if (brevoApiKey && emailUser) {
    try {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'accept': 'application/json',
          'api-key': brevoApiKey,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: `AquaSync - ${stationName}`, email: emailUser },
          to: [{ email: toEmail }],
          subject: subject,
          textContent: textMessage,
          htmlContent: customHtml || defaultHtml,
        }),
      });

      if (response.ok) {
        console.log(`Email sent to ${toEmail} via Brevo`);
        return true;
      } else {
        const errText = await response.text();
        console.error('Brevo API error:', response.status, errText);
      }
    } catch (error) {
      console.error('Brevo send error:', error.message);
    }
  }

  // 2. Fallback sa Gmail SMTP (EMAIL_USER + EMAIL_PASS)
  if (emailUser && emailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: 'gmail',
        auth: {
          user: emailUser,
          pass: emailPass,
        },
      });

      await transporter.sendMail({
        from: `"AquaSync - ${stationName}" <${emailUser}>`,
        to: toEmail,
        subject: subject,
        text: textMessage,
        html: customHtml || defaultHtml,
      });

      console.log(`Email sent to ${toEmail} via Gmail SMTP`);
      return true;
    } catch (error) {
      console.error('Gmail SMTP error:', error.message);
      return false;
    }
  }

  console.log('Email skipped (missing BREVO_API_KEY or EMAIL_USER / EMAIL_PASS)');
  return false;
}

sendAquaSyncEmail.sendEmail = sendAquaSyncEmail;
sendAquaSyncEmail.sendAquaSyncEmail = sendAquaSyncEmail;

module.exports = sendAquaSyncEmail;