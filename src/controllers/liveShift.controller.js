const liveShiftService = require('../services/liveShift.service');

const liveShiftController = {
  async list(req, res, next) {
    try {
      const result = await liveShiftService.listShifts(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async create(req, res, next) {
    try {
      const result = await liveShiftService.createShift(req.user, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async update(req, res, next) {
    try {
      const result = await liveShiftService.updateShift(req.params.id, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async remove(req, res, next) {
    try {
      const result = await liveShiftService.deleteShift(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = liveShiftController;
