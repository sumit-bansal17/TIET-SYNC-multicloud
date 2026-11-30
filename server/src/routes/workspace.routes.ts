import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { prisma } from '../prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadWorkspaceFile, storageService, uploadsDir } from '../middleware/upload.js';
import { config } from '../config.js';

export const workspaceRouter = Router();

function assertWorkspaceOwner(req: Request, ownerId: string) {
  if (!req.user) return false;
  return req.user.id === ownerId || req.user.role === 'ADMIN';
}

// Helper to compute user's storage quota
async function getUserStorageInfo(ownerId: string) {
  const files = await prisma.fileUpload.findMany({
    where: { ownerId },
    select: { sizeBytes: true },
  });

  const usedBytes = files.reduce((sum, f) => sum + f.sizeBytes, 0);
  const usedMB = Math.round((usedBytes / (1024 * 1024)) * 100) / 100;
  const maxMB = Math.round((config.maxUserStorageBytes / (1024 * 1024)) * 100) / 100;
  const percent = Math.min(100, Math.round((usedBytes / config.maxUserStorageBytes) * 100));

  return {
    usedBytes,
    usedMB,
    maxMB,
    percent,
    remainingMB: Math.max(0, Math.round((maxMB - usedMB) * 100) / 100),
  };
}

// GET /api/workspace/storage-used
workspaceRouter.get('/storage-used', requireAuth, async (req: Request, res: Response) => {
  try {
    const info = await getUserStorageInfo(req.user!.id);
    res.json(info);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to compute storage usage' });
  }
});

// GET /api/workspace/:ownerId
// =================== TASKS ===================
workspaceRouter.post('/:ownerId/tasks', requireAuth, async (req: Request, res: Response) => {
  try {
    const ownerId = req.params.ownerId as string;
    if (!assertWorkspaceOwner(req, ownerId)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { label, title, sub, dueDate, category } = req.body;

    const task = await prisma.task.create({
      data: {
        userId: ownerId,
        title: label || title || 'New Task',
        dueDate: sub || dueDate || null,
        category: category || 'General',
        done: false,
      },
    });

    res.status(201).json({
      id: task.id,
      ownerId: task.userId,
      label: task.title,
      sub: task.dueDate,
      category: task.category,
      is_done: task.done,
      done: task.done,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

workspaceRouter.patch('/tasks/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { is_done, done, label, title, sub, dueDate, category } = req.body;
    const isDoneVal = done !== undefined ? done : is_done;

    const existing = await prisma.task.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Task not found' });
    if (!assertWorkspaceOwner(req, existing.userId)) return res.status(403).json({ error: 'Forbidden' });
    const task = await prisma.task.update({
      where: { id },
      data: {
        ...(isDoneVal !== undefined && { done: isDoneVal }),
        ...(label || title ? { title: label || title } : {}),
        ...(sub || dueDate ? { dueDate: sub || dueDate } : {}),
        ...(category ? { category } : {}),
      },
    });

    res.json({
      id: task.id,
      ownerId: task.userId,
      label: task.title,
      sub: task.dueDate,
      category: task.category,
      is_done: task.done,
      done: task.done,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update task' });
  }
});

workspaceRouter.delete('/tasks/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await prisma.task.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Task not found' });
    if (!assertWorkspaceOwner(req, existing.userId)) return res.status(403).json({ error: 'Forbidden' });
    await prisma.task.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

// =================== NOTES ===================
workspaceRouter.post('/:ownerId/notes', requireAuth, async (req: Request, res: Response) => {
  try {
    const ownerId = req.params.ownerId as string;
    const { title, content } = req.body;

    if (!assertWorkspaceOwner(req, ownerId)) return res.status(403).json({ error: 'Forbidden' });

    const note = await prisma.note.create({
      data: {
        userId: ownerId,
        title: title || 'Untitled Note',
        content: content || '',
      },
    });

    res.status(201).json({
      id: note.id,
      ownerId: note.userId,
      title: note.title,
      content: note.content,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create note' });
  }
});

workspaceRouter.patch('/notes/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { title, content } = req.body;

    const existing = await prisma.note.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Note not found' });
    if (!assertWorkspaceOwner(req, existing.userId)) return res.status(403).json({ error: 'Forbidden' });
    const note = await prisma.note.update({
      where: { id },
      data: {
        ...(title !== undefined && { title }),
        ...(content !== undefined && { content }),
      },
    });

    res.json({
      id: note.id,
      ownerId: note.userId,
      title: note.title,
      content: note.content,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update note' });
  }
});

workspaceRouter.delete('/notes/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await prisma.note.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Note not found' });
    if (!assertWorkspaceOwner(req, existing.userId)) return res.status(403).json({ error: 'Forbidden' });
    await prisma.note.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete note' });
  }
});

// =================== LINKS ===================
workspaceRouter.post('/:ownerId/links', requireAuth, async (req: Request, res: Response) => {
  try {
    const ownerId = req.params.ownerId as string;
    const { title, url } = req.body;

    if (!assertWorkspaceOwner(req, ownerId)) return res.status(403).json({ error: 'Forbidden' });

    const link = await prisma.link.create({
      data: {
        userId: ownerId,
        title: title || 'Resource Link',
        url: url || 'https://thapar.edu',
      },
    });

    res.status(201).json({
      id: link.id,
      ownerId: link.userId,
      title: link.title,
      url: link.url,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create link' });
  }
});

workspaceRouter.delete('/links/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const existing = await prisma.link.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Link not found' });
    if (!assertWorkspaceOwner(req, existing.userId)) return res.status(403).json({ error: 'Forbidden' });
    await prisma.link.delete({ where: { id } });
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete link' });
  }
});

// =================== FILES & 20MB QUOTA ===================
async function uploadFile(req: Request, res: Response) {
  const ownerId = String(req.params.ownerId || req.user!.id);
  if (!assertWorkspaceOwner(req, ownerId)) return res.status(403).json({ error: 'Forbidden' });
  const payload = req.file;
  if (!payload) return res.status(400).json({ error: 'No file uploaded' });

  let savedKey: string | undefined;
  try {
    const saved = await storageService.saveFile(payload, 'workspace');
    savedKey = saved.key;
    const result = await prisma.$transaction(async (tx) => {
      const { _sum } = await tx.fileUpload.aggregate({ where: { ownerId }, _sum: { sizeBytes: true } });
      const usedBytes = _sum.sizeBytes || 0;
      if (usedBytes + payload.size > config.maxUserStorageBytes) return { usedBytes };
      const file = await tx.fileUpload.create({
        data: { ownerId, fileName: payload.originalname, url: saved.url, sizeBytes: payload.size, mimeType: payload.mimetype },
      });
      return { file };
    }, { isolationLevel: 'Serializable' });
    if (!result.file) {
      await storageService.deleteFile(saved.key);
      return res.status(400).json({
        error: 'Storage quota exceeded. Delete existing files before uploading more.',
        usedBytes: result.usedBytes,
        maxBytes: config.maxUserStorageBytes,
      });
    }
    const file = result.file;
    res.status(201).json({
      id: file.id, ownerId: file.ownerId, name: file.fileName,
      size: Math.round((file.sizeBytes / (1024 * 1024)) * 100) / 100, url: file.url,
    });
  } catch (err: any) {
    if (savedKey) await storageService.deleteFile(savedKey);
    res.status(err.code === 'P2034' ? 409 : 500).json({ error: 'File upload failed' });
  }
}

workspaceRouter.post('/:ownerId/files', requireAuth, uploadWorkspaceFile.single('file'), uploadFile);

workspaceRouter.delete('/files/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const file = await prisma.fileUpload.findUnique({ where: { id } });
    if (!file) return res.status(404).json({ error: 'File not found' });

    if (!assertWorkspaceOwner(req, file.ownerId)) return res.status(403).json({ error: 'Forbidden' });
    const key = file.url.startsWith('/uploads/') ? file.url.slice('/uploads/'.length) : `workspace/${path.basename(file.url)}`;
    await storageService.deleteFile(key);
    await prisma.fileUpload.delete({ where: { id } });

    res.json({ success: true, message: 'File deleted' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete file' });
  }
});

// GET /api/workspace/files/:id/download
workspaceRouter.get('/files/:id/download', requireAuth, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const file = await prisma.fileUpload.findUnique({ where: { id } });
    if (!file) return res.status(404).json({ error: 'File not found' });

    if (req.user!.role !== 'ADMIN' && req.user!.id !== file.ownerId) {
      return res.status(403).json({ error: 'Not authorized to download this file' });
    }

    if (config.storageDriver === 's3' || config.storageDriver === 'gcs') {
      const filename = path.basename(file.url);
      const downloadUrl = await storageService.getDownloadUrl(`workspace/${filename}`, file.fileName);
      return res.redirect(downloadUrl);
    }

    const filename = path.basename(file.url);
    const subfolder = file.url.startsWith('/uploads/workspace/') ? 'workspace' : '';
    const filePath = path.join(uploadsDir, subfolder, filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'File on disk not found' });
    }

    res.download(filePath, file.fileName);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to download file' });
  }
});

// =================== DIRECT CRUD ALIASES FOR CURRENT USER ===================
workspaceRouter.get('/notes', requireAuth, async (req: Request, res: Response) => {
  try {
    const notes = await prisma.note.findMany({ where: { userId: req.user!.id }, orderBy: { updatedAt: 'desc' } });
    res.json(notes.map((n) => ({ id: n.id, ownerId: n.userId, title: n.title, content: n.content })));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch notes' });
  }
});

workspaceRouter.post('/notes', requireAuth, async (req: Request, res: Response) => {
  try {
    const { title, content } = req.body;
    const note = await prisma.note.create({
      data: { userId: req.user!.id, title: title || 'Untitled Note', content: content || '' },
    });
    res.status(201).json({ id: note.id, ownerId: note.userId, title: note.title, content: note.content });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create note' });
  }
});

workspaceRouter.get('/tasks', requireAuth, async (req: Request, res: Response) => {
  try {
    const tasks = await prisma.task.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' } });
    res.json(tasks.map((t) => ({ id: t.id, ownerId: t.userId, label: t.title, sub: t.dueDate, category: t.category, is_done: t.done, done: t.done })));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

workspaceRouter.post('/tasks', requireAuth, async (req: Request, res: Response) => {
  try {
    const { label, title, sub, dueDate, category } = req.body;
    const task = await prisma.task.create({
      data: { userId: req.user!.id, title: label || title || 'New Task', dueDate: sub || dueDate || null, category: category || 'General', done: false },
    });
    res.status(201).json({ id: task.id, ownerId: task.userId, label: task.title, sub: task.dueDate, category: task.category, is_done: task.done, done: task.done });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create task' });
  }
});

workspaceRouter.get('/links', requireAuth, async (req: Request, res: Response) => {
  try {
    const links = await prisma.link.findMany({ where: { userId: req.user!.id }, orderBy: { createdAt: 'desc' } });
    res.json(links.map((l) => ({ id: l.id, ownerId: l.userId, title: l.title, url: l.url })));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch links' });
  }
});

workspaceRouter.post('/links', requireAuth, async (req: Request, res: Response) => {
  try {
    const { title, url } = req.body;
    const link = await prisma.link.create({
      data: { userId: req.user!.id, title: title || 'Resource Link', url: url || 'https://thapar.edu' },
    });
    res.status(201).json({ id: link.id, ownerId: link.userId, title: link.title, url: link.url });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to create link' });
  }
});

workspaceRouter.get('/files', requireAuth, async (req: Request, res: Response) => {
  try {
    const files = await prisma.fileUpload.findMany({ where: { ownerId: req.user!.id }, orderBy: { createdAt: 'desc' } });
    res.json(files.map((f) => ({ id: f.id, ownerId: f.ownerId, name: f.fileName, size: Math.round((f.sizeBytes / (1024 * 1024)) * 100) / 100, url: f.url })));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch files' });
  }
});

workspaceRouter.post('/files', requireAuth, uploadWorkspaceFile.single('file'), uploadFile);

workspaceRouter.get('/:ownerId', requireAuth, async (req: Request, res: Response) => {
  try {
    const ownerId = req.params.ownerId as string;
    if (!assertWorkspaceOwner(req, ownerId)) {
      return res.status(403).json({ error: 'You can only access your own workspace' });
    }

    const [tasks, notes, links, files] = await Promise.all([
      prisma.task.findMany({ where: { userId: ownerId }, orderBy: { createdAt: 'desc' } }),
      prisma.note.findMany({ where: { userId: ownerId }, orderBy: { updatedAt: 'desc' } }),
      prisma.link.findMany({ where: { userId: ownerId }, orderBy: { createdAt: 'desc' } }),
      prisma.fileUpload.findMany({ where: { ownerId }, orderBy: { createdAt: 'desc' } }),
    ]);

    const quota = await getUserStorageInfo(ownerId);

    res.json({
      tasks: tasks.map((t) => ({
        id: t.id,
        ownerId: t.userId,
        label: t.title,
        sub: t.dueDate || 'Academic Work',
        category: t.category,
        is_done: t.done,
        done: t.done,
      })),
      notes: notes.map((n) => ({
        id: n.id,
        ownerId: n.userId,
        title: n.title,
        content: n.content,
      })),
      links: links.map((l) => ({
        id: l.id,
        ownerId: l.userId,
        title: l.title,
        url: l.url,
      })),
      files: files.map((f) => ({
        id: f.id,
        ownerId: f.ownerId,
        name: f.fileName,
        size: Math.round((f.sizeBytes / (1024 * 1024)) * 100) / 100,
        url: f.url,
      })),
      quota,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch workspace items' });
  }
});
