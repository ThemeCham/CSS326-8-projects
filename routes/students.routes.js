// routes/students.routes.js
const express = require('express');
const router = express.Router();
const studentController = require('../controllers/student.controller');

// GET /students/:id/dashboard
router.get('/:id/dashboard', studentController.getStudentDashboard);

// POST /students/:id/tasks/:taskId/toggle-complete
router.post('/:id/tasks/:taskId/toggle-complete', studentController.toggleTaskCompletion);

module.exports = router;