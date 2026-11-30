import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { logAudit } from '../utils/audit.js';
import { createNotification } from '../utils/notification.js';
import { TIME_SLOTS, DAYS_OF_WEEK, getDayName } from '../utils/slots.js';

export const adminRouter = Router();
const adminOnly = [requireAuth, requireRole('ADMIN')];

// Helper to format student
function formatStudent(user: any) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: 'student',
    avatar: user.avatarUrl,
    avatarUrl: user.avatarUrl,
    status: user.status,
    profile: {
      rollNo: user.studentProfile?.rollNo || '',
      branch: user.studentProfile?.branch || '',
      year: user.studentProfile?.year || '3rd Year',
    },
    createdAt: user.createdAt,
  };
}

// Helper to format professor
function formatProfessor(user: any) {
  const p = user.professorProfile;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: 'professor',
    avatar: user.avatarUrl,
    avatarUrl: user.avatarUrl,
    status: user.status,
    profile: {
      teacherCode: p?.teacherCode || '',
      department: p?.department?.name || 'CSED',
      designation: p?.designation || 'ASSISTANT',
      officeLocation: p?.officeLocation || '',
      bio: p?.bio || '',
      officeHours: p?.officeHours?.map((oh: any) => `${oh.dayName}: ${oh.startTime} - ${oh.endTime}`).join(' | ') || '',
      research: p?.researchAreas || '',
      isOnline: p ? p.isOnline : true,
    },
    createdAt: user.createdAt,
  };
}

// ==========================================
// 1. STUDENTS MANAGEMENT
// ==========================================
export async function listStudents(_req: Request, res: Response) {
  try {
    const students = await prisma.user.findMany({
      where: { role: 'STUDENT', status: 'ACTIVE' },
      include: { studentProfile: true },
      orderBy: { createdAt: 'desc' },
    });
    res.json(students.map(formatStudent));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch students' });
  }
}
adminRouter.get('/students', ...adminOnly, listStudents);

adminRouter.post('/students', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const { name, email, password, rollNo, branch, year } = req.body;
    if (!name || !email) return res.status(400).json({ error: 'Name and email are required' });

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: `A user with email "${normalizedEmail}" already exists.` });
    }

    let studentRollNo = (rollNo || '').trim();
    if (studentRollNo) {
      const existingRoll = await prisma.studentProfile.findUnique({ where: { rollNo: studentRollNo } });
      if (existingRoll) {
        return res.status(409).json({ error: `A student with roll number "${studentRollNo}" already exists.` });
      }
    } else {
      let candidate = `10230${Math.floor(1000 + Math.random() * 9000)}`;
      while (await prisma.studentProfile.findUnique({ where: { rollNo: candidate } })) {
        candidate = `10230${Math.floor(1000 + Math.random() * 9000)}`;
      }
      studentRollNo = candidate;
    }

    const passwordHash = bcrypt.hashSync(password || 'demo123', 10);
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'STUDENT',
        avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        status: 'ACTIVE',
        studentProfile: {
          create: {
            rollNo: studentRollNo,
            branch: (branch || 'Computer Science & Engineering').trim(),
            year: (year || '3rd Year (Batch 2023-2027)').trim(),
          },
        },
      },
      include: { studentProfile: true },
    });

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'STUDENT_ADDED',
      entity: 'Student',
      entityId: user.id,
      details: `Added student ${user.name} (${user.studentProfile?.rollNo})`,
    });

    res.status(201).json(formatStudent(user));
  } catch (err: any) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field';
      return res.status(409).json({ error: `A student with this ${target} already exists. Please choose a unique value.` });
    }
    res.status(500).json({ error: 'Failed to create student. Please verify the provided details.' });
  }
});

const updateStudentHandler = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, email, rollNo, branch, year, profile } = req.body;
    const rNo = rollNo || profile?.rollNo;
    const br = branch || profile?.branch;
    const yr = year || profile?.year;

    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(email && { email: email.toLowerCase() }),
        studentProfile: {
          update: {
            ...(rNo && { rollNo: rNo }),
            ...(br && { branch: br }),
            ...(yr && { year: yr }),
          },
        },
      },
      include: { studentProfile: true },
    });

    res.json(formatStudent(user));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update student' });
  }
};

adminRouter.put('/students/:id', ...adminOnly, updateStudentHandler);
adminRouter.patch('/students/:id', ...adminOnly, updateStudentHandler);

adminRouter.delete('/students/:id', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const student = await prisma.user.findFirst({ where: { id, role: 'STUDENT' } });
    if (!student) return res.status(404).json({ error: 'Student not found' });
    const hasHistory = await prisma.meetingRequest.count({ where: { studentId: id } });
    if (hasHistory) {
      await prisma.user.update({ where: { id }, data: { status: 'INACTIVE' } });
      return res.json({ success: true, mode: 'soft-deleted', message: 'Student deactivated (history preserved).' });
    }
    await prisma.user.delete({ where: { id } });
    res.json({ success: true, mode: 'hard-deleted', message: 'Student deleted' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete student' });
  }
});

// CSV Batch Import
adminRouter.post('/students/import', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const { csvData } = req.body;
    if (!csvData) return res.status(400).json({ error: 'CSV data string required' });

    const lines = csvData.trim().split('\n');
    const created: any[] = [];
    const passwordHash = bcrypt.hashSync('demo123', 10);

    for (const line of lines) {
      const parts = line.split(',').map((s: string) => s.trim());
      if (parts.length >= 2 && parts[0] && parts[1]) {
        const name = parts[0];
        const email = parts[1].toLowerCase();
        if (name.toLowerCase() === 'name' && email === 'email') continue;
        const rollNo = parts[2] || `10230${Math.floor(1000 + Math.random() * 9000)}`;
        const branch = parts[3] || 'Computer Science & Engineering';

        const existing = await prisma.user.findUnique({ where: { email } });
        if (!existing) {
          const u = await prisma.user.create({
            data: {
              name,
              email,
              passwordHash,
              role: 'STUDENT',
              status: 'ACTIVE',
              avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
              studentProfile: {
                create: {
                  rollNo,
                  branch,
                  year: '3rd Year',
                },
              },
            },
            include: { studentProfile: true },
          });
          created.push(formatStudent(u));
        }
      }
    }

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'STUDENTS_CSV_IMPORT',
      entity: 'Student',
      details: `Batch imported ${created.length} students via CSV`,
    });

    res.json({ count: created.length, students: created });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to import CSV' });
  }
});

// Reset Student Password
adminRouter.post('/students/:id/reset-password', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const defaultPass = 'demo123';
    const hash = bcrypt.hashSync(defaultPass, 10);
    await prisma.user.update({
      where: { id },
      data: { passwordHash: hash },
    });
    res.json({ success: true, message: `Password reset to "${defaultPass}"` });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to reset password' });
  }
});

// ==========================================
// 2. PROFESSORS MANAGEMENT
// ==========================================
adminRouter.get('/professors', ...adminOnly, async (_req: Request, res: Response) => {
  try {
    const profs = await prisma.user.findMany({
      where: { role: 'PROFESSOR', status: 'ACTIVE' },
      include: {
        professorProfile: { include: { department: true, officeHours: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(profs.map(formatProfessor));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch professors' });
  }
});

adminRouter.post('/professors', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const {
      name,
      email,
      password,
      department,
      designation,
      officeLocation,
      teacherCode,
      bio,
      officeHours,
      research,
    } = req.body;

    if (!name || !email) return res.status(400).json({ error: 'Name and email required' });

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      return res.status(409).json({ error: `A user with email "${normalizedEmail}" already exists.` });
    }

    let facultyCode = (teacherCode || '').trim();
    if (facultyCode) {
      const existingCode = await prisma.professorProfile.findUnique({ where: { teacherCode: facultyCode } });
      if (existingCode) {
        return res.status(409).json({ error: `A faculty member with teacher code "${facultyCode}" already exists.` });
      }
    } else {
      let candidate = `TCH-${Date.now().toString().slice(-4)}`;
      while (await prisma.professorProfile.findUnique({ where: { teacherCode: candidate } })) {
        candidate = `TCH-${Math.floor(1000 + Math.random() * 9000)}`;
      }
      facultyCode = candidate;
    }

    let dept = await prisma.department.findFirst({
      where: { name: department || 'CSED' },
    });
    if (!dept) {
      dept = await prisma.department.create({ data: { name: department || 'CSED' } });
    }

    const passwordHash = bcrypt.hashSync(password || 'demo123', 10);
    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: 'PROFESSOR',
        avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
        status: 'ACTIVE',
        professorProfile: {
          create: {
            teacherCode: facultyCode,
            departmentId: dept.id,
            designation: designation || 'ASSISTANT',
            officeLocation: officeLocation || 'Block C, Faculty Wing',
            bio: bio || 'Faculty member.',
            researchAreas: research || 'Academic Research',
            isOnline: true,
          },
        },
      },
      include: {
        professorProfile: { include: { department: true, officeHours: true } },
      },
    });

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'PROFESSOR_ADDED',
      entity: 'Professor',
      entityId: user.id,
      details: `Added new professor ${user.name} (${user.professorProfile?.teacherCode})`,
    });

    res.status(201).json(formatProfessor(user));
  } catch (err: any) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field';
      return res.status(409).json({ error: `A professor with this ${target} already exists. Please choose a unique value.` });
    }
    res.status(500).json({ error: 'Failed to add professor. Please check the details and try again.' });
  }
});

const updateProfessorHandler = async (req: Request, res: Response) => {
  try {
    const { name, email, department, designation, officeLocation, teacherCode, bio, research, profile } = req.body;
    const profData = profile || {};

    const deptName = department || profData.department;
    let deptId: string | undefined;
    if (deptName) {
      let dept = await prisma.department.findFirst({ where: { name: deptName } });
      if (!dept) dept = await prisma.department.create({ data: { name: deptName } });
      deptId = dept.id;
    }

    const id = req.params.id as string;
    const user = await prisma.user.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(email && { email: email.toLowerCase() }),
        professorProfile: {
          update: {
            ...(deptId && { departmentId: deptId }),
            ...((designation || profData.designation) && { designation: designation || profData.designation }),
            ...((officeLocation || profData.officeLocation) && { officeLocation: officeLocation || profData.officeLocation }),
            ...((teacherCode || profData.teacherCode) && { teacherCode: teacherCode || profData.teacherCode }),
            ...((bio || profData.bio) && { bio: bio || profData.bio }),
            ...((research || profData.research) && { researchAreas: research || profData.research }),
          },
        },
      },
      include: {
        professorProfile: { include: { department: true, officeHours: true } },
      },
    });

    res.json(formatProfessor(user));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update professor' });
  }
};

adminRouter.put('/professors/:id', ...adminOnly, updateProfessorHandler);
adminRouter.patch('/professors/:id', ...adminOnly, updateProfessorHandler);

// DELETE /admin/professors/:id
// Business Rule 9: Soft-delete (status INACTIVE) if they have request history, hard-delete otherwise, and notify affected students
adminRouter.delete('/professors/:id', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const profId = req.params.id as string;
    const professor = await prisma.user.findFirst({ where: { id: profId, role: 'PROFESSOR' } });
    if (!professor) return res.status(404).json({ error: 'Professor not found' });
    const requestCount = await prisma.meetingRequest.count({
      where: { professorId: profId },
    });

    if (requestCount > 0) {
      // Soft-delete
      await prisma.user.update({
        where: { id: profId },
        data: { status: 'INACTIVE' },
      });

      // Find pending requests and cancel them, notifying students
      const pendingRequests = await prisma.meetingRequest.findMany({
        where: { professorId: profId, status: 'PENDING' },
      });

      for (const pr of pendingRequests) {
        await prisma.meetingRequest.update({
          where: { id: pr.id },
          data: { status: 'CANCELLED', professorRemark: 'Faculty member is no longer available.' },
        });

        await createNotification({
          userId: pr.studentId,
          type: 'REQUEST',
          title: 'Consultation Cancelled',
          message: 'Your pending consultation request was cancelled because the faculty member was deactivated.',
          link: '/requests',
        });
      }

      await logAudit({
        actorId: req.user?.id || 'usr_admin_demo',
        actorName: req.user?.name || 'Administrator',
        actorRole: 'ADMIN',
        action: 'PROFESSOR_DEACTIVATED',
        entity: 'Professor',
        entityId: profId,
        details: `Soft-deleted professor #${profId} due to existing request history`,
      });

      return res.json({ success: true, mode: 'soft-deleted', message: 'Professor deactivated (history preserved).' });
    } else {
      // Hard-delete
      await prisma.user.delete({ where: { id: profId } });
      await logAudit({
        actorId: req.user?.id || 'usr_admin_demo',
        actorName: req.user?.name || 'Administrator',
        actorRole: 'ADMIN',
        action: 'PROFESSOR_DELETED',
        entity: 'Professor',
        entityId: profId,
        details: `Hard-deleted professor #${profId} (no request history)`,
      });

      return res.json({ success: true, mode: 'hard-deleted', message: 'Professor completely removed.' });
    }
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete professor' });
  }
});

// ==========================================
// 3. CLASSROOMS MANAGEMENT
// ==========================================
function formatClassroom(room: any) {
  let amenitiesList: string[] = [];
  try {
    if (room.amenities) {
      amenitiesList = typeof room.amenities === 'string' && room.amenities.startsWith('[')
        ? JSON.parse(room.amenities)
        : typeof room.amenities === 'string'
        ? room.amenities.split(',').map((s: string) => s.trim())
        : Array.isArray(room.amenities)
        ? room.amenities
        : [];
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
    type: room.type ? room.type.replace('_', ' ') : 'CLASSROOM',
    location: room.location || `${room.block} • Room ${room.code}`,
    image: room.imageUrl || 'https://images.unsplash.com/photo-1577495508048-b635879837f1?w=600&auto=format&fit=crop&q=80',
    imageUrl: room.imageUrl || 'https://images.unsplash.com/photo-1577495508048-b635879837f1?w=600&auto=format&fit=crop&q=80',
    amenities: amenitiesList,
    directions: room.directions || `Navigate to ${room.block}, ${room.floor}. Look for door plate ${room.code}.`,
  };
}

adminRouter.get('/classrooms', ...adminOnly, async (_req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const rooms = await prisma.classroom.findMany({
      orderBy: { code: 'asc' },
    });
    res.json(rooms.map(formatClassroom));
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch classrooms' });
  }
});

adminRouter.post('/classrooms', ...adminOnly, async (req: Request, res: Response) => {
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

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'CLASSROOM_CREATED',
      entity: 'Classroom',
      entityId: room.id,
      details: `Created classroom ${room.name} (${room.code})`,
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

const updateClassroomHandler = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, code, block, floor, capacity, type, imageUrl, amenities, directions, location } = req.body;
    const normalizedType = type ? type.replace(/\s+/g, '_').toUpperCase() : undefined;

    let roomCode = code !== undefined ? code.trim().toUpperCase() : undefined;
    if (roomCode) {
      const conflict = await prisma.classroom.findFirst({
        where: { code: roomCode, id: { not: id } },
      });
      if (conflict) {
        return res.status(409).json({ error: `Room code "${roomCode}" is already in use by classroom "${conflict.name}".` });
      }
    }

    const room = await prisma.classroom.update({
      where: { id },
      data: {
        ...(name && { name: name.trim() }),
        ...(roomCode && { code: roomCode }),
        ...(block && { block: block.trim() }),
        ...(floor && { floor: floor.trim() }),
        ...(capacity !== undefined && { capacity: parseInt(String(capacity), 10) }),
        ...(normalizedType && { type: normalizedType }),
        ...(imageUrl && { imageUrl }),
        ...(location && { location }),
        ...(amenities && { amenities: typeof amenities === 'string' ? amenities : JSON.stringify(amenities) }),
        ...(directions && { directions }),
      },
    });

    res.json(formatClassroom(room));
  } catch (err: any) {
    if (err.code === 'P2002' || (err.message && err.message.includes('Unique constraint'))) {
      const codeVal = req.body.code ? ` "${req.body.code}"` : '';
      return res.status(409).json({ error: `Room code${codeVal} is already in use by another classroom.` });
    }
    res.status(500).json({ error: 'Failed to update classroom. Please verify the input details.' });
  }
};

adminRouter.put('/classrooms/:id', ...adminOnly, updateClassroomHandler);
adminRouter.patch('/classrooms/:id', ...adminOnly, updateClassroomHandler);

adminRouter.delete('/classrooms/:id', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    await prisma.classroom.delete({ where: { id } });
    res.json({ success: true, message: 'Classroom deleted' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete classroom' });
  }
});

// ==========================================
// 4. DEPARTMENTS MANAGEMENT
// ==========================================
adminRouter.get('/departments', ...adminOnly, async (_req: Request, res: Response) => {
  try {
    const depts = await prisma.department.findMany({
      include: { _count: { select: { faculty: true } } },
      orderBy: { name: 'asc' },
    });
    res.json(
      depts.map((d) => ({
        id: d.id,
        name: d.name,
        fullName: d.fullName || d.name,
        code: d.code || d.name.slice(0, 3).toUpperCase(),
        professorsCount: d._count.faculty,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch departments' });
  }
});

adminRouter.post('/departments', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const { name, fullName, code } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ error: 'Department name required' });

    const deptName = name.trim();
    const existing = await prisma.department.findUnique({ where: { name: deptName } });
    if (existing) {
      return res.status(409).json({ error: `Department "${deptName}" already exists.` });
    }

    const dept = await prisma.department.create({
      data: {
        name: deptName,
        fullName: (fullName || deptName).trim(),
        code: (code || deptName.slice(0, 3)).trim().toUpperCase(),
      },
    });

    res.status(201).json(dept);
  } catch (err: any) {
    if (err.code === 'P2002' || (err.message && err.message.includes('Unique constraint'))) {
      return res.status(409).json({ error: `A department with this name already exists.` });
    }
    res.status(500).json({ error: 'Failed to create department. Please verify the input.' });
  }
});

const updateDepartmentHandler = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, fullName, code } = req.body;
    const dept = await prisma.department.update({
      where: { id },
      data: {
        ...(name && { name }),
        ...(fullName && { fullName }),
        ...(code && { code }),
      },
    });
    res.json(dept);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update department' });
  }
};

adminRouter.put('/departments/:id', ...adminOnly, updateDepartmentHandler);
adminRouter.patch('/departments/:id', ...adminOnly, updateDepartmentHandler);

adminRouter.delete('/departments/:id', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    await prisma.department.delete({ where: { id } });
    res.json({ success: true, message: 'Department removed' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to delete department' });
  }
});

// ==========================================
// 5. MASTER REQUESTS OVERSIGHT
// ==========================================
adminRouter.get('/requests', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const { professorId, studentId, status } = req.query as { professorId?: string; studentId?: string; status?: string };
    const where: any = {};
    if (professorId) where.professorId = professorId;
    if (studentId) where.studentId = studentId;
    if (status && status !== 'all') where.status = status.toUpperCase();

    const requests = await prisma.meetingRequest.findMany({
      where,
      include: {
        student: { include: { studentProfile: true } },
        professor: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json(
      requests.map((r) => ({
        id: r.id,
        studentId: r.studentId,
        studentName: r.student.name,
        studentRoll: r.student.studentProfile?.rollNo,
        professorId: r.professorId,
        professorName: r.professor.name,
        date: r.date,
        timeSlot: r.timeSlot,
        reason: r.reason,
        type: r.meetingType,
        status: r.status.toLowerCase(),
        professorRemark: r.professorRemark,
        createdAt: r.createdAt,
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch admin requests' });
  }
});

adminRouter.patch('/requests/:id/override-cancel', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { reason } = req.body;
    const updated = await prisma.meetingRequest.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        professorRemark: `Admin Override: ${reason || 'Cancelled by Academic Administration'}`,
      },
      include: { student: true, professor: true },
    });

    await createNotification({
      userId: updated.studentId,
      type: 'REQUEST',
      title: 'Meeting Cancelled by Admin',
      message: `Your consultation request #${updated.id} was cancelled by administrator: ${reason || 'Administrative reschedule'}`,
      link: '/requests',
    });

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'ADMIN_REQUEST_OVERRIDE_CANCEL',
      entity: 'MeetingRequest',
      entityId: updated.id,
      details: `Admin cancelled request #${updated.id}: ${reason}`,
    });

    res.json({ success: true, request: updated });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to override-cancel request' });
  }
});

// ==========================================
// 6. MASTER TIMETABLE EDITOR
// ==========================================
adminRouter.get('/timetables/:userId', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string;
    const entries = await prisma.timetableEntry.findMany({
      where: { ownerId: userId },
      orderBy: [{ day: 'asc' }, { periodIndex: 'asc' }],
    });
    res.json({ userId, timeSlots: TIME_SLOTS, entries });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch timetable' });
  }
});

adminRouter.put('/timetables/:userId', ...adminOnly, async (req: Request, res: Response) => {
  try {
    const userId = req.params.userId as string;
    const { entries } = req.body;
    if (!Array.isArray(entries)) return res.status(400).json({ error: 'entries array required' });

    await prisma.timetableEntry.deleteMany({ where: { ownerId: userId } });
    const created = [];
    for (const e of entries) {
      const dayNum = typeof e.day === 'string' ? DAYS_OF_WEEK.indexOf(e.day) : (e.day ?? 0);
      const pIdx = parseInt(String(e.periodIndex || 0), 10);
      const item = await prisma.timetableEntry.create({
        data: {
          ownerId: userId,
          day: dayNum >= 0 ? dayNum : 0,
          dayName: getDayName(dayNum >= 0 ? dayNum : 0),
          periodIndex: pIdx,
          timeSlot: TIME_SLOTS[pIdx] || '8:00-8:50',
          subject: e.subject || 'Class',
          roomId: e.roomId || null,
          roomName: e.roomName || null,
          professorName: e.professorName || null,
          color: e.color || '#640000',
        },
      });
      created.push(item);
    }

    await logAudit({
      actorId: req.user?.id || 'usr_admin_demo',
      actorName: req.user?.name || 'Administrator',
      actorRole: 'ADMIN',
      action: 'ADMIN_TIMETABLE_UPDATE',
      entity: 'Timetable',
      entityId: userId,
      details: `Admin replaced timetable for user ${userId} with ${created.length} entries`,
    });

    res.json({ success: true, count: created.length, entries: created });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to update user timetable' });
  }
});

// ==========================================
// 7. AUDIT LOGS
// ==========================================
adminRouter.get('/audit-logs', ...adminOnly, async (_req: Request, res: Response) => {
  try {
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json(logs);
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to fetch audit logs' });
  }
});

// Reset System / Re-seed Store
adminRouter.post('/system/reset', ...adminOnly, async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, message: 'Database reset and seeded state preserved.' });
  } catch (err: any) {
    res.status(500).json({ error: 'Failed to reset system' });
  }
});
