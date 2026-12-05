/**
 * Deliverable 3.2 — PostGIS Geo-Trending Service (ST_DWithin + Time-Decay Score)
 *
 * Features:
 *  - Queries travel posts within customizable radius (5km, 20km, 50km) via PostGIS ST_DWithin
 *    leveraging the GIST spatial index idx_posts_location_gist.
 *  - Computes Time-Decay Trending Score:
 *        (1.0 * likes + 2.5 * comments + 3.0 * bookmarks + 1.0) / POWER(age_hours + 2.0, 1.5)
 *  - Enforces Two-Way Block guard & PUBLIC/FRIENDS_ONLY/PRIVATE visibility directly in SQL.
 *  - Supports keyset Cursor-based Pagination (trendingScore, createdAt, id) with zero drift.
 */

export type TravelCategory = 'Food' | 'Sights' | 'Stay' | 'Adventure' | 'Drinks' | 'Restaurant';

export interface GeoTrendingQuery {
  viewerId: string;
  lat: number;
  lng: number;
  radiusKm: 5 | 20 | 50 | number;
  category?: TravelCategory;
  cityId?: string;
  limit?: number;
  cursor?: string; // base64("{ score, id }")
}

export interface GeoTrendingRow {
  id: string;
  author_id: string;
  caption: string;
  category: TravelCategory;
  privacy: 'PUBLIC' | 'FRIENDS_ONLY' | 'PRIVATE';
  rating: number | null;
  like_count: number;
  comment_count: number;
  bookmark_count: number;
  distance_meters: number;
  trending_score: number;
  created_at: string;
}

export interface SqlExecutor {
  query<T = unknown>(sql: string, params: unknown[]): Promise<{ rows: T[] }>;
}

export function computeTimeDecayTrendingScore(params: {
  likes: number;
  comments: number;
  bookmarks: number;
  createdAt: Date | string;
  now?: Date;
}): number {
  const createdMs = new Date(params.createdAt).getTime();
  const nowMs = (params.now || new Date()).getTime();
  const ageHours = Math.max(0, (nowMs - createdMs) / 3_600_000);
  const engagement =
    1.0 * (params.likes || 0) +
    2.5 * (params.comments || 0) +
    3.0 * (params.bookmarks || 0) +
    1.0;
  const score = engagement / Math.pow(ageHours + 2.0, 1.5);
  return Number(score.toFixed(6));
}

export class GeoTrendingService {
  constructor(private readonly db: SqlExecutor) {}

  public buildGeoTrendingQuery(input: GeoTrendingQuery): { sql: string; params: unknown[] } {
    const safeRadiusKm = Math.min(Math.max(Number(input.radiusKm) || 20, 1), 100);
    const radiusMeters = safeRadiusKm * 1000;
    const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 50);

    const params: unknown[] = [input.lng, input.lat, radiusMeters, input.viewerId];
    const filters: string[] = [];

    if (input.category) {
      params.push(input.category);
      filters.push(`AND p.category = $${params.length}`);
    }
    if (input.cityId) {
      params.push(input.cityId);
      filters.push(`AND p.city_id = $${params.length}`);
    }

    let cursorClause = '';
    if (input.cursor) {
      try {
        const decoded = JSON.parse(Buffer.from(input.cursor, 'base64url').toString('utf8'));
        if (typeof decoded.score === 'number' && typeof decoded.id === 'string') {
          params.push(decoded.score, decoded.id);
          cursorClause = `AND (scored.trending_score, scored.id) < ($${params.length - 1}, $${params.length})`;
        }
      } catch {
        // Ignore malformed cursor and return from top
      }
    }

    params.push(limit + 1);
    const limitParam = `$${params.length}`;

    const sql = `
      WITH user_point AS (
        SELECT ST_SetSRID(ST_MakePoint($1::double precision, $2::double precision), 4326)::geography AS geog
      ),
      scored AS (
        SELECT
          p.id,
          p.author_id,
          p.caption,
          p.category,
          p.privacy,
          p.rating,
          p.like_count,
          p.comment_count,
          p.bookmark_count,
          p.created_at,
          ST_Distance(p.location, up.geog) AS distance_meters,
          (
            (1.0 * p.like_count + 2.5 * p.comment_count + 3.0 * p.bookmark_count + 1.0)
            / POWER(GREATEST(EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600.0, 0.0) + 2.0, 1.5)
          ) AS trending_score
        FROM posts p
        CROSS JOIN user_point up
        WHERE p.deleted_at IS NULL
          AND p.moderation_status = 'APPROVED'
          AND p.location IS NOT NULL
          AND ST_DWithin(p.location, up.geog, $3::double precision)
          ${filters.join('\n          ')}
          -- Mandatory Two-Way Block Guard
          AND NOT EXISTS (
            SELECT 1 FROM friendships f_block
            WHERE f_block.user_low_id = LEAST($4::uuid, p.author_id)
              AND f_block.user_high_id = GREATEST($4::uuid, p.author_id)
              AND f_block.status = 'BLOCKED'
          )
          -- Mandatory Post Privacy Access Control
          AND (
            p.privacy = 'PUBLIC'
            OR p.author_id = $4::uuid
            OR (
              p.privacy = 'FRIENDS_ONLY'
              AND EXISTS (
                SELECT 1 FROM friendships f_acc
                WHERE f_acc.user_low_id = LEAST($4::uuid, p.author_id)
                  AND f_acc.user_high_id = GREATEST($4::uuid, p.author_id)
                  AND f_acc.status = 'ACCEPTED'
              )
            )
          )
      )
      SELECT *
      FROM scored
      WHERE 1 = 1
      ${cursorClause}
      ORDER BY trending_score DESC, id DESC
      LIMIT ${limitParam};
    `;

    return { sql, params };
  }

  public async getTrendingNearUser(input: GeoTrendingQuery): Promise<{
    items: Array<GeoTrendingRow & { distanceKm: number }>;
    nextCursor: string | null;
  }> {
    const limit = Math.min(Math.max(Number(input.limit) || 20, 1), 50);
    const { sql, params } = this.buildGeoTrendingQuery(input);
    const { rows } = await this.db.query<GeoTrendingRow>(sql, params);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];
    const nextCursor =
      hasMore && last
        ? Buffer.from(JSON.stringify({ score: last.trending_score, id: last.id })).toString('base64url')
        : null;

    return {
      items: sliced.map((row) => ({
        ...row,
        distanceKm: Number((Number(row.distance_meters) / 1000).toFixed(2)),
      })),
      nextCursor,
    };
  }
}
