const prisma = require('../config/prisma');

const liveShiftModel = {
  findMany(where, options = {}) {
    return prisma.liveShift.findMany({
      where,
      ...options,
    });
  },

  findById(id) {
    return prisma.liveShift.findUnique({
      where: { id },
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            avatar: true,
            user: { select: { username: true, role: true } },
          },
        },
      },
    });
  },

  create(data) {
    return prisma.liveShift.create({
      data,
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            avatar: true,
            user: { select: { username: true, role: true } },
          },
        },
      },
    });
  },

  updateById(id, data) {
    return prisma.liveShift.update({
      where: { id },
      data,
      include: {
        employee: {
          select: {
            id: true,
            fullName: true,
            avatar: true,
            user: { select: { username: true, role: true } },
          },
        },
      },
    });
  },

  deleteById(id) {
    return prisma.liveShift.delete({
      where: { id },
    });
  },
};

module.exports = liveShiftModel;
