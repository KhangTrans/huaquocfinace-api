const express = require('express');
const employeeController = require('../controllers/employee.controller');
const { requireAuth, requireManager } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', requireAuth, requireManager, employeeController.list);
router.get('/:id', requireAuth, requireManager, employeeController.getDetail);
router.post('/', requireAuth, requireManager, employeeController.create);
router.patch('/:id', requireAuth, requireManager, employeeController.update);

module.exports = router;
