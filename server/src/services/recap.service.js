const crypto = require('crypto');
const itineraryRepository = require('../repositories/itinerary.repository');
const feedRepository = require('../repositories/feed.repository');

function createHttpError(statusCode, code, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class RecapService {
  async assertMember(userId, tripId) {
    const trip = await itineraryRepository.findById(tripId);
    if (!trip) {
      throw createHttpError(404, 'NOT_FOUND', 'Itinerary not found');
    }
    const isMember = (trip.collaborators || []).some(
      (c) => String(c.userId) === String(userId) && c.status !== 'DECLINED'
    );
    if (!isMember) {
      throw createHttpError(403, 'FORBIDDEN', 'Only trip squad members can manage recap links');
    }
    return trip;
  }

  /**
   * Pillar 3: Create / update Private-First Web Recap Link with explicit opt-in toggles
   * (includePhotos & includeBudget default to FALSE!)
   */
  async upsertRecapLink(
    userId,
    tripId,
    { includePhotos = false, selectedPhotoIds = [], includeBudget = false, baseUrl = '' } = {}
  ) {
    const trip = await this.assertMember(userId, tripId);
    const existingToken = trip.recapShare?.enabled ? trip.recapShare.token : null;
    const shareToken = existingToken || crypto.randomBytes(12).toString('hex');
    const cleanSelectedIds =
      includePhotos && Array.isArray(selectedPhotoIds)
        ? Array.from(new Set(selectedPhotoIds.map((id) => String(id).trim()).filter(Boolean)))
        : [];

    const recapShare = {
      enabled: true,
      token: shareToken,
      includePhotos: Boolean(includePhotos),
      selectedPhotoIds: cleanSelectedIds,
      includeBudget: Boolean(includeBudget),
      updatedBy: userId,
      updatedAt: new Date().toISOString(),
    };

    await itineraryRepository.update(tripId, { recapShare });

    const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
    const recapUrl = cleanBase ? `${cleanBase}/recap/${shareToken}` : `/recap/${shareToken}`;

    return {
      tripId,
      shareToken,
      recapUrl,
      includePhotos: recapShare.includePhotos,
      selectedPhotoIds: recapShare.selectedPhotoIds,
      includeBudget: recapShare.includeBudget,
    };
  }

  /**
   * Instant 1-tap Revoke for Recap Link -> immediately makes GET /recap/:token return 404
   */
  async revokeRecapLink(userId, tripId) {
    await this.assertMember(userId, tripId);
    await itineraryRepository.update(tripId, {
      recapShare: {
        enabled: false,
        token: null,
        includePhotos: false,
        selectedPhotoIds: [],
        includeBudget: false,
        revokedAt: new Date().toISOString(),
      },
    });
    return { revoked: true };
  }

  /**
   * Renders a self-contained, privacy-safe interactive Web Recap HTML page
   * ready to share on Facebook, Instagram, or Zalo.
   */
  async renderPublicRecapHtml(shareToken) {
    const trip = await itineraryRepository.findByRecapToken(shareToken);
    if (!trip || !trip.recapShare?.enabled) {
      throw createHttpError(404, 'RECAP_NOT_FOUND', 'This trip recap link does not exist or has been revoked.');
    }

    const tripId = trip.id || String(trip._id);
    const { includePhotos, selectedPhotoIds = [], includeBudget } = trip.recapShare;

    let approvedPhotos = [];
    if (includePhotos && selectedPhotoIds.length > 0) {
      const allowedSet = new Set(selectedPhotoIds);
      const memories = await feedRepository.listMemories(tripId);
      approvedPhotos = (memories || []).filter((m) => allowedSet.has(m.id) && m.photoUri);
    }

    const days = Array.isArray(trip.days) ? trip.days : [];
    const totalStops = days.reduce((s, d) => s + (d.items?.length || 0), 0);
    const totalKm = Number(
      days.reduce((s, d) => s + (Number(d.distanceKm) || 0), 0).toFixed(1)
    );
    const totalBudgetNum = Number(trip.budget?.total ?? trip.budget ?? 0);

    const budgetCardHtml =
      includeBudget && totalBudgetNum > 0
        ? `<div class="stat"><div class="stat-val">${escapeHtml(
            totalBudgetNum.toLocaleString('en-US')
          )} VND</div><div class="stat-lbl">Estimated Budget</div></div>`
        : '';

    const photosHtml =
      approvedPhotos.length > 0
        ? `<section class="section">
            <h2>Selected Route Memories (${approvedPhotos.length})</h2>
            <div class="photo-grid">
              ${approvedPhotos
                .map(
                  (p) => `<figure class="photo-card">
                    <img src="${escapeHtml(p.photoUri)}" alt="${escapeHtml(p.locationName)}" />
                    <figcaption><strong>${escapeHtml(p.locationName)}</strong>${
                      p.note ? ` · ${escapeHtml(p.note)}` : ''
                    }</figcaption>
                  </figure>`
                )
                .join('')}
            </div>
          </section>`
        : '';

    const daysHtml = days
      .map(
        (d, idx) => `<section class="day-card">
          <div class="day-head">
            <span>Day ${d.dayNumber || idx + 1} · ${escapeHtml(d.title || 'Exploration')}</span>
            <span class="pill">${Number(d.distanceKm || 0).toFixed(1)} km</span>
          </div>
          <ol class="stop-list">
            ${(d.items || [])
              .map(
                (it) => `<li>
                  <span class="time">${escapeHtml(it.startTime || it.time || '')}</span>
                  <span class="stop-name">${escapeHtml(it.name || it.title || 'Stop')}</span>
                  <span class="cat">${escapeHtml(it.category || '')}</span>
                </li>`
              )
              .join('')}
          </ol>
        </section>`
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(trip.title)} — Nomadix Trip Recap</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F8FAFC; color: #0E1B2C; padding: 20px; }
    .wrap { max-width: 720px; margin: 0 auto; }
    .hero { background: #0E1B2C; color: #FFF; border-radius: 22px; padding: 26px; margin-bottom: 18px; }
    .eyebrow { font-size: 11px; letter-spacing: 1.4px; opacity: 0.72; text-transform: uppercase; font-weight: 700; }
    h1 { font-size: 26px; margin: 8px 0 6px; }
    .meta { font-size: 13px; color: #CBD5E1; }
    .stats { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 18px; }
    .stat { background: rgba(255,255,255,0.08); border-radius: 14px; padding: 12px 16px; min-width: 110px; }
    .stat-val { font-size: 18px; font-weight: 800; }
    .stat-lbl { font-size: 11px; color: #94A3B8; margin-top: 2px; }
    .section { margin-bottom: 18px; }
    h2 { font-size: 16px; margin-bottom: 10px; }
    .day-card { background: #FFF; border: 1px solid #E2E8F0; border-radius: 18px; padding: 16px; margin-bottom: 12px; }
    .day-head { display: flex; justify-content: space-between; align-items: center; font-weight: 800; margin-bottom: 10px; }
    .pill { background: #F1F5F9; color: #0E1B2C; font-size: 11px; padding: 4px 10px; border-radius: 99px; }
    .stop-list { list-style: none; display: flex; flex-direction: column; gap: 8px; }
    .stop-list li { display: flex; align-items: center; gap: 10px; font-size: 13.5px; padding: 8px 10px; background: #F8FAFC; border-radius: 10px; }
    .time { font-weight: 700; color: #475569; min-width: 48px; }
    .stop-name { flex: 1; font-weight: 700; }
    .cat { font-size: 11px; color: #64748B; }
    .photo-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
    .photo-card { background: #FFF; border: 1px solid #E2E8F0; border-radius: 16px; overflow: hidden; }
    .photo-card img { width: 100%; height: 180px; object-fit: cover; display: block; }
    .photo-card figcaption { padding: 10px; font-size: 12px; color: #334155; }
    .footer { text-align: center; font-size: 12px; color: #64748B; margin-top: 20px; }
  </style>
</head>
<body>
  <main class="wrap">
    <header class="hero">
      <div class="eyebrow">NOMADIX PRIVACY-FIRST TRIP RECAP</div>
      <h1>${escapeHtml(trip.title)}</h1>
      <div class="meta">${escapeHtml(trip.destinationCity)} · ${days.length} day(s)</div>
      <div class="stats">
        <div class="stat"><div class="stat-val">${totalStops}</div><div class="stat-lbl">Pinned Stops</div></div>
        <div class="stat"><div class="stat-val">${totalKm} km</div><div class="stat-lbl">Total Route</div></div>
        ${budgetCardHtml}
      </div>
    </header>
    ${photosHtml}
    ${daysHtml}
    <footer class="footer">Shared via Nomadix Privacy-First Recap · Private squad chats &amp; unapproved photos are never exposed.</footer>
  </main>
</body>
</html>`;
  }
}

module.exports = new RecapService();
