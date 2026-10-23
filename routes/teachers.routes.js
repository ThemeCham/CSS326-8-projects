// routes/teachers.routes.js
const router = require('express').Router();
const c = require('../controllers/teachers.controller');

router.get('/:id/dashboard', c.getDashboard);
router.get('/:id/classes/:classId/roster', c.getClassRoster);
router.post('/:id/tasks', c.createTask);
router.put('/:id/tasks/:taskId', c.updateTask);
router.delete('/:id/tasks/:taskId', c.deleteTask);
router.put('/:id/schedules/:scheduleId', c.updateSchedule);

module.exports = router;
