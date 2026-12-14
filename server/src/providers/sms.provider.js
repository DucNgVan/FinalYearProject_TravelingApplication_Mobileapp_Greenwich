class SmsProvider {
  isTwilioConfigured() {
    const selected = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
    if (selected && selected !== 'twilio') return false;
    return Boolean(
      process.env.TWILIO_ACCOUNT_SID &&
        process.env.TWILIO_AUTH_TOKEN &&
        process.env.TWILIO_FROM_NUMBER
    );
  }

  isWebhookConfigured() {
    return Boolean(process.env.SMS_PROVIDER_API_KEY && process.env.SMS_PROVIDER_URL);
  }

  isLiveConfigured() {
    return this.isTwilioConfigured() || this.isWebhookConfigured();
  }

  getCapabilities() {
    if (this.isTwilioConfigured()) {
      return { mode: 'LIVE', provider: 'TWILIO' };
    }
    if (this.isWebhookConfigured()) {
      return { mode: 'LIVE', provider: 'HTTP_WEBHOOK' };
    }
    return { mode: 'SANDBOX', provider: 'SANDBOX_FALLBACK' };
  }

  async sendOtpSms({ to, code, expiresInSeconds = 300 }) {
    const cleanTo = String(to || '').trim();
    const minutes = Math.max(1, Math.round(Number(expiresInSeconds || 300) / 60));
    const messageBody = `Nomadix verification code: ${code}. Valid for ${minutes} minutes. Do not share this code.`;

    if (this.isTwilioConfigured()) {
      const sid = process.env.TWILIO_ACCOUNT_SID;
      const token = process.env.TWILIO_AUTH_TOKEN;
      const from = process.env.TWILIO_FROM_NUMBER;
      const authHeader = `Basic ${Buffer.from(`${sid}:${token}`).toString('base64')}`;
      const bodyParams = new URLSearchParams({
        To: cleanTo,
        From: from,
        Body: messageBody,
      });

      const response = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: bodyParams.toString(),
        }
      );

      if (!response.ok) {
        const text = typeof response.text === 'function' ? await response.text() : '';
        throw new Error(`Twilio SMS failed (${response.status}): ${text}`);
      }

      const data = await response.json();
      return {
        delivered: true,
        mode: 'LIVE',
        provider: 'TWILIO',
        messageId: data.sid || null,
        status: data.status || 'queued',
      };
    }

    if (this.isWebhookConfigured()) {
      const response = await fetch(process.env.SMS_PROVIDER_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.SMS_PROVIDER_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: cleanTo,
          code: String(code),
          message: messageBody,
          expiresInSeconds,
        }),
      });

      if (!response.ok) {
        const text = typeof response.text === 'function' ? await response.text() : '';
        throw new Error(`SMS webhook failed (${response.status}): ${text}`);
      }

      const data = await response.json().catch(() => ({}));
      return {
        delivered: true,
        mode: 'LIVE',
        provider: 'HTTP_WEBHOOK',
        messageId: data.id || data.messageId || null,
        status: 'sent',
      };
    }

    return {
      delivered: false,
      mode: 'SANDBOX',
      provider: 'SANDBOX_FALLBACK',
      messageId: null,
      status: 'sandbox_logged',
    };
  }
}

module.exports = new SmsProvider();
