const express = require('express');
const notificationController = require('../controllers/notification.controller');
const {
  requireAuth,
  requireAuthQueryOrHeader,
  requireManager,
} = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/recent', requireAuth, requireManager, notificationController.getRecent);
router.get('/stream', requireAuthQueryOrHeader, requireManager, notificationController.stream);

module.exports = router;
