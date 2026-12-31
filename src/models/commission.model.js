const prisma = require('../config/prisma');

const commissionModel = {
  findById(id) {
    return prisma.commission.findUnique({ where: { id } });
  },

  findMany(where, options = {}) {
    return prisma.commission.findMany({
      where,
      ...options,
    });
  },

  create(data, include) {
    return prisma.commission.create({
      data,
      ...(include ? { include } : {}),
    });
  },

  deleteById(id) {
    return prisma.commission.delete({ where: { id } });
  },
};

module.exports = commissionModel;
