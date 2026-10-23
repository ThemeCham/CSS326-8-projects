// routes/tasks.routes.js
const router = require('express').Router();
const c = require('../controllers/tasks.controller');

router.get('/:id', c.getOne);

module.exports = router;
