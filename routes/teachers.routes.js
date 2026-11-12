const express = require('express');
const router = express.Router();
const { authenticate, authorizeRole, requireOwnUser } = require('../middleware/role-auth');

router.use(authenticate, authorizeRole('teacher'));
router.use('/:id', requireOwnUser);
const teacherController = require('../controllers/teacher.controller');

router.get('/:id/dashboard', teacherController.getTeacherDashboard);
router.get('/:id/classes/:class_id/roster', teacherController.getClassRoster);
router.post('/:id/tasks', teacherController.createTask);
router.put('/:id/tasks/:task_id', teacherController.updateTask);
router.delete('/:id/tasks/:task_id', teacherController.deleteTask);
router.put('/:id/schedules/:class_id', teacherController.updateSchedule);

module.exports = router;