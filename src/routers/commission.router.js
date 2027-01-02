const express = require('express');
const commissionController = require('../controllers/commission.controller');
const { requireAuth, requireManager, disallowLiveStaff } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', requireAuth, disallowLiveStaff, commissionController.list);
router.post('/', requireAuth, requireManager, commissionController.create);
router.delete('/:id', requireAuth, requireManager, commissionController.remove);

module.exports = router;
