// routes/students.routes.js
const router = require('express').Router();
const c = require('../controllers/students.controller');

router.get('/:id/dashboard', c.getDashboard);
router.get('/:id/day-detail', c.getDayDetail);
router.get('/:id/available-classes', c.getAvailableClasses);
router.post('/:id/enrollments', c.enrollClass);
router.delete('/:id/enrollments/:classId', c.dropClass);

module.exports = router;
