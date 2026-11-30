import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { NOW } from '../helpers/environment.js';

const sdk = vi.hoisted(() => ({
  send: vi.fn(), s3Sign: vi.fn(), bucket: vi.fn(), file: vi.fn(), save: vi.fn(), remove: vi.fn(),
  gcsSign: vi.fn(), metadata: vi.fn(), stream: vi.fn(),
  config: { nodeEnv: 'test', storageDriver: 'local', storageBucket: 'fixture-bucket', awsRegion: 'us-east-1' },
}));

vi.mock('../../../server/src/config.js', () => ({ config: sdk.config }));
vi.mock('../../../server/src/utils/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
vi.mock('@aws-sdk/client-s3', () => {
  class S3Client { send = sdk.send; }
  class Command { constructor(readonly input: object) {} }
  return { S3Client, PutObjectCommand: Command, DeleteObjectCommand: Command, GetObjectCommand: Command };
});
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: sdk.s3Sign }));
vi.mock('@google-cloud/storage', () => {
  class Storage { bucket = sdk.bucket; }
  return { Storage };
});

const bytes = Buffer.from('fixture attachment');
const file = { originalname: 'outline draft (v2).pdf', buffer: bytes, size: bytes.length, mimetype: 'application/pdf' } as Express.Multer.File;
const streamContents = async (stream: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
};

let tmp: string;
let drivers: typeof import('../../../server/src/services/storage.service.js');

beforeAll(async () => {
  tmp = await mkdtemp(join(tmpdir(), 'tiet-sync-storage-unit-'));
  vi.stubEnv('TEST_UPLOADS_DIR', tmp);
  drivers = await import('../../../server/src/services/storage.service.js');
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.setSystemTime(new Date(NOW));
  sdk.config.storageDriver = 'local';
  sdk.bucket.mockReturnValue({ file: sdk.file });
  sdk.file.mockReturnValue({ save: sdk.save, delete: sdk.remove, getSignedUrl: sdk.gcsSign, getMetadata: sdk.metadata, createReadStream: sdk.stream });
});

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await rm(tmp, { recursive: true, force: true });
});

test('TC-STOR-001 local storage sanitizes names, uses distinct keys and streams bytes', async () => {
  const local = new drivers.LocalStorageDriver(tmp);
  const expected = /attachments\/outline_draft__v2__[-\w]+\.pdf$/;
  const first = await local.saveFile(file, 'attachments');
  const second = await local.saveFile(file, 'attachments');
  expect(first).toMatchObject({ key: expect.stringMatching(expected), sizeBytes: bytes.length, mimeType: file.mimetype });
  expect(second.key).not.toBe(first.key);
  expect(await local.getDownloadUrl(first.key)).toEqual(first.url);
  const opened = await local.getFileStream(first.key);
  expect(opened.contentLength).toBe(bytes.length);
  expect(await streamContents(opened.stream)).toEqual(bytes);
  expect(await local.deleteFile(first.key)).toBe(true);
  expect(await local.deleteFile(first.key)).toBe(true);
  await expect(local.getFileStream(first.key)).rejects.toThrow(/not found/);
});

test('TC-STOR-002 local storage copies and removes a staged file', async () => {
  const local = new drivers.LocalStorageDriver(tmp);
  const staged = join(tmp, 'staged.pdf');
  await writeFile(staged, bytes);
  const result = await local.saveFile({ ...file, path: staged, buffer: undefined, size: 0, mimetype: '' });
  expect(result).toMatchObject({ sizeBytes: bytes.length, mimeType: 'application/octet-stream' });
  expect(await readFile(join(tmp, result.key))).toEqual(bytes);
  await expect(readFile(staged)).rejects.toMatchObject({ code: 'ENOENT' });
});

test('TC-STOR-003 mocked S3 writes metadata, presigns and reads the same object key', async () => {
  sdk.config.storageDriver = 's3';
  const storage = drivers.createStorageService();
  expect(storage).toBeInstanceOf(drivers.S3StorageDriver);
  sdk.send.mockResolvedValueOnce({});
  const result = await storage.saveFile(file, 'attachments');
  expect(sdk.send).toHaveBeenCalledWith(expect.objectContaining({ input: { Bucket: 'fixture-bucket', Key: result.key, Body: bytes, ContentType: file.mimetype } }));
  sdk.s3Sign.mockResolvedValueOnce('https://example.test/s3-signed');
  expect(await storage.getDownloadUrl(result.key, file.originalname)).toEqual('https://example.test/s3-signed');
  expect(sdk.s3Sign).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ input: expect.objectContaining({ Key: result.key }) }), { expiresIn: 900 });
  sdk.send.mockResolvedValueOnce({ Body: Readable.from([bytes]), ContentType: file.mimetype, ContentLength: bytes.length });
  const read = await storage.getFileStream(result.key);
  expect(read).toMatchObject({ contentType: file.mimetype, contentLength: bytes.length });
  expect(await streamContents(read.stream)).toEqual(bytes);
  sdk.send.mockResolvedValueOnce({});
  expect(await storage.deleteFile(result.key)).toBe(true);
  sdk.send.mockRejectedValueOnce(new Error('mock delete error'));
  expect(await storage.deleteFile(result.key)).toBe(false);
});

test('TC-STOR-004 mocked GCS writes metadata, signs with fixed expiry and reads bytes', async () => {
  sdk.config.storageDriver = 'gcs';
  const storage = drivers.createStorageService();
  expect(storage).toBeInstanceOf(drivers.GCSStorageDriver);
  const result = await storage.saveFile(file, 'workspace');
  expect(sdk.bucket).toHaveBeenCalledWith('fixture-bucket');
  expect(sdk.file).toHaveBeenCalledWith(result.key);
  expect(sdk.save).toHaveBeenCalledWith(bytes, { contentType: 'application/pdf', resumable: false });
  sdk.gcsSign.mockResolvedValueOnce(['https://example.test/gcs-signed']);
  expect(await storage.getDownloadUrl(result.key, file.originalname)).toEqual('https://example.test/gcs-signed');
  expect(sdk.gcsSign).toHaveBeenCalledWith(expect.objectContaining({ action: 'read', expires: Date.parse(NOW) + 900_000 }));
  sdk.metadata.mockResolvedValueOnce([{ size: String(bytes.length), contentType: file.mimetype }]);
  sdk.stream.mockReturnValueOnce(Readable.from([bytes]));
  const read = await storage.getFileStream(result.key);
  expect(read).toMatchObject({ contentType: file.mimetype, contentLength: bytes.length });
  expect(await streamContents(read.stream)).toEqual(bytes);
  expect(await storage.deleteFile(result.key)).toBe(true);
  sdk.remove.mockRejectedValueOnce(new Error('mock delete error'));
  expect(await storage.deleteFile(result.key)).toBe(false);
});
