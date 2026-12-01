import { Request, Response, NextFunction } from 'express';
import * as authService from '../services/authService.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { AuthenticatedRequest } from '../types/index.js';
import { dbStore } from '../data/dbStore.js';
import { getTokenExpiry, hashToken } from '../utils/jwt.js';

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password, rememberMe } = req.body;

    if (!email || typeof email !== 'string' || !email.trim()) {
      return sendError(res, 'Email is required.', 400);
    }

    if (!password || typeof password !== 'string' || !password.trim()) {
      return sendError(res, 'Password is required.', 400);
    }

    const result = await authService.loginUser(email, password, rememberMe !== false);

    // Audit login
    await dbStore.logAudit({
      entityType: 'Auth',
      entityId: result.user.id,
      action: 'USER_LOGIN',
      performedById: result.user.id,
      details: `User ${result.user.email} (${result.user.role}) logged in successfully`,
      ipAddress: req.ip,
    });

    return sendSuccess(res, result, 'Login successful');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Invalid email or password.';
    return sendError(res, message, 401);
  }
}

export async function getMe(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendError(res, 'Unauthorized', 401);
    }

    const profile = await authService.getProfile(req.user.id);
    return sendSuccess(res, profile, 'Authenticated user profile');
  } catch (err) {
    next(err);
  }
}

export async function logout(req: AuthenticatedRequest, res: Response) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    if (token) {
      await dbStore.revokeToken(hashToken(token), getTokenExpiry(token));
    }
  }

  if (req.user) {
    await dbStore.logAudit({
      entityType: 'Auth',
      entityId: req.user.id,
      action: 'USER_LOGOUT',
      performedById: req.user.id,
      details: `User ${req.user.email} logged out`,
      ipAddress: req.ip,
    });
  }
  return sendSuccess(res, { loggedOut: true }, 'Successfully logged out');
}

export async function changePassword(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) {
      return sendError(res, 'Unauthorized', 401);
    }

    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || typeof currentPassword !== 'string') {
      return sendError(res, 'Current password is required.', 400);
    }
    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return sendError(res, 'New password must be at least 6 characters long.', 400);
    }

    await authService.changePassword(req.user.id, currentPassword, newPassword);

    await dbStore.logAudit({
      entityType: 'Auth',
      entityId: req.user.id,
      action: 'PASSWORD_CHANGED',
      performedById: req.user.id,
      details: `User ${req.user.email} changed their password`,
      ipAddress: req.ip,
    });

    return sendSuccess(res, { changed: true }, 'Password updated successfully');
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to change password.';
    return sendError(res, message, 400);
  }
}

export async function forgotPassword(req: Request, res: Response, next: NextFunction) {
  try {
    const { email } = req.body || {};
    if (!email || typeof email !== 'string' || !email.trim()) {
      return sendError(res, 'Work email is required.', 400);
    }

    await authService.requestPasswordReset(email, req.ip);

    return sendSuccess(
      res,
      { requested: true },
      'If an active account matches that email, your System Administrator has been notified to assist with a password reset.'
    );
  } catch (err) {
    next(err);
  }
}
