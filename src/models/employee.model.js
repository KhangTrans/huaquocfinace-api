const prisma = require('../config/prisma');

const employeeModel = {
  findAllWithUnpaidData() {
    return prisma.employee.findMany({
      include: {
        user: { select: { id: true, username: true, role: true, isActive: true, createdAt: true } },
        attendanceSessions: {
          where: { OR: [{ status: 'OPEN' }, { payoutId: null, status: { not: 'OPEN' } }] },
          select: {
            id: true,
            status: true,
            durationMinutes: true,
            earnedAmount: true,
            checkInAt: true,
          },
        },
        commissions: {
          where: { payoutId: null, status: 'APPROVED' },
          select: { id: true, amount: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  },

  findById(id, select) {
    return prisma.employee.findUnique({
      where: { id },
      ...(select ? { select } : {}),
    });
  },

  findByIdWithUser(id) {
    return prisma.employee.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, role: true, isActive: true, createdAt: true } },
      },
    });
  },

  updateById(id, data, includeUser = false) {
    return prisma.employee.update({
      where: { id },
      data,
      ...(includeUser ? { include: { user: { select: { username: true, role: true, isActive: true } } } } : {}),
    });
  },
};

module.exports = employeeModel;
