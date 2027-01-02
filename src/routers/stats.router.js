const express = require('express');
const statsController = require('../controllers/stats.controller');
const { requireAuth, disallowLiveStaff } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/salary', requireAuth, disallowLiveStaff, statsController.getSalary);
router.get('/export-excel', requireAuth, disallowLiveStaff, statsController.exportExcel);

module.exports = router;
