/**
 * src/middleware/requireAuth.js
 * Purpose: JWT Bearer token verification middleware.
 * Reads the Authorization header, verifies the token, and attaches the decoded
 * payload to req.user so downstream handlers know who the caller is.
 *
 * Usage: router.use(requireAuth) or router.get('/path', requireAuth, handler)
 */

'use strict';

const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('[requireAuth] JWT_SECRET environment variable is required but not set.');
}

/**
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function requireAuth(req, res, next) {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header. Expected: Bearer <token>' });
  }

  const token = authHeader.slice(7); // strip 'Bearer '

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded; // { userId, email, role, trial_start, trial_length_days, iat, exp }
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token. Please log in again.' });
  }
}

module.exports = requireAuth;
