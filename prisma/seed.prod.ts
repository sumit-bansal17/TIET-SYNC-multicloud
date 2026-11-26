import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🔒 Running TIET-Sync Production Seed (seed:prod)...');

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@tietsync.internal').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'ChangeMeProd2026!';
  const adminName = process.env.ADMIN_NAME || 'System Administrator';

  const passwordHash = bcrypt.hashSync(adminPassword, 12);

  // 1. Create or update root Administrator
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      role: 'ADMIN',
      status: 'ACTIVE',
      passwordHash,
      name: adminName,
    },
    create: {
      email: adminEmail,
      name: adminName,
      passwordHash,
      role: 'ADMIN',
      status: 'ACTIVE',
      avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&auto=format&fit=crop&q=80',
    },
  });

  console.log(`✓ Initialized root Administrator: ${admin.email} (ID: ${admin.id})`);

  // 2. Ensure basic academic departments exist
  const coreDepartments = [
    { name: 'CSED', fullName: 'Computer Science and Engineering Department', code: 'CSE' },
    { name: 'ECED', fullName: 'Electronics and Communication Engineering Department', code: 'ECE' },
    { name: 'MED', fullName: 'Mechanical Engineering Department', code: 'ME' },
    { name: 'EED', fullName: 'Electrical and Instrumentation Engineering Department', code: 'EIE' },
    { name: 'CED', fullName: 'Civil Engineering Department', code: 'CE' },
    { name: 'CHED', fullName: 'Chemical Engineering Department', code: 'CHE' },
    { name: 'BIOT', fullName: 'Biotechnology Department', code: 'BT' },
    { name: 'MATH', fullName: 'School of Mathematics', code: 'MTH' },
    { name: 'PHYS', fullName: 'School of Physics and Materials Science', code: 'SPMS' },
    { name: 'CHEMS', fullName: 'School of Chemistry and Biochemistry', code: 'SCBC' },
  ];

  for (const dept of coreDepartments) {
    await prisma.department.upsert({
      where: { name: dept.name },
      update: { fullName: dept.fullName, code: dept.code },
      create: dept,
    });
  }
  console.log(`✓ Seeded ${coreDepartments.length} foundational academic departments.`);

  // 3. Log Audit
  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      actorName: admin.name,
      actorRole: 'ADMIN',
      action: 'SYSTEM_INITIALIZED',
      entity: 'System',
      entityId: admin.id,
      details: JSON.stringify({
        message: 'Production database initialized with root administrator and academic departments.',
        seededAt: new Date().toISOString(),
      }),
    },
  });

  console.log('✅ Production initialization seed completed safely. Zero demo accounts created.');
}

main()
  .catch((e) => {
    console.error('❌ Production seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
