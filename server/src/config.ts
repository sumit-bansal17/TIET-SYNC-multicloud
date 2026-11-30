import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (process.env.NODE_ENV !== 'test') dotenv.config({ path: path.join(rootDir, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(5050),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters long'),
  JWT_ISSUER: z.string().default('tiet-sync'),
  JWT_AUDIENCE: z.string().default('tiet-sync-app'),
  COOKIE_NAME: z.string().default('tiet_sync_token'),
  CLIENT_URL: z.string().default('http://localhost:3000'),
  STORAGE_DRIVER: z.enum(['local', 's3', 'gcs']).default('local'),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ENDPOINT: z.string().optional(),
  AWS_REGION: z.string().default('us-east-1'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  ADMIN_EMAIL: z.string().email().default('admin@tiet-sync.edu'),
  ADMIN_PASSWORD: z.string().min(8).optional().default('Admin@TietSync2026!'),
  MAX_UPLOAD_SIZE_BYTES: z.coerce.number().default(10 * 1024 * 1024), // 10MB
  MAX_USER_STORAGE_BYTES: z.coerce.number().default(20 * 1024 * 1024), // 20MB
}).superRefine((data, ctx) => {
  if (data.NODE_ENV === 'production' && data.JWT_SECRET.includes('dev_only')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Default development JWT_SECRET cannot be used in production',
      path: ['JWT_SECRET'],
    });
  }
  if ((data.STORAGE_DRIVER === 's3' || data.STORAGE_DRIVER === 'gcs') && !data.STORAGE_BUCKET) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `STORAGE_BUCKET is required when STORAGE_DRIVER is ${data.STORAGE_DRIVER}`,
      path: ['STORAGE_BUCKET'],
    });
  }
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error('\n❌ [CRITICAL] Invalid or missing environment configuration:');
  parsedEnv.error.issues.forEach((issue) => {
    console.error(`  - ${issue.path.join('.') || 'Root'}: ${issue.message}`);
  });
  console.error('\nPlease check your .env file or cloud environment configuration.\n');
  process.exit(1);
}

export const config = {
  nodeEnv: parsedEnv.data.NODE_ENV,
  port: parsedEnv.data.PORT,
  databaseUrl: parsedEnv.data.DATABASE_URL,
  jwtSecret: parsedEnv.data.JWT_SECRET,
  jwtIssuer: parsedEnv.data.JWT_ISSUER,
  jwtAudience: parsedEnv.data.JWT_AUDIENCE,
  cookieName: parsedEnv.data.COOKIE_NAME,
  clientUrl: parsedEnv.data.CLIENT_URL,
  storageDriver: parsedEnv.data.STORAGE_DRIVER,
  storageBucket: parsedEnv.data.STORAGE_BUCKET || '',
  storageEndpoint: parsedEnv.data.STORAGE_ENDPOINT,
  awsRegion: parsedEnv.data.AWS_REGION,
  logLevel: parsedEnv.data.LOG_LEVEL,
  adminEmail: parsedEnv.data.ADMIN_EMAIL,
  adminPassword: parsedEnv.data.ADMIN_PASSWORD,
  maxUploadSizeBytes: parsedEnv.data.MAX_UPLOAD_SIZE_BYTES,
  maxUserStorageBytes: parsedEnv.data.MAX_USER_STORAGE_BYTES,
};
