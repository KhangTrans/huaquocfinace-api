const express = require('express');
const liveShiftController = require('../controllers/liveShift.controller');
const { requireAuth, requireManager } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', requireAuth, liveShiftController.list);
router.post('/', requireAuth, requireManager, liveShiftController.create);
router.patch('/:id', requireAuth, requireManager, liveShiftController.update);
router.delete('/:id', requireAuth, requireManager, liveShiftController.remove);

module.exports = router;
