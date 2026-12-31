const express = require('express');
const payoutController = require('../controllers/payout.controller');
const { requireAuth, requireManager } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/preview', requireAuth, requireManager, payoutController.preview);
router.post('/', requireAuth, requireManager, payoutController.create);
router.get('/', requireAuth, payoutController.list);

module.exports = router;
