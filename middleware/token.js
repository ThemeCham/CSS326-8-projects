function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signToken(user) {
  return encode({
    id: user.user_id,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + 8 * 60 * 60
  });
}

function verifyToken(token) {
  if (typeof token !== 'string') return null;

  try {
    const payload = JSON.parse(
      Buffer.from(token, 'base64url').toString('utf8')
    );

    if (!payload.id || !['student', 'teacher', 'admin'].includes(payload.role)) {
      return null;
    }

    if (!payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return { id: payload.id, role: payload.role };
  } catch (_err) {
    return null;
  }
}

module.exports = { signToken, verifyToken };