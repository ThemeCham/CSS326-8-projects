// routes/teachers.routes.js
const express = require('express');
const router = express.Router();
const teacherController = require('../controllers/teacher.controller');

router.get('/:id/dashboard', teacherController.getTeacherDashboard);
router.get('/:id/classes/:class_id/roster', teacherController.getClassRoster);
router.post('/:id/tasks', teacherController.createTask);
router.put('/:id/tasks/:task_id', teacherController.updateTask);
router.delete('/:id/tasks/:task_id', teacherController.deleteTask);

module.exports = router;