const { verifyToken } = require('./token');
const db = require('../db');

function authenticate(req, res, next) {
  const authorization = req.headers.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : null;
  const user = verifyToken(token);

  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  req.user = user;
  next();
}

function authorizeRole(role) {
  return (req, res, next) => {
    if (!req.user || req.user.role !== role) {
      return res.status(403).json({ error: 'Access denied for this role.' });
    }
    db.withRole(role, next);
  };
}

function requireOwnUser(req, res, next) {
  if (String(req.params.id) !== String(req.user.id)) {
    return res.status(403).json({ error: 'You can only access your own account data.' });
  }
  next();
}

module.exports = { authenticate, authorizeRole, requireOwnUser };
