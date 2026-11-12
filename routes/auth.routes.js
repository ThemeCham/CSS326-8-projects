// routes/auth.routes.js
const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');

router.post('/login', authController.loginUser);

router.get('/me', (req, res) => {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  res.json({ user: req.session.user });
});

router.post('/logout', (req, res) => {
  if (!req.session) return res.json({ message: 'Logged out.' });
  req.session.destroy((err) => {
    if (err) return res.status(500).json({ error: 'Could not log out.' });
    res.clearCookie('taskhub.sid');
    res.json({ message: 'Logged out.' });
  });
});
router.post('/register', authController.registerUser);

module.exports = router;

