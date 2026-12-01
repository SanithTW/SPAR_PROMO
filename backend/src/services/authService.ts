import { RoleType } from '@prisma/client';
import { dbStore } from '../data/dbStore.js';
import { comparePassword } from '../utils/hash.js';
import { generateToken, getTokenExpiry } from '../utils/jwt.js';

export async function loginUser(email: string, passwordPlain: string, rememberMe = true) {
  if (!email || !email.trim()) {
    throw new Error('Email is required.');
  }
  if (!passwordPlain || !passwordPlain.trim()) {
    throw new Error('Password is required.');
  }

  const user = await dbStore.findUserByEmail(email.trim());

  // Generic rejection: Do not reveal whether email exists
  if (!user || !user.active) {
    throw new Error('Invalid email or password.');
  }

  const isPasswordValid = await comparePassword(passwordPlain, user.passwordHash);
  if (!isPasswordValid) {
    throw new Error('Invalid email or password.');
  }

  const department = user.departmentId ? await dbStore.findDepartmentById(user.departmentId) : null;

  const tokenPayload = {
    id: user.id,
    email: user.email,
    role: user.role,
    departmentId: user.departmentId || null,
    name: user.name || `${user.firstName} ${user.lastName}`.trim(),
    firstName: user.firstName,
    lastName: user.lastName,
  };

  const token = generateToken(tokenPayload, rememberMe ? undefined : '4h');
  const expiresAt = getTokenExpiry(token).toISOString();

  return {
    token,
    expiresAt,
    user: {
      id: user.id,
      name: user.name || `${user.firstName} ${user.lastName}`.trim(),
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      role: user.role,
      departmentId: user.departmentId,
      department,
      active: user.active,
      inAppAlerts: user.inAppAlerts !== false,
      emailAlerts: user.emailAlerts !== false,
    },
  };
}

export async function getProfile(userId: string) {
  const user = await dbStore.findUserById(userId);

  if (!user || !user.active) {
    throw new Error('User not found or account is deactivated.');
  }

  const department = user.departmentId ? await dbStore.findDepartmentById(user.departmentId) : null;

  return {
    id: user.id,
    name: user.name || `${user.firstName} ${user.lastName}`.trim(),
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    departmentId: user.departmentId,
    department,
    active: user.active,
    inAppAlerts: user.inAppAlerts !== false,
    emailAlerts: user.emailAlerts !== false,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function changePassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = await dbStore.findUserById(userId);
  if (!user || !user.active) {
    throw new Error('User not found or account is deactivated.');
  }

  const valid = await comparePassword(currentPassword, user.passwordHash);
  if (!valid) {
    throw new Error('Current password is incorrect.');
  }

  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }

  await dbStore.setUserPassword(userId, newPassword);
}

export async function requestPasswordReset(email: string, ipAddress?: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  const user = await dbStore.findUserByEmail(cleanEmail);

  await dbStore.logAudit({
    entityType: 'Auth',
    entityId: user?.id,
    action: 'PASSWORD_RESET_REQUESTED',
    performedById: user?.id,
    details: user
      ? `Password reset requested for ${user.email} (${user.role})`
      : `Password reset requested for unknown email ${cleanEmail}`,
    ipAddress,
  });

  if (user && user.active) {
    const admins = (await dbStore.findUsers()).filter((u) => u.role === RoleType.ADMIN && u.active);
    for (const admin of admins) {
      await dbStore.createNotification({
        userId: admin.id,
        type: 'ACTION_REQUIRED',
        title: 'Password Reset Requested',
        message: `${user.name} (${user.email}) requested a password reset from the sign-in page.`,
        linkUrl: '/users-departments',
      });
    }
  }
}
