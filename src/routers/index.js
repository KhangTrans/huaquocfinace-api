const express = require('express');
const authRouter = require('./auth.router');
const employeeRouter = require('./employee.router');
const attendanceRouter = require('./attendance.router');
const commissionRouter = require('./commission.router');
const payoutRouter = require('./payout.router');
const statsRouter = require('./stats.router');
const caseNoteRouter = require('./caseNote.router');
const notificationRouter = require('./notification.router');
const liveShiftRouter = require('./liveShift.router');

const router = express.Router();

// Public health check — không cần middleware đăng nhập
router.get('/health', (req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

router.use('/auth', authRouter);
router.use('/employees', employeeRouter);
router.use('/attendance', attendanceRouter);
router.use('/commissions', commissionRouter);
router.use('/payouts', payoutRouter);
router.use('/stats', statsRouter);
router.use('/case-notes', caseNoteRouter);
router.use('/notifications', notificationRouter);
router.use('/live-shifts', liveShiftRouter);

module.exports = router;
