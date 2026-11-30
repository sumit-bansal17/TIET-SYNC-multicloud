import multer from 'multer';
import path from 'path';
import { config } from '../config.js';
import { localUploadsDir, storageService } from '../services/storage.service.js';

export { localUploadsDir, localUploadsDir as uploadsDir, storageService, storageService as localStorageProvider };

const storage = multer.memoryStorage();

export const uploadAttachment = multer({
  storage,
  limits: { fileSize: config.maxUploadSizeBytes }, // 10MB
  fileFilter: (_req, file, cb) => {
    const allowedExtensions = ['.pdf', '.doc', '.docx', '.ppt', '.pptx', '.png', '.jpg', '.jpeg'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return cb(Object.assign(new Error('Invalid file type. Allowed formats: PDF, DOC, DOCX, PPT, PPTX, PNG, JPG'), { status: 400 }));
    }
    cb(null, true);
  },
});

export const uploadWorkspaceFile = multer({
  storage,
  limits: { fileSize: config.maxUploadSizeBytes }, // 10MB per individual file
});
