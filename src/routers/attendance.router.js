const express = require('express');
const attendanceController = require('../controllers/attendance.controller');
const {
  requireAuth,
  requireManager,
  requireEmployee,
} = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/current', requireAuth, requireEmployee, attendanceController.getCurrent);
router.post('/check-in', requireAuth, requireEmployee, attendanceController.checkIn);
router.post('/check-out', requireAuth, requireEmployee, attendanceController.checkOut);
router.get('/', requireAuth, attendanceController.list);
router.patch('/:id', requireAuth, requireManager, attendanceController.adjust);

module.exports = router;
