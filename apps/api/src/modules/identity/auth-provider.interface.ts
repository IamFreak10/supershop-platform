export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  displayName: string;
  authProvider: string;
}

export interface AuthSessionContext {
  sessionId: string;
  user: AuthenticatedUser;
}

export interface IssuedAuthTokens {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  refreshExpiresAt: Date;
}

export interface AuthProvider {
  readonly providerName: string;
  register(input: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
  }): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }>;
  login(input: {
    email: string;
    password: string;
  }): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }>;
  refresh(refreshToken: string): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }>;
  logout(accessToken?: string, refreshToken?: string): Promise<void>;
  validateAccessToken(accessToken: string): Promise<AuthSessionContext | null>;
}

export const AUTH_PROVIDER = Symbol('AUTH_PROVIDER');
