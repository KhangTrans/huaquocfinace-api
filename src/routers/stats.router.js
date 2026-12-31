const express = require('express');
const statsController = require('../controllers/stats.controller');
const { requireAuth } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/salary', requireAuth, statsController.getSalary);
router.get('/export-excel', requireAuth, statsController.exportExcel);

module.exports = router;
