-- =============================================================================
-- Nomadix Travel Social Media Platform — Production PostgreSQL 16 + PostGIS DDL
-- Features:
--   * PostGIS Geography (SRID 4326) + GIST Spatial Indexes for 5/20/50km queries
--   * Canonical 2-Way Friendships & Blocks: CHECK (user_low_id < user_high_id)
--   * Cursor-Based Pagination Composite Indexes (created_at DESC, id DESC)
--   * EXIF-Stripped Media Quarantine + AI Moderation + UGC Reports
--   * Real-Time 1-1 & Group Direct Messaging (Location & Post Cards + Read Receipts)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

-- -----------------------------------------------------------------------------
-- 1. USERS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email             VARCHAR(255) NOT NULL UNIQUE,
    username          VARCHAR(50)  NOT NULL UNIQUE,
    full_name         VARCHAR(120) NOT NULL,
    avatar_url        TEXT,
    bio               TEXT,
    is_kol            BOOLEAN      NOT NULL DEFAULT FALSE,
    followers_count   INTEGER      NOT NULL DEFAULT 0 CHECK (followers_count >= 0),
    xp_total          INTEGER      NOT NULL DEFAULT 0 CHECK (xp_total >= 0),
    account_status    VARCHAR(20)  NOT NULL DEFAULT 'ACTIVE'
                      CHECK (account_status IN ('ACTIVE', 'SUSPENDED', 'DELETED')),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_kol_active
    ON users (is_kol, followers_count DESC)
    WHERE account_status = 'ACTIVE';

-- -----------------------------------------------------------------------------
-- 2. CITIES (Geo-Discovery Aggregation Anchor)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cities (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug              VARCHAR(100) NOT NULL UNIQUE,
    name              VARCHAR(120) NOT NULL,
    country_code      CHAR(2)      NOT NULL DEFAULT 'VN',
    center_location   GEOGRAPHY(POINT, 4326) NOT NULL,
    cover_image_url   TEXT,
    posts_count       INTEGER      NOT NULL DEFAULT 0 CHECK (posts_count >= 0),
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cities_center_gist
    ON cities USING GIST (center_location);

-- -----------------------------------------------------------------------------
-- 3. PLACES (3-Tier Places Engine: Curated Local DB + On-Demand Cache + UGC)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS places (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id           UUID         REFERENCES cities(id) ON DELETE SET NULL,
    external_place_id VARCHAR(255) UNIQUE,
    name              VARCHAR(180) NOT NULL,
    category          VARCHAR(30)  NOT NULL
                      CHECK (category IN ('Food', 'Sights', 'Stay', 'Adventure', 'Drinks', 'Restaurant')),
    source_tier       VARCHAR(20)  NOT NULL DEFAULT 'CURATED'
                      CHECK (source_tier IN ('CURATED', 'EXTERNAL_CACHE', 'USER_UGC')),
    address           TEXT,
    location          GEOGRAPHY(POINT, 4326) NOT NULL,
    dish_tags         JSONB        NOT NULL DEFAULT '[]'::jsonb,
    avg_rating        NUMERIC(3,2) NOT NULL DEFAULT 0.00 CHECK (avg_rating >= 0 AND avg_rating <= 5),
    checkin_count     INTEGER      NOT NULL DEFAULT 0 CHECK (checkin_count >= 0),
    created_by        UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_places_location_gist
    ON places USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_places_city_category_pop
    ON places (city_id, category, checkin_count DESC);

-- -----------------------------------------------------------------------------
-- 4. POSTS (Travel Posts with Geospatial Tagging, Privacy & Trending Score)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id           UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    city_id             UUID         REFERENCES cities(id) ON DELETE SET NULL,
    place_id            UUID         REFERENCES places(id) ON DELETE SET NULL,
    caption             TEXT         NOT NULL CHECK (char_length(caption) <= 3000),
    category            VARCHAR(30)  NOT NULL DEFAULT 'Sights'
                        CHECK (category IN ('Food', 'Sights', 'Stay', 'Adventure', 'Drinks', 'Restaurant')),
    rating              NUMERIC(2,1) CHECK (rating IS NULL OR (rating >= 1.0 AND rating <= 5.0)),
    privacy             VARCHAR(20)  NOT NULL DEFAULT 'PUBLIC'
                        CHECK (privacy IN ('PUBLIC', 'FRIENDS_ONLY', 'PRIVATE')),
    moderation_status   VARCHAR(20)  NOT NULL DEFAULT 'APPROVED'
                        CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED', 'FLAGGED')),
    location            GEOGRAPHY(POINT, 4326),
    like_count          INTEGER      NOT NULL DEFAULT 0 CHECK (like_count >= 0),
    comment_count       INTEGER      NOT NULL DEFAULT 0 CHECK (comment_count >= 0),
    bookmark_count      INTEGER      NOT NULL DEFAULT 0 CHECK (bookmark_count >= 0),
    trending_score      DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

-- GIST Spatial Index for PostGIS ST_DWithin Geo-Trending (5km / 20km / 50km)
CREATE INDEX IF NOT EXISTS idx_posts_location_gist
    ON posts USING GIST (location)
    WHERE deleted_at IS NULL AND moderation_status = 'APPROVED';

-- Cursor-based Pagination Composite Index for Global & City Discovery Feed
CREATE INDEX IF NOT EXISTS idx_posts_feed_cursor
    ON posts (created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND moderation_status = 'APPROVED';

-- Composite Index for Author Timeline & KOL Pull-On-Read Fan-out
CREATE INDEX IF NOT EXISTS idx_posts_author_privacy_cursor
    ON posts (author_id, privacy, created_at DESC, id DESC)
    WHERE deleted_at IS NULL AND moderation_status = 'APPROVED';

-- Composite Index for City + Category Geo-Discovery & Trending Sort
CREATE INDEX IF NOT EXISTS idx_posts_city_cat_trending
    ON posts (city_id, category, trending_score DESC, created_at DESC)
    WHERE deleted_at IS NULL AND moderation_status = 'APPROVED' AND privacy = 'PUBLIC';

-- -----------------------------------------------------------------------------
-- 5. POST_MEDIA (Multi-Photo S3 Quarantine -> EXIF-Stripped Clean CDN Assets)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS post_media (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id             UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    uploader_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    raw_s3_key          TEXT         NOT NULL,
    clean_s3_key        TEXT,
    cdn_url             TEXT         NOT NULL,
    mime_type           VARCHAR(40)  NOT NULL
                        CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
    size_bytes          INTEGER      NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
    width               INTEGER,
    height              INTEGER,
    exif_stripped       BOOLEAN      NOT NULL DEFAULT FALSE,
    moderation_status   VARCHAR(20)  NOT NULL DEFAULT 'PENDING'
                        CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    moderation_labels   JSONB        NOT NULL DEFAULT '[]'::jsonb,
    sort_order          SMALLINT     NOT NULL DEFAULT 0,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_post_media_post_order
    ON post_media (post_id, sort_order ASC);

-- -----------------------------------------------------------------------------
-- 6. POST_INTERACTIONS (Likes & Saved Bookmarks — Idempotent Composite Key)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS post_interactions (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id             UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id             UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    interaction_type    VARCHAR(20)  NOT NULL CHECK (interaction_type IN ('LIKE', 'BOOKMARK')),
    collection_name     VARCHAR(80)  NOT NULL DEFAULT 'Watch Later',
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_post_user_interaction UNIQUE (post_id, user_id, interaction_type)
);

-- Fast Lookup for User's "Saved / Bookmarks" Tab with Cursor Pagination
CREATE INDEX IF NOT EXISTS idx_post_interactions_user_saved
    ON post_interactions (user_id, interaction_type, created_at DESC, post_id);

-- -----------------------------------------------------------------------------
-- 7. COMMENTS (Threaded Post Comments with AI Moderation)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comments (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id             UUID         NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id           UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_comment_id   UUID         REFERENCES comments(id) ON DELETE CASCADE,
    body                TEXT         NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1500),
    moderation_status   VARCHAR(20)  NOT NULL DEFAULT 'APPROVED'
                        CHECK (moderation_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_comments_post_cursor
    ON comments (post_id, created_at ASC, id ASC)
    WHERE deleted_at IS NULL AND moderation_status = 'APPROVED';

-- -----------------------------------------------------------------------------
-- 8. FRIENDSHIPS (Canonical 2-Way Graph + Two-Way Block Enforcement)
--    Invariant: user_low_id < user_high_id prevents reverse duplicate edges.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS friendships (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_low_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_high_id        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    requester_id        UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_by_id       UUID         REFERENCES users(id) ON DELETE SET NULL,
    status              VARCHAR(20)  NOT NULL
                        CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'BLOCKED')),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_friendships_canonical_order CHECK (user_low_id < user_high_id),
    CONSTRAINT uq_friendships_pair UNIQUE (user_low_id, user_high_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_low_status
    ON friendships (user_low_id, status);

CREATE INDEX IF NOT EXISTS idx_friendships_high_status
    ON friendships (user_high_id, status);

-- -----------------------------------------------------------------------------
-- 9. CONVERSATIONS & PARTICIPANTS (1-1 & Group Trip Planning Chat)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    is_group            BOOLEAN      NOT NULL DEFAULT FALSE,
    title               VARCHAR(140),
    trip_id             VARCHAR(64),
    direct_pair_key     VARCHAR(80)  UNIQUE,
    created_by          UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    last_message_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_participants (
    conversation_id       UUID         NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    user_id               UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role                  VARCHAR(20)  NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('ADMIN', 'MEMBER')),
    last_read_message_id  UUID,
    last_read_at          TIMESTAMPTZ,
    joined_at             TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    PRIMARY KEY (conversation_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_conv_participants_user_recent
    ON conversation_participants (user_id, conversation_id);

-- -----------------------------------------------------------------------------
-- 10. MESSAGES (Text, Image, Location Card, Post Card + Read Receipts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id     UUID         NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    sender_id           UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message_type        VARCHAR(20)  NOT NULL DEFAULT 'TEXT'
                        CHECK (message_type IN ('TEXT', 'IMAGE', 'LOCATION_CARD', 'POST_CARD')),
    content             TEXT         CHECK (content IS NULL OR char_length(content) <= 4000),
    attachment_payload  JSONB,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    deleted_at          TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_cursor
    ON messages (conversation_id, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 11. REPORTS (App Store & Google Play Mandatory UGC Abuse Reporting)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reports (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id         UUID         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_type         VARCHAR(20)  NOT NULL CHECK (target_type IN ('POST', 'COMMENT', 'USER', 'MESSAGE')),
    target_id           UUID         NOT NULL,
    reason              VARCHAR(40)  NOT NULL
                        CHECK (reason IN ('SPAM', 'HARASSMENT', 'NUDITY', 'VIOLENCE', 'MISINFORMATION', 'OTHER')),
    details             TEXT,
    status              VARCHAR(25)  NOT NULL DEFAULT 'PENDING_REVIEW'
                        CHECK (status IN ('PENDING_REVIEW', 'RESOLVED_REMOVED', 'DISMISSED')),
    reviewed_by         UUID         REFERENCES users(id) ON DELETE SET NULL,
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    resolved_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reports_status_created
    ON reports (status, created_at ASC);
