const payoutService = require('../services/payout.service');

const payoutController = {
  async preview(req, res, next) {
    try {
      const result = await payoutService.previewPayout(req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async create(req, res, next) {
    try {
      const result = await payoutService.createPayout(req.user, req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },

  async list(req, res, next) {
    try {
      const result = await payoutService.listPayouts(req.user, req.query || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = payoutController;
