/**
 * src/middleware/requireAdmin.js
 * Purpose: Admin role check middleware.
 * Must be used AFTER requireAuth (it reads req.user which requireAuth sets).
 *
 * Being authenticated is NOT sufficient to access admin routes — the user's role
 * must be 'admin'. This is a separate middleware and must NOT be merged into requireAuth,
 * so the distinction between "logged in" and "admin" remains explicit and auditable.
 *
 * Usage: router.post('/admin/cards', requireAuth, requireAdmin, handler)
 */

'use strict';

/**
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required. Your account does not have admin privileges.' });
  }
  next();
}

module.exports = requireAdmin;
