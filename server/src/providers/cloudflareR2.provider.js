const crypto = require('crypto');

function hmacSha256(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

function encodeS3Path(key) {
  return String(key || '')
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeRfc3986)
    .join('/');
}

function getAmzDate(date = new Date()) {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,            // YYYYMMDDTHHMMSSZ
    dateStamp: iso.slice(0, 8), // YYYYMMDD
  };
}

function deriveSigningKey(secretAccessKey, dateStamp, region = 'auto', service = 's3') {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  return hmacSha256(kService, 'aws4_request');
}

/**
 * Cloudflare R2 S3-Compatible Media Storage Provider (Images & Videos)
 * Uses pure Node.js crypto AWS Signature V4 (zero external SDK dependencies).
 */
class CloudflareR2Provider {
  getConfig() {
    const endpointRaw = String(process.env.R2_ENDPOINT || '').trim().replace(/\/+$/, '');
    let accountId = String(process.env.R2_ACCOUNT_ID || '').trim();
    if (!accountId && endpointRaw) {
      const m = endpointRaw.match(/https?:\/\/([a-z0-9]+)\.r2\.cloudflarestorage\.com/i);
      if (m) accountId = m[1];
    }
    const bucketName = String(process.env.R2_BUCKET_NAME || 'socialnomadix').trim();
    const accessKeyId = String(process.env.R2_ACCESS_KEY_ID || '').trim();
    const secretAccessKey = String(process.env.R2_SECRET_ACCESS_KEY || '').trim();
    const publicUrlBase = String(process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, '');
    const host = accountId ? `${accountId}.r2.cloudflarestorage.com` : '';
    const endpoint = host ? `https://${host}` : endpointRaw;

    return {
      accountId,
      bucketName,
      accessKeyId,
      secretAccessKey,
      publicUrlBase,
      host,
      endpoint,
      region: 'auto',
    };
  }

  isConfigured() {
    const cfg = this.getConfig();
    if (!cfg.accountId || !cfg.bucketName || !cfg.accessKeyId || !cfg.secretAccessKey) {
      return false;
    }
    if (/^(your_|mock_|changeme|placeholder)/i.test(cfg.accessKeyId)) return false;
    if (/^(your_|mock_|changeme|placeholder)/i.test(cfg.secretAccessKey)) return false;
    return true;
  }

  buildPublicUrl(key) {
    const cfg = this.getConfig();
    const cleanKey = String(key || '').replace(/^\/+/, '');
    if (cfg.publicUrlBase) {
      return `${cfg.publicUrlBase}/${cleanKey}`;
    }
    return `${cfg.endpoint}/${cfg.bucketName}/${cleanKey}`;
  }

  async uploadObject({ key, buffer, contentType = 'application/octet-stream' }) {
    const cfg = this.getConfig();
    if (!this.isConfigured()) {
      throw new Error('CLOUDFLARE_R2_NOT_CONFIGURED');
    }

    const bodyBuffer = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
    const cleanKey = String(key || '').replace(/^\/+/, '');
    const encodedKey = encodeS3Path(cleanKey);
    const canonicalUri = `/${encodeRfc3986(cfg.bucketName)}/${encodedKey}`;
    const payloadHash = sha256Hex(bodyBuffer);
    const { amzDate, dateStamp } = getAmzDate();

    const canonicalHeaders =
      `content-type:${contentType}\n` +
      `host:${cfg.host}\n` +
      `x-amz-content-sha256:${payloadHash}\n` +
      `x-amz-date:${amzDate}\n`;
    const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';

    const canonicalRequest = [
      'PUT',
      canonicalUri,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, 's3');
    const signature = crypto
      .createHmac('sha256', signingKey)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const authorization =
      `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const uploadUrl = `${cfg.endpoint}${canonicalUri}`;
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': contentType,
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        Authorization: authorization,
      },
      body: bodyBuffer,
    });

    if (!response || !response.ok) {
      const errText = response && response.text ? await response.text().catch(() => '') : '';
      throw new Error(`Cloudflare R2 upload failed (${response?.status || 'NO_RESPONSE'}): ${errText.slice(0, 180)}`);
    }

    return {
      provider: 'CLOUDFLARE_R2',
      key: cleanKey,
      contentType,
      url: this.buildPublicUrl(cleanKey),
    };
  }

  createPresignedPutUrl({ key, contentType = 'application/octet-stream', expiresInSeconds = 600 }) {
    const cfg = this.getConfig();
    if (!this.isConfigured()) {
      throw new Error('CLOUDFLARE_R2_NOT_CONFIGURED');
    }

    const cleanKey = String(key || '').replace(/^\/+/, '');
    const encodedKey = encodeS3Path(cleanKey);
    const canonicalUri = `/${encodeRfc3986(cfg.bucketName)}/${encodedKey}`;
    const { amzDate, dateStamp } = getAmzDate();
    const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
    const expires = Math.max(60, Math.min(3600, Math.round(Number(expiresInSeconds) || 600)));

    const queryParams = [
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
      ['X-Amz-Credential', `${cfg.accessKeyId}/${credentialScope}`],
      ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(expires)],
      ['X-Amz-SignedHeaders', 'host'],
    ];
    queryParams.sort((a, b) => a[0].localeCompare(b[0]));

    const canonicalQueryString = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join('&');

    const canonicalHeaders = `host:${cfg.host}\n`;
    const signedHeaders = 'host';
    const canonicalRequest = [
      'PUT',
      canonicalUri,
      canonicalQueryString,
      canonicalHeaders,
      signedHeaders,
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = deriveSigningKey(cfg.secretAccessKey, dateStamp, cfg.region, 's3');
    const signature = crypto
      .createHmac('sha256', signingKey)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const uploadUrl = `${cfg.endpoint}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
    return {
      provider: 'CLOUDFLARE_R2',
      key: cleanKey,
      contentType,
      uploadUrl,
      publicUrl: this.buildPublicUrl(cleanKey),
      expiresInSeconds: expires,
    };
  }
}

module.exports = new CloudflareR2Provider();
