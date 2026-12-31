const express = require('express');
const authController = require('../controllers/auth.controller');
const { requireAuth, requireEmployee } = require('../middlewares/auth.middleware');

const router = express.Router();

// Public — không cần middleware đăng nhập
router.post('/login', authController.login);

// Cần đăng nhập
router.get('/me', requireAuth, authController.me);
router.post('/change-password', requireAuth, authController.changePassword);

// Cần đăng nhập + tài khoản nhân viên
router.patch('/bank-info', requireAuth, requireEmployee, authController.updateBankInfo);
router.patch('/avatar', requireAuth, requireEmployee, authController.updateAvatar);

module.exports = router;
