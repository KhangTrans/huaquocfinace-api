const attendanceService = require('../services/attendance.service');

const attendanceController = {
  async getCurrent(req, res, next) {
    try {
      const result = await attendanceService.getCurrentSession(req.user.employee);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async checkIn(req, res, next) {
    try {
      const result = await attendanceService.checkIn(req.user.employee, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async checkOut(req, res, next) {
    try {
      const result = await attendanceService.checkOut(req.user.employee, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async list(req, res, next) {
    try {
      const result = await attendanceService.listSessions(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async adjust(req, res, next) {
    try {
      const result = await attendanceService.adjustSession(req.params.id, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = attendanceController;
