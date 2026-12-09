const os = require('os');
const fs = require('fs');
const http = require('http');
const path = require('path');

/**
 * Extracts the primary active LAN IPv4 address from network interfaces.
 * Prefers Wi-Fi interface (en0 on macOS) and ignores internal/link-local IPs.
 *
 * @param {object} interfaces
 * @returns {string}
 */
function getLanIp(interfaces = os.networkInterfaces()) {
  let fallbackIp = null;

  // Check en0 first (default Wi-Fi interface on macOS)
  if (interfaces.en0) {
    for (const net of interfaces.en0) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        return net.address;
      }
    }
  }

  // Iterate other network interfaces
  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        if (!fallbackIp) {
          fallbackIp = net.address;
        }
      }
    }
  }

  return fallbackIp || '127.0.0.1';
}

/**
 * Updates or inserts EXPO_PUBLIC_API_URL in .env content string.
 * Preserves other configuration keys and does not overwrite remote tunnel/HTTPS URLs.
 *
 * @param {string} envContent
 * @param {string} newIp
 * @param {number} port
 * @returns {string}
 */
function updateEnvContent(envContent = '', newIp, port = 5001) {
  // If user is intentionally using a remote tunnel (localtunnel, ngrok, cloudflare) or HTTPS, keep it
  const currentUrlMatch = envContent.match(/^EXPO_PUBLIC_API_URL=(.+)$/m);
  if (currentUrlMatch) {
    const currentUrl = currentUrlMatch[1].trim();
    if (
      currentUrl.startsWith('https://') ||
      currentUrl.includes('.loca.lt') ||
      currentUrl.includes('ngrok') ||
      currentUrl.includes('trycloudflare.com')
    ) {
      return envContent;
    }
  }

  const newTargetUrl = `http://${newIp}:${port}/api/v1`;
  const apiRegex = /^EXPO_PUBLIC_API_URL=.*$/m;

  if (apiRegex.test(envContent)) {
    return envContent.replace(apiRegex, `EXPO_PUBLIC_API_URL=${newTargetUrl}`);
  }

  const prefix = envContent.endsWith('\n') || envContent.length === 0 ? '' : '\n';
  return `${envContent}${prefix}EXPO_PUBLIC_API_URL=${newTargetUrl}\n`;
}

/**
 * Reads .env file, detects current active LAN IP, and updates EXPO_PUBLIC_API_URL.
 *
 * @param {string} envFilePath
 * @param {number} port
 * @returns {string} The active IP address
 */
function syncIp(envFilePath = path.resolve(__dirname, '../.env'), port = 5001) {
  const activeIp = getLanIp();
  let existingContent = '';

  if (fs.existsSync(envFilePath)) {
    existingContent = fs.readFileSync(envFilePath, 'utf8');
  }

  const updatedContent = updateEnvContent(existingContent, activeIp, port);
  fs.writeFileSync(envFilePath, updatedContent, 'utf8');

  console.log(`[Nomadix Auto-IP] 📡 Synchronized LAN IP: ${activeIp} (Port ${port}) -> ${envFilePath}`);
  return activeIp;
}

/**
 * Performs a fast 1.5s pre-flight health check against the local Nomadix backend
 * when starting the client from terminal so the developer is warned immediately
 * if the backend isn't running on port 5001.
 */
function checkBackendHealth(ip, port = 5001, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: ip, port, path: '/health', timeout: timeoutMs },
      (res) => {
        res.resume();
        resolve({ ok: res.statusCode === 200, statusCode: res.statusCode });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, reason: 'timeout' });
    });
    req.on('error', (err) => {
      resolve({ ok: false, reason: err.code || err.message });
    });
  });
}

if (require.main === module) {
  const activeIp = syncIp();
  checkBackendHealth(activeIp, 5001).then((res) => {
    if (res.ok) {
      console.log(`[Nomadix Pre-Flight] ✅ Backend reachable at http://${activeIp}:5001/health`);
    } else {
      console.warn(
        `\n[Nomadix Pre-Flight] ⚠️  WARNING: Cannot connect to backend at http://${activeIp}:5001/health (${res.reason || res.statusCode}).`
      );
      console.warn(
        `[Nomadix Pre-Flight] 👉 Please start backend first: cd server && node src/server.js\n`
      );
    }
  });
}

module.exports = {
  getLanIp,
  updateEnvContent,
  syncIp,
  checkBackendHealth,
};
