import fs from 'fs';
import path from 'path';
import { randomUUID } from 'node:crypto';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Storage as GoogleCloudStorage } from '@google-cloud/storage';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../../..');
export const localUploadsDir = config.nodeEnv === 'test' && process.env.TEST_UPLOADS_DIR
  ? process.env.TEST_UPLOADS_DIR
  : path.join(rootDir, 'uploads');

if (!fs.existsSync(localUploadsDir)) {
  fs.mkdirSync(localUploadsDir, { recursive: true });
}

export interface StoredFileResult {
  key: string;
  url: string;
  sizeBytes: number;
  mimeType: string;
}

export interface FileStreamResult {
  stream: NodeJS.ReadableStream;
  contentType: string;
  contentLength?: number;
}

export interface IStorageService {
  saveFile(file: Express.Multer.File, folder?: string): Promise<StoredFileResult>;
  deleteFile(key: string): Promise<boolean>;
  getDownloadUrl(key: string, originalName?: string): Promise<string>;
  getFileStream(key: string): Promise<FileStreamResult>;
}

// ---------------------------------------------------------------------------
// 1. Local Disk Storage Driver
// ---------------------------------------------------------------------------
export class LocalStorageDriver implements IStorageService {
  private baseDir: string;

  constructor(baseDir = localUploadsDir) {
    this.baseDir = baseDir;
  }

  async saveFile(file: Express.Multer.File, folder = ''): Promise<StoredFileResult> {
    const ext = path.extname(file.originalname);
    const sanitizedBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${sanitizedBase}_${randomUUID()}${ext}`;
    const targetFolder = folder ? path.join(this.baseDir, folder) : this.baseDir;

    if (!fs.existsSync(targetFolder)) {
      await fs.promises.mkdir(targetFolder, { recursive: true });
    }

    const targetPath = path.join(targetFolder, filename);
    const key = folder ? `${folder}/${filename}` : filename;

    if (file.buffer) {
      await fs.promises.writeFile(targetPath, file.buffer);
    } else if (file.path && file.path !== targetPath) {
      await fs.promises.copyFile(file.path, targetPath);
      await fs.promises.unlink(file.path).catch(() => {});
    }

    const size = file.size || (fs.existsSync(targetPath) ? (await fs.promises.stat(targetPath)).size : 0);
    return {
      key,
      url: `/uploads/${key}`,
      sizeBytes: size,
      mimeType: file.mimetype || 'application/octet-stream',
    };
  }

  async deleteFile(key: string): Promise<boolean> {
    try {
      const filePath = path.join(this.baseDir, key);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
      }
      return true;
    } catch (err: any) {
      logger.warn({ err: err.message, key }, 'Failed to delete local file');
      return false;
    }
  }

  async getDownloadUrl(key: string): Promise<string> {
    return `/uploads/${key}`;
  }

  async getFileStream(key: string): Promise<FileStreamResult> {
    const filePath = path.join(this.baseDir, key);
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${key}`);
    }
    const stat = await fs.promises.stat(filePath);
    const stream = fs.createReadStream(filePath);
    return {
      stream,
      contentType: 'application/octet-stream',
      contentLength: stat.size,
    };
  }
}

// ---------------------------------------------------------------------------
// 2. AWS S3 Storage Driver
// ---------------------------------------------------------------------------
export class S3StorageDriver implements IStorageService {
  private s3: S3Client;
  private bucket: string;

  constructor(bucket = config.storageBucket) {
    this.bucket = bucket;
    this.s3 = new S3Client({
      region: config.awsRegion,
      ...(config.storageEndpoint ? { endpoint: config.storageEndpoint, forcePathStyle: true } : {}),
    });
  }

  async saveFile(file: Express.Multer.File, folder = ''): Promise<StoredFileResult> {
    const ext = path.extname(file.originalname);
    const sanitizedBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${sanitizedBase}_${randomUUID()}${ext}`;
    const key = folder ? `${folder}/${filename}` : filename;

    const body = file.buffer || (file.path ? fs.createReadStream(file.path) : Buffer.from(''));

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: file.mimetype || 'application/octet-stream',
      })
    );

    // If a temporary local file was used, clean it up
    if (file.path) {
      await fs.promises.unlink(file.path).catch(() => {});
    }

    return {
      key,
      url: `https://${this.bucket}.s3.${config.awsRegion}.amazonaws.com/${key}`,
      sizeBytes: file.size,
      mimeType: file.mimetype || 'application/octet-stream',
    };
  }

  async deleteFile(key: string): Promise<boolean> {
    try {
      await this.s3.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        })
      );
      return true;
    } catch (err: any) {
      logger.warn({ err: err.message, key }, 'Failed to delete S3 file');
      return false;
    }
  }

  async getDownloadUrl(key: string, originalName?: string): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ...(originalName
        ? { ResponseContentDisposition: `attachment; filename="${encodeURIComponent(originalName)}"` }
        : {}),
    });
    // 15-minute signed URL
    return await getSignedUrl(this.s3, command, { expiresIn: 900 });
  }

  async getFileStream(key: string): Promise<FileStreamResult> {
    const response = await this.s3.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })
    );
    return {
      stream: response.Body as NodeJS.ReadableStream,
      contentType: response.ContentType || 'application/octet-stream',
      contentLength: response.ContentLength,
    };
  }
}

// ---------------------------------------------------------------------------
// 3. Google Cloud Storage Driver
// ---------------------------------------------------------------------------
export class GCSStorageDriver implements IStorageService {
  private gcs: GoogleCloudStorage;
  private bucketName: string;

  constructor(bucketName = config.storageBucket) {
    this.bucketName = bucketName;
    this.gcs = new GoogleCloudStorage();
  }

  async saveFile(file: Express.Multer.File, folder = ''): Promise<StoredFileResult> {
    const ext = path.extname(file.originalname);
    const sanitizedBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${sanitizedBase}_${randomUUID()}${ext}`;
    const key = folder ? `${folder}/${filename}` : filename;

    const bucket = this.gcs.bucket(this.bucketName);
    const gcsFile = bucket.file(key);

    const buffer = file.buffer || (file.path ? await fs.promises.readFile(file.path) : Buffer.from(''));

    await gcsFile.save(buffer, {
      contentType: file.mimetype || 'application/octet-stream',
      resumable: false,
    });

    if (file.path) {
      await fs.promises.unlink(file.path).catch(() => {});
    }

    return {
      key,
      url: `https://storage.googleapis.com/${this.bucketName}/${key}`,
      sizeBytes: file.size,
      mimeType: file.mimetype || 'application/octet-stream',
    };
  }

  async deleteFile(key: string): Promise<boolean> {
    try {
      const bucket = this.gcs.bucket(this.bucketName);
      await bucket.file(key).delete();
      return true;
    } catch (err: any) {
      logger.warn({ err: err.message, key }, 'Failed to delete GCS file');
      return false;
    }
  }

  async getDownloadUrl(key: string, originalName?: string): Promise<string> {
    const bucket = this.gcs.bucket(this.bucketName);
    const [signedUrl] = await bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + 15 * 60 * 1000, // 15 mins
      responseDisposition: originalName ? `attachment; filename="${encodeURIComponent(originalName)}"` : undefined,
    });
    return signedUrl;
  }

  async getFileStream(key: string): Promise<FileStreamResult> {
    const bucket = this.gcs.bucket(this.bucketName);
    const file = bucket.file(key);
    const [metadata] = await file.getMetadata();
    const stream = file.createReadStream();
    return {
      stream,
      contentType: (metadata.contentType as string) || 'application/octet-stream',
      contentLength: typeof metadata.size === 'number' ? metadata.size : Number(metadata.size),
    };
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------
export function createStorageService(): IStorageService {
  switch (config.storageDriver) {
    case 's3':
      logger.info({ bucket: config.storageBucket, driver: 's3' }, 'Using AWS S3 Storage Service');
      return new S3StorageDriver();
    case 'gcs':
      logger.info({ bucket: config.storageBucket, driver: 'gcs' }, 'Using Google Cloud Storage Service');
      return new GCSStorageDriver();
    case 'local':
    default:
      return new LocalStorageDriver();
  }
}

export const storageService = createStorageService();
