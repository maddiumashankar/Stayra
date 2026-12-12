import { storage } from './storage';
import { AuthSessionResponse, UserRole } from '@stayra/shared-types';

const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export class ApiClient {
  private static async getAuthHeader(): Promise<Record<string, string>> {
    const token = await storage.getItem('stayra_access_token');
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  static async sendOtp(phoneNumber: string): Promise<{ success: boolean; message: string; debugOtp?: string }> {
    const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+91${phoneNumber}`;
    const res = await fetch(`${API_BASE_URL}/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber: formattedPhone }),
    });

    const json = await res.json();
    if (!res.ok) {
      const errMsg = json.errors?.[0]?.message || json.message || 'Failed to send OTP';
      throw new Error(errMsg);
    }
    return json.data || json;
  }

  static async verifyOtp(
    phoneNumber: string,
    otp: string,
    rolePreference?: UserRole,
  ): Promise<AuthSessionResponse> {
    const formattedPhone = phoneNumber.startsWith('+') ? phoneNumber : `+91${phoneNumber}`;
    const res = await fetch(`${API_BASE_URL}/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phoneNumber: formattedPhone, otp, rolePreference }),
    });

    const json = await res.json();
    if (!res.ok) {
      const errMsg = json.errors?.[0]?.message || json.message || 'Failed to verify OTP';
      throw new Error(errMsg);
    }

    const session: AuthSessionResponse = json.data || json;
    if (session.tokens) {
      await storage.setItem('stayra_access_token', session.tokens.accessToken);
      await storage.setItem('stayra_refresh_token', session.tokens.refreshToken);
    }
    return session;
  }

  static async getMe(): Promise<AuthSessionResponse> {
    const authHeader = await this.getAuthHeader();
    const res = await fetch(`${API_BASE_URL}/auth/me`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...authHeader,
      },
    });

    const json = await res.json();
    if (!res.ok) {
      throw new Error(json.message || 'Unauthorized');
    }
    return json.data || json;
  }

  static async logout(): Promise<void> {
    await storage.removeItem('stayra_access_token');
    await storage.removeItem('stayra_refresh_token');
  }
}
