const commissionService = require('../services/commission.service');

const commissionController = {
  async list(req, res, next) {
    try {
      const result = await commissionService.listCommissions(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async create(req, res, next) {
    try {
      const result = await commissionService.createCommission(req.user, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async remove(req, res, next) {
    try {
      const result = await commissionService.deleteCommission(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = commissionController;
