import type { Request, Response } from 'express';

export const ACCESS_COOKIE_NAME = 'supershop_access';
export const REFRESH_COOKIE_NAME = 'supershop_refresh';

export function parseCookies(headerValue: string | undefined): Record<string, string> {
  if (!headerValue) {
    return {};
  }
  const cookies: Record<string, string> = {};
  for (const part of headerValue.split(';')) {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }
    const key = part.slice(0, separatorIndex).trim();
    const rawValue = part.slice(separatorIndex + 1).trim();
    if (key.length > 0 && rawValue.length > 0) {
      cookies[key] = decodeURIComponent(rawValue);
    }
  }
  return cookies;
}

export function extractBearerToken(request: Request): string | undefined {
  const authHeader = request.header('authorization');
  if (!authHeader) {
    return undefined;
  }
  const [scheme, token] = authHeader.trim().split(/\s+/);
  if (scheme?.toLowerCase() !== 'bearer' || !token) {
    return undefined;
  }
  return token;
}

export function setAuthCookies(
  response: Response,
  tokens: {
    accessToken: string;
    refreshToken: string;
    accessExpiresAt: Date;
    refreshExpiresAt: Date;
  },
  secure: boolean,
): void {
  const baseOptions = {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
  };
  response.cookie(ACCESS_COOKIE_NAME, tokens.accessToken, {
    ...baseOptions,
    expires: tokens.accessExpiresAt,
  });
  response.cookie(REFRESH_COOKIE_NAME, tokens.refreshToken, {
    ...baseOptions,
    expires: tokens.refreshExpiresAt,
  });
}

export function clearAuthCookies(response: Response, secure: boolean): void {
  const baseOptions = {
    httpOnly: true,
    secure,
    sameSite: 'lax' as const,
    path: '/',
  };
  response.clearCookie(ACCESS_COOKIE_NAME, baseOptions);
  response.clearCookie(REFRESH_COOKIE_NAME, baseOptions);
}
