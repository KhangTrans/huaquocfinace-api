const prisma = require('../config/prisma');

const userModel = {
  findByUsernameWithEmployee(username) {
    return prisma.user.findUnique({
      where: { username },
      include: { employee: true },
    });
  },

  findByIdWithEmployee(id) {
    return prisma.user.findUnique({
      where: { id },
      include: { employee: true },
    });
  },

  findFirstManager() {
    return prisma.user.findFirst({ where: { role: 'MANAGER' } });
  },

  createManager({ username, passwordHash }) {
    return prisma.user.create({
      data: {
        username,
        passwordHash,
        role: 'MANAGER',
        isActive: true,
      },
    });
  },

  createEmployeeAccount({ username, passwordHash, role = 'EMPLOYEE', employeeData }) {
    return prisma.user.create({
      data: {
        username,
        passwordHash,
        role: role === 'LIVE_STAFF' ? 'LIVE_STAFF' : 'EMPLOYEE',
        isActive: true,
        employee: { create: employeeData },
      },
      include: { employee: true },
    });
  },

  updatePassword(id, passwordHash) {
    return prisma.user.update({
      where: { id },
      data: { passwordHash },
    });
  },
};

module.exports = userModel;
