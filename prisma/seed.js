require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const managerPassword = await bcrypt.hash('admin123', 10);
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      username: 'admin',
      passwordHash: managerPassword,
      role: 'MANAGER',
      isActive: true,
    },
  });

  const empPassword = await bcrypt.hash('123456', 10);
  const existingEmpUser = await prisma.user.findUnique({ where: { username: 'nv01' } });
  if (!existingEmpUser) {
    await prisma.user.create({
      data: {
        username: 'nv01',
        passwordHash: empPassword,
        role: 'EMPLOYEE',
        isActive: true,
        employee: {
          create: {
            fullName: 'Nguyễn Văn A',
            phone: '0901234567',
            hourlyRate: 50000,
            defaultPayoutCycle: 'MONTHLY',
          },
        },
      },
    });
  }

  console.log('Seed xong! Tài khoản mẫu:');
  console.log(' - Quản lý:   admin / admin123');
  console.log(' - Nhân viên: nv01 / 123456');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
