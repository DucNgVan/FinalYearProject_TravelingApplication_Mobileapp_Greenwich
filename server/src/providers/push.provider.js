const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN_REGEX = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9\-_:.+]+\]$/;

class PushProvider {
  isValidExpoPushToken(token) {
    return typeof token === 'string' && EXPO_TOKEN_REGEX.test(token.trim());
  }

  async sendExpoPush(messages = []) {
    const validMessages = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && this.isValidExpoPushToken(m.to))
      .map((m) => ({
        to: m.to.trim(),
        sound: m.sound || 'default',
        title: String(m.title || 'Nomadix'),
        body: String(m.body || ''),
        data: m.data || {},
        priority: m.priority || 'high',
      }));

    if (validMessages.length === 0) {
      return { sent: 0, failed: 0, tickets: [] };
    }

    const headers = {
      Accept: 'application/json',
      'Accept-encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (process.env.EXPO_ACCESS_TOKEN) {
      headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
    }

    const tickets = [];
    let sent = 0;
    let failed = 0;

    // Expo Push API supports up to 100 messages per HTTP batch
    for (let i = 0; i < validMessages.length; i += 100) {
      const chunk = validMessages.slice(i, i + 100);
      try {
        const res = await fetch(EXPO_PUSH_ENDPOINT, {
          method: 'POST',
          headers,
          body: JSON.stringify(chunk),
        });
        if (!res.ok) {
          failed += chunk.length;
          continue;
        }
        const json = await res.json().catch(() => ({}));
        const data = Array.isArray(json.data) ? json.data : [];
        for (const ticket of data) {
          tickets.push(ticket);
          if (ticket && ticket.status === 'ok') sent += 1;
          else failed += 1;
        }
        if (data.length === 0) {
          sent += chunk.length;
        }
      } catch (_) {
        failed += chunk.length;
      }
    }

    return { sent, failed, tickets };
  }
}

module.exports = new PushProvider();
