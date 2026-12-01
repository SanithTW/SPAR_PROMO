import { apiRequest } from './api.js';
import { User } from '../types/index.js';

export interface LoginResponse {
  token: string;
  expiresAt?: string;
  user: User;
}

export interface UserPreferences {
  inAppAlerts: boolean;
  emailAlerts: boolean;
}

export async function loginApi(
  email: string,
  passwordPlain: string,
  rememberMe = true
): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: passwordPlain, rememberMe }),
  });
}

export async function getMeApi(): Promise<User> {
  return apiRequest<User>('/auth/me', {
    method: 'GET',
  });
}

// Session alias
export async function getSessionApi(): Promise<User> {
  return getMeApi();
}

export async function forgotPasswordApi(email: string): Promise<{ requested: boolean }> {
  return apiRequest<{ requested: boolean }>('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function changePasswordApi(
  currentPassword: string,
  newPassword: string
): Promise<{ changed: boolean }> {
  return apiRequest<{ changed: boolean }>('/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function getMyPreferencesApi(): Promise<UserPreferences> {
  return apiRequest<UserPreferences>('/users/me/preferences');
}

export async function updateMyPreferencesApi(prefs: Partial<UserPreferences>): Promise<UserPreferences> {
  return apiRequest<UserPreferences>('/users/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(prefs),
  });
}

export async function logoutApi(): Promise<{ loggedOut: boolean }> {
  try {
    return await apiRequest<{ loggedOut: boolean }>('/auth/logout', {
      method: 'POST',
    });
  } finally {
    localStorage.removeItem('spar_token');
    localStorage.removeItem('spar_user');
  }
}
