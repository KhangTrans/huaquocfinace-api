const authService = require('../services/auth.service');

const authController = {
  async login(req, res, next) {
    try {
      const result = await authService.login(req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  me(req, res) {
    res.json(authService.getProfile(req.user));
  },

  async changePassword(req, res, next) {
    try {
      const result = await authService.changePassword(req.user, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async updateBankInfo(req, res, next) {
    try {
      const result = await authService.updateBankInfo(req.user.employee, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },

  async updateAvatar(req, res, next) {
    try {
      const result = await authService.updateAvatar(req.user.employee, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
};

module.exports = authController;
