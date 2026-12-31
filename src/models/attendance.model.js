const prisma = require('../config/prisma');

const attendanceModel = {
  findOpenByEmployee(employeeId) {
    return prisma.attendanceSession.findFirst({
      where: { employeeId, status: 'OPEN' },
      orderBy: { checkInAt: 'desc' },
    });
  },

  findById(id) {
    return prisma.attendanceSession.findUnique({ where: { id } });
  },

  findMany(where, options = {}) {
    return prisma.attendanceSession.findMany({
      where,
      ...options,
    });
  },

  count(where) {
    return prisma.attendanceSession.count({ where });
  },

  create(data) {
    return prisma.attendanceSession.create({ data });
  },

  updateById(id, data) {
    return prisma.attendanceSession.update({
      where: { id },
      data,
    });
  },
};

module.exports = attendanceModel;
