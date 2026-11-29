require('dotenv').config();

async function sendAquaSyncEmail(arg1, arg2, arg3, arg4 = null) {
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const senderEmail = (process.env.EMAIL_USER || '').trim();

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

  if (!toEmail || !brevoApiKey || !senderEmail) {
    console.log('Email skipped (missing recipient, BREVO_API_KEY, or EMAIL_USER)');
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
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': brevoApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'AquaSync - Rich In Wellness', email: senderEmail },
        to: [{ email: toEmail }],
        subject: subject,
        textContent: textMessage,
        htmlContent: customHtml || defaultHtml,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error('Brevo API error:', response.status, errText);
      return false;
    }

    console.log(`Email sent to ${toEmail} via Brevo`);
    return true;
  } catch (error) {
    console.error('Email send error:', error.message);
    return false;
  }
}

sendAquaSyncEmail.sendEmail = sendAquaSyncEmail;
sendAquaSyncEmail.sendAquaSyncEmail = sendAquaSyncEmail;

module.exports = sendAquaSyncEmail;