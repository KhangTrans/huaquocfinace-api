const prisma = require('../config/prisma');

const caseNoteModel = {
  findById(id) {
    return prisma.caseNote.findUnique({ where: { id } });
  },

  findMany(where, options = {}) {
    return prisma.caseNote.findMany({
      where,
      ...options,
    });
  },

  create(data, include) {
    return prisma.caseNote.create({
      data,
      ...(include ? { include } : {}),
    });
  },

  updateById(id, data, include) {
    return prisma.caseNote.update({
      where: { id },
      data,
      ...(include ? { include } : {}),
    });
  },

  deleteById(id) {
    return prisma.caseNote.delete({ where: { id } });
  },
};

module.exports = caseNoteModel;
