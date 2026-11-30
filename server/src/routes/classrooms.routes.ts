import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { prisma } from '../prisma.js';

export const classroomsRouter = Router();

function formatClassroom(room: any) {
  let amenitiesList: string[] = [];
  try {
    if (room.amenities) {
      amenitiesList = typeof room.amenities === 'string' && room.amenities.startsWith('[')
        ? JSON.parse(room.amenities)
        : room.amenities.split(',').map((s: string) => s.trim());
    }
  } catch {
    amenitiesList = ['Smart Board', 'Air Conditioned'];
  }

  return {
    id: room.id,
    name: room.name,
    block: room.block,
    floor: room.floor,
    capacity: room.capacity,
    code: room.code,
    type: room.type.replace('_', ' '),
    location: room.location || `${room.block} • Room ${room.code}`,
    image: room.imageUrl || 'https://images.unsplash.com/photo-1577495508048-b635879837f1?w=600&auto=format&fit=crop&q=80',
    imageUrl: room.imageUrl,
    amenities: amenitiesList,
    directions: room.directions || `Navigate to ${room.block}, ${room.floor}. Look for door plate ${room.code}.`,
  };
}

// GET /api/classrooms (search, filter by block or type, sort)
classroomsRouter.get('/', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const { search, block, type, sort } = req.query as { search?: string; block?: string; type?: string; sort?: string };

    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search } },
        { code: { contains: search } },
        { block: { contains: search } },
        { location: { contains: search } },
      ];
    }

    if (block && block !== 'All' && block !== 'all') {
      where.block = { contains: block };
    }

    if (type && type !== 'All' && type !== 'all') {
      const normalizedType = type.replace(/\s+/g, '_').toUpperCase();
      where.type = { contains: normalizedType };
    }

    let orderBy: any = { code: 'asc' };
    if (sort === 'capacity_desc') orderBy = { capacity: 'desc' };
    else if (sort === 'capacity_asc') orderBy = { capacity: 'asc' };
    else if (sort === 'name') orderBy = { name: 'asc' };

    const rooms = await prisma.classroom.findMany({
      where,
      orderBy,
    });

    res.json(rooms.map(formatClassroom));
  } catch (err: any) {
    console.error('Error fetching classrooms:', err);
    res.status(500).json({ error: 'Failed to retrieve classroom directory' });
  }
});

// GET /api/classrooms/:id
classroomsRouter.get('/:id', async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const id = req.params.id as string;
    const room = await prisma.classroom.findUnique({
      where: { id },
      include: {
        timetableEntries: true,
      },
    });

    if (!room) {
      return res.status(404).json({ error: 'Classroom not found' });
    }

    res.json({
      ...formatClassroom(room),
      schedule: room.timetableEntries,
    });
  } catch (err: any) {
    res.status(500).json({ error: 'Error fetching classroom details' });
  }
});

// POST /api/classrooms (support creating classrooms directly via /api/classrooms)
classroomsRouter.post('/', requireAuth, requireRole('ADMIN'), async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const { name, code, block, floor, capacity, type, imageUrl, amenities, directions, location } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Classroom name is required' });

    let roomCode = (code || '').trim().toUpperCase();
    if (roomCode) {
      // Check if classroom with this code already exists
      const existing = await prisma.classroom.findFirst({ where: { code: roomCode } });
      if (existing) {
        return res.status(409).json({
          error: `A classroom with code "${roomCode}" already exists (${existing.name}). Please choose a unique room code.`
        });
      }
    } else {
      // Auto-generate a guaranteed unique code
      const cleanName = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'ROOM';
      let candidate = `${cleanName}-${Math.floor(100 + Math.random() * 900)}`;
      while (await prisma.classroom.findFirst({ where: { code: candidate } })) {
        candidate = `${cleanName}-${Math.floor(1000 + Math.random() * 9000)}`;
      }
      roomCode = candidate;
    }

    const normalizedType = (type || 'CLASSROOM').replace(/\s+/g, '_').toUpperCase();

    const room = await prisma.classroom.create({
      data: {
        name: name.trim(),
        code: roomCode,
        block: (block || 'Block B').trim(),
        floor: (floor || 'Ground Floor').trim(),
        capacity: parseInt(String(capacity || 60), 10),
        type: normalizedType,
        imageUrl: imageUrl || 'https://images.unsplash.com/photo-1577495508048-b635879837f1?w=600&auto=format&fit=crop&q=80',
        location: location || `${block || 'Block B'} • Room ${roomCode}`,
        amenities: typeof amenities === 'string' ? amenities : JSON.stringify(amenities || ['Projector', 'Air Conditioned']),
        directions: directions || `Navigate to ${block || 'Block B'}, look for ${roomCode}.`,
      },
    });

    res.status(201).json(formatClassroom(room));
  } catch (err: any) {
    if (err.code === 'P2002' || (err.message && err.message.includes('Unique constraint'))) {
      const codeVal = req.body.code ? ` "${req.body.code}"` : '';
      return res.status(409).json({ error: `A classroom with code${codeVal} already exists. Please choose a unique room code.` });
    }
    res.status(500).json({ error: 'Failed to save classroom details. Please verify your input.' });
  }
});

// DELETE /api/classrooms/:id
classroomsRouter.delete('/:id', requireAuth, requireRole('ADMIN'), async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    await prisma.classroom.delete({ where: { id } });
    res.json({ success: true, message: 'Classroom deleted' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete classroom' });
  }
});
