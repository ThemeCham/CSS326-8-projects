const crypto = require('crypto');

function getSecret() {
  const secret = process.env.AUTH_TOKEN_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('AUTH_TOKEN_SECRET must be set to a random value of at least 32 characters.');
  }
  return secret;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(user) {
  const payload = encode({
    id: user.user_id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60
  });
  const signature = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  try {
    const expected = crypto.createHmac('sha256', getSecret()).update(parts[0]).digest();
    const received = Buffer.from(parts[1], 'base64url');
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;

    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!payload.id || !['student', 'teacher', 'admin'].includes(payload.role)) return null;
    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) return null;
    return { id: payload.id, role: payload.role };
  } catch (_err) {
    return null;
  }
}

module.exports = { signToken, verifyToken };
