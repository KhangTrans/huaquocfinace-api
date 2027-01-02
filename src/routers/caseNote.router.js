const express = require('express');
const caseNoteController = require('../controllers/caseNote.controller');
const { requireAuth, requireEmployee, disallowLiveStaff } = require('../middlewares/auth.middleware');

const router = express.Router();

router.get('/', requireAuth, disallowLiveStaff, caseNoteController.list);
router.post('/', requireAuth, requireEmployee, disallowLiveStaff, caseNoteController.create);
router.patch('/:id', requireAuth, disallowLiveStaff, caseNoteController.update);
router.delete('/:id', requireAuth, disallowLiveStaff, caseNoteController.remove);

module.exports = router;
