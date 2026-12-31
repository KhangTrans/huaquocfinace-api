const caseNoteService = require('../services/caseNote.service');

const caseNoteController = {
  async list(req, res, next) {
    try {
      const result = await caseNoteService.listCaseNotes(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async create(req, res, next) {
    try {
      const result = await caseNoteService.createCaseNote(req.user.employee, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async update(req, res, next) {
    try {
      const result = await caseNoteService.updateCaseNote(req.user, req.params.id, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async remove(req, res, next) {
    try {
      const result = await caseNoteService.deleteCaseNote(req.user, req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = caseNoteController;
