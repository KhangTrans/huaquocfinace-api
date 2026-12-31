const express = require('express');
const caseNoteController = require('../controllers/caseNote.controller');
const { requireAuth, requireEmployee } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', requireAuth, caseNoteController.list);
router.post('/', requireAuth, requireEmployee, caseNoteController.create);
router.patch('/:id', requireAuth, caseNoteController.update);
router.delete('/:id', requireAuth, caseNoteController.remove);

module.exports = router;
