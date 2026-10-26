// routes/admin.routes.js
const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');

// Weekly ongoing class list
router.get('/weekly-schedule', adminController.getWeeklySchedule);

// Target search endpoint (student, teacher, class)
router.get('/search', adminController.searchEntities);

module.exports = router;