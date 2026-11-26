import multer from 'multer';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { prisma } from '../prisma.js';
import { config } from '../config.js';
import { localUploadsDir, storageService } from '../services/storage.service.js';

export { localUploadsDir, localUploadsDir as uploadsDir, storageService, storageService as localStorageProvider };

// Use memory storage for cloud drivers (S3/GCS) and disk storage for local driver
const storage = config.storageDriver === 'local'
  ? multer.diskStorage({
      destination: function (_req, _file, cb) {
        cb(null, localUploadsDir);
      },
      filename: function (_req, file, cb) {
        const ext = path.extname(file.originalname);
        const sanitizedBase = path
          .basename(file.originalname, ext)
          .replace(/[^a-zA-Z0-9_-]/g, '_');
        cb(null, `${sanitizedBase}_${Date.now()}${ext}`);
      },
    })
  : multer.memoryStorage();

export const uploadAttachment = multer({
  storage,
  limits: { fileSize: config.maxUploadSizeBytes }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowedExtensions = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return cb(new Error('Invalid file type. Allowed formats: PDF, DOC, DOCX, PPT, PPTX, PNG, JPG'));
    }
    cb(null, true);
  },
});

export const uploadWorkspaceFile = multer({
  storage,
  limits: { fileSize: config.maxUploadSizeBytes }, // 10MB per individual file
});

/**
 * Middleware to check user's total 20MB workspace storage quota before accepting file upload
 */
export async function checkStorageQuota(req: Request, res: Response, next: NextFunction) {
  try {
    const rawOwnerId = req.params.ownerId || req.user?.id;
    if (!rawOwnerId) {
      return res.status(400).json({ error: 'User identifier required for storage check' });
    }
    const ownerId = String(rawOwnerId);

    const userFiles = await prisma.fileUpload.findMany({
      where: { ownerId },
      select: { sizeBytes: true },
    });

    const currentTotalBytes = userFiles.reduce((sum, f) => sum + f.sizeBytes, 0);

    // Header Content-Length gives an approximate upper bound before buffering
    const incomingBytes = parseInt(req.headers['content-length'] || '0', 10);

    if (currentTotalBytes + incomingBytes > config.maxUserStorageBytes) {
      const usedMB = (currentTotalBytes / (1024 * 1024)).toFixed(2);
      return res.status(400).json({
        error: `Storage quota exceeded! You have used ${usedMB} MB of your 20.00 MB quota. Delete existing files before uploading more.`,
        usedBytes: currentTotalBytes,
        maxBytes: config.maxUserStorageBytes,
      });
    }

    next();
  } catch (err: any) {
    next(err);
  }
}
