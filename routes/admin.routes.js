// routes/admin.routes.js
const router = require('express').Router();
const c = require('../controllers/admin.controller');

router.get('/overview', c.getOverview);
router.post('/courses', c.createCourse);
router.post('/classes', c.createClass);
router.put('/classes/:classId', c.updateClass);
router.delete('/classes/:classId', c.deleteClass);

module.exports = router;
