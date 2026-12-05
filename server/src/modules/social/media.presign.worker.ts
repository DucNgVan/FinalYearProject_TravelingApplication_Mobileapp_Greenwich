/**
 * Deliverable 3.1 — Media Security: Presigned S3 Upload & BullMQ EXIF-Stripping Worker
 *
 * Security Invariants:
 *  - Client uploads directly to AWS S3 Quarantine bucket via short-lived Presigned PUT URL.
 *  - Strict MIME allowlist (JPEG, PNG, WebP, AVIF) & hard 10 MB size ceiling.
 *  - BullMQ Worker strips ALL EXIF metadata (GPS lat/lng, camera serial, timestamps)
 *    using Sharp (auto-orient via .rotate() WITHOUT .withMetadata()), transcodes to WebP/AVIF,
 *    and runs AI Moderation (AWS Rekognition / OpenAI Moderation) before promoting to Clean CDN.
 */
import crypto from 'crypto';

export const ALLOWED_MEDIA_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB hard limit

export interface PresignUploadRequest {
  userId: string;
  mimeType: string;
  sizeBytes: number;
  fileName?: string;
}

export interface PresignUploadResponse {
  mediaId: string;
  uploadUrl: string;
  rawS3Key: string;
  cleanS3Key: string;
  cdnUrl: string;
  expiresInSeconds: number;
  maxBytes: number;
  exifStrippingQueued: boolean;
}

export interface S3PresignerAdapter {
  createPresignedPutUrl(params: {
    bucket: string;
    key: string;
    contentType: string;
    contentLength: number;
    expiresInSeconds: number;
  }): Promise<string>;
  getObjectBuffer(bucket: string, key: string): Promise<Buffer>;
  putCleanObject(bucket: string, key: string, body: Buffer, contentType: string): Promise<void>;
  deleteObject(bucket: string, key: string): Promise<void>;
}

export interface AiModerationAdapter {
  inspectImageBuffer(buffer: Buffer): Promise<{
    safe: boolean;
    labels: string[];
    confidence: number;
  }>;
}

export interface SharpLike {
  (input: Buffer): {
    rotate(): {
      resize(opts: { width: number; withoutEnlargement: boolean }): {
        webp(opts: { quality: number }): { toBuffer(): Promise<Buffer> };
        avif(opts: { quality: number }): { toBuffer(): Promise<Buffer> };
      };
    };
  };
}

export interface MediaSanitizeJobPayload {
  mediaId: string;
  postId: string;
  uploaderId: string;
  rawS3Key: string;
  cleanS3Key: string;
  targetFormat?: 'webp' | 'avif';
}

export class MediaPresignService {
  private readonly rawBucket: string;
  private readonly cdnBaseUrl: string;
  private readonly presigner?: S3PresignerAdapter;

  constructor(options?: {
    rawBucket?: string;
    cdnBaseUrl?: string;
    presigner?: S3PresignerAdapter;
  }) {
    this.rawBucket = options?.rawBucket || process.env.S3_RAW_BUCKET || 'nomadix-media-quarantine';
    this.cdnBaseUrl = options?.cdnBaseUrl || process.env.CDN_BASE_URL || 'https://cdn.nomadix.vn';
    this.presigner = options?.presigner;
  }

  public validateUploadRequest(req: PresignUploadRequest): void {
    if (!ALLOWED_MEDIA_MIMES.has(req.mimeType)) {
      throw new Error(`UNSUPPORTED_MIME_TYPE: Only JPEG, PNG, WebP, and AVIF images are permitted.`);
    }
    if (!Number.isFinite(req.sizeBytes) || req.sizeBytes <= 0 || req.sizeBytes > MAX_UPLOAD_BYTES) {
      throw new Error(`INVALID_FILE_SIZE: File size must be between 1 byte and 10 MB.`);
    }
  }

  public async createPresignedUpload(req: PresignUploadRequest): Promise<PresignUploadResponse> {
    this.validateUploadRequest(req);

    const mediaId = crypto.randomUUID();
    const ext = req.mimeType.split('/')[1] === 'jpeg' ? 'jpg' : req.mimeType.split('/')[1];
    const datePrefix = new Date().toISOString().slice(0, 10);
    const rawS3Key = `quarantine/${datePrefix}/${req.userId}/${mediaId}.${ext}`;
    const cleanS3Key = `clean/${datePrefix}/${req.userId}/${mediaId}.webp`;
    const expiresInSeconds = 300; // 5-minute strict upload window

    let uploadUrl: string;
    if (this.presigner) {
      uploadUrl = await this.presigner.createPresignedPutUrl({
        bucket: this.rawBucket,
        key: rawS3Key,
        contentType: req.mimeType,
        contentLength: req.sizeBytes,
        expiresInSeconds,
      });
    } else {
      const signature = crypto
        .createHmac('sha256', process.env.S3_SIGNING_SECRET || 'nomadix-s3-presign-secret')
        .update(`${rawS3Key}:${req.mimeType}:${req.sizeBytes}:${expiresInSeconds}`)
        .digest('hex')
        .slice(0, 32);
      uploadUrl = `https://${this.rawBucket}.s3.ap-southeast-1.amazonaws.com/${rawS3Key}?X-Amz-Expires=${expiresInSeconds}&X-Amz-Signature=${signature}`;
    }

    return {
      mediaId,
      uploadUrl,
      rawS3Key,
      cleanS3Key,
      cdnUrl: `${this.cdnBaseUrl}/${cleanS3Key}`,
      expiresInSeconds,
      maxBytes: MAX_UPLOAD_BYTES,
      exifStrippingQueued: true,
    };
  }
}

/**
 * BullMQ Worker Processor:
 *  1. Downloads raw photo from S3 Quarantine bucket.
 *  2. Strips ALL EXIF metadata (GPS, device model, lens) by omitting .withMetadata() after .rotate().
 *  3. Transcodes to WebP or AVIF (max width 1920px).
 *  4. Runs AI Moderation (AWS Rekognition / OpenAI Moderation).
 *  5. Uploads clean asset to Clean S3 Bucket (served via CloudFront CDN) and purges raw quarantine file.
 */
export class MediaSanitizeWorker {
  constructor(
    private readonly s3: S3PresignerAdapter,
    private readonly aiModeration: AiModerationAdapter,
    private readonly sharpFn: SharpLike,
    private readonly buckets = {
      raw: process.env.S3_RAW_BUCKET || 'nomadix-media-quarantine',
      clean: process.env.S3_CLEAN_BUCKET || 'nomadix-media-clean',
    }
  ) {}

  public async processJob(job: MediaSanitizeJobPayload): Promise<{
    mediaId: string;
    exifStripped: boolean;
    moderationStatus: 'APPROVED' | 'REJECTED';
    labels: string[];
    cleanS3Key: string | null;
  }> {
    const rawBuffer = await this.s3.getObjectBuffer(this.buckets.raw, job.rawS3Key);

    // Strip EXIF: .rotate() bakes EXIF orientation into pixels; omitting .withMetadata() drops all EXIF/GPS tags
    const targetFormat = job.targetFormat || 'webp';
    const pipeline = this.sharpFn(rawBuffer)
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true });

    const sanitizedBuffer =
      targetFormat === 'avif'
        ? await pipeline.avif({ quality: 72 }).toBuffer()
        : await pipeline.webp({ quality: 82 }).toBuffer();

    const moderation = await this.aiModeration.inspectImageBuffer(sanitizedBuffer);

    // Always delete raw EXIF-containing object from quarantine
    await this.s3.deleteObject(this.buckets.raw, job.rawS3Key);

    if (!moderation.safe) {
      return {
        mediaId: job.mediaId,
        exifStripped: true,
        moderationStatus: 'REJECTED',
        labels: moderation.labels,
        cleanS3Key: null,
      };
    }

    const contentType = targetFormat === 'avif' ? 'image/avif' : 'image/webp';
    await this.s3.putCleanObject(this.buckets.clean, job.cleanS3Key, sanitizedBuffer, contentType);

    return {
      mediaId: job.mediaId,
      exifStripped: true,
      moderationStatus: 'APPROVED',
      labels: [],
      cleanS3Key: job.cleanS3Key,
    };
  }
}
