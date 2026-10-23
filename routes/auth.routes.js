// routes/auth.routes.js
const router = require('express').Router();
const c = require('../controllers/auth.controller');

router.post('/register', c.register);
router.post('/login', c.login);
router.get('/demo-users', c.demoUsers);
router.get('/sync-state', c.syncState);

module.exports = router;
