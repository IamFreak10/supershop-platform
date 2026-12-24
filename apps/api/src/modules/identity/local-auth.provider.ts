import { Inject, Injectable } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import {
  and,
  authSessions,
  eq,
  gt,
  isNull,
  or,
  users,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { APP_ENV } from '../config/config.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type {
  AuthProvider,
  AuthSessionContext,
  AuthenticatedUser,
  IssuedAuthTokens,
} from './auth-provider.interface';
import { generateOpaqueToken, hashPassword, hashToken, verifyPassword } from './password.util';

@Injectable()
export class LocalAuthProvider implements AuthProvider {
  readonly providerName = 'local';

  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
  }): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const normalizedEmail = input.email.toLowerCase();
    const [existing] = await this.dbConn.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail));
    if (existing) {
      throw DomainError.conflict('An account with this email already exists.');
    }

    const passwordHash = await hashPassword(input.password);
    const result = await this.dbConn.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          email: normalizedEmail,
          phone: input.phone ?? null,
          displayName: input.displayName,
          passwordHash,
          authProvider: this.providerName,
          isActive: true,
        })
        .returning({
          id: users.id,
          email: users.email,
          phone: users.phone,
          displayName: users.displayName,
          authProvider: users.authProvider,
        });
      if (!created) {
        throw new Error('Failed to insert user.');
      }

      const tokens = this.createTokenPair();
      await tx.insert(authSessions).values({
        userId: created.id,
        accessTokenHash: hashToken(tokens.accessToken),
        refreshTokenHash: hashToken(tokens.refreshToken),
        accessExpiresAt: tokens.accessExpiresAt,
        refreshExpiresAt: tokens.refreshExpiresAt,
      });

      return { user: created, tokens };
    });

    return result;
  }

  async login(input: {
    email: string;
    password: string;
  }): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const normalizedEmail = input.email.toLowerCase();
    const [found] = await this.dbConn.db
      .select({
        id: users.id,
        email: users.email,
        phone: users.phone,
        displayName: users.displayName,
        authProvider: users.authProvider,
        passwordHash: users.passwordHash,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail));

    const validPassword = found ? await verifyPassword(input.password, found.passwordHash) : false;
    if (!found || !found.isActive || !validPassword) {
      throw DomainError.unauthorized('Invalid email or password.');
    }

    const tokens = this.createTokenPair();
    await this.dbConn.db.insert(authSessions).values({
      userId: found.id,
      accessTokenHash: hashToken(tokens.accessToken),
      refreshTokenHash: hashToken(tokens.refreshToken),
      accessExpiresAt: tokens.accessExpiresAt,
      refreshExpiresAt: tokens.refreshExpiresAt,
    });

    return {
      user: {
        id: found.id,
        email: found.email,
        phone: found.phone,
        displayName: found.displayName,
        authProvider: found.authProvider,
      },
      tokens,
    };
  }

  async refresh(
    refreshToken: string,
  ): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const now = new Date();
    const refreshHash = hashToken(refreshToken);

    return this.dbConn.db.transaction(async (tx) => {
      const [session] = await tx
        .select({
          sessionId: authSessions.id,
          userId: users.id,
          email: users.email,
          phone: users.phone,
          displayName: users.displayName,
          authProvider: users.authProvider,
          isActive: users.isActive,
        })
        .from(authSessions)
        .innerJoin(users, eq(authSessions.userId, users.id))
        .where(
          and(
            eq(authSessions.refreshTokenHash, refreshHash),
            isNull(authSessions.revokedAt),
            gt(authSessions.refreshExpiresAt, now),
          ),
        );

      if (!session || !session.isActive) {
        throw DomainError.unauthorized('Invalid or expired refresh token.');
      }

      const tokens = this.createTokenPair();
      await tx
        .update(authSessions)
        .set({
          accessTokenHash: hashToken(tokens.accessToken),
          refreshTokenHash: hashToken(tokens.refreshToken),
          accessExpiresAt: tokens.accessExpiresAt,
          refreshExpiresAt: tokens.refreshExpiresAt,
          updatedAt: now,
        })
        .where(eq(authSessions.id, session.sessionId));

      return {
        user: {
          id: session.userId,
          email: session.email,
          phone: session.phone,
          displayName: session.displayName,
          authProvider: session.authProvider,
        },
        tokens,
      };
    });
  }

  async logout(accessToken?: string, refreshToken?: string): Promise<void> {
    const conditions = [];
    if (accessToken) {
      conditions.push(eq(authSessions.accessTokenHash, hashToken(accessToken)));
    }
    if (refreshToken) {
      conditions.push(eq(authSessions.refreshTokenHash, hashToken(refreshToken)));
    }
    if (conditions.length === 0) {
      return;
    }

    await this.dbConn.db
      .update(authSessions)
      .set({ revokedAt: new Date(), updatedAt: new Date() })
      .where(and(isNull(authSessions.revokedAt), or(...conditions)));
  }

  async validateAccessToken(accessToken: string): Promise<AuthSessionContext | null> {
    const now = new Date();
    const accessHash = hashToken(accessToken);

    const [row] = await this.dbConn.db
      .select({
        sessionId: authSessions.id,
        userId: users.id,
        email: users.email,
        phone: users.phone,
        displayName: users.displayName,
        authProvider: users.authProvider,
        isActive: users.isActive,
      })
      .from(authSessions)
      .innerJoin(users, eq(authSessions.userId, users.id))
      .where(
        and(
          eq(authSessions.accessTokenHash, accessHash),
          isNull(authSessions.revokedAt),
          gt(authSessions.accessExpiresAt, now),
        ),
      );

    if (!row || !row.isActive) {
      return null;
    }

    return {
      sessionId: row.sessionId,
      user: {
        id: row.userId,
        email: row.email,
        phone: row.phone,
        displayName: row.displayName,
        authProvider: row.authProvider,
      },
    };
  }

  private createTokenPair(): IssuedAuthTokens {
    const nowMs = Date.now();
    const accessExpiresAt = new Date(nowMs + this.env.SESSION_TTL_HOURS * 3_600_000);
    const refreshExpiresAt = new Date(nowMs + this.env.REFRESH_TTL_DAYS * 86_400_000);
    return {
      accessToken: generateOpaqueToken(),
      refreshToken: generateOpaqueToken(),
      accessExpiresAt,
      refreshExpiresAt,
    };
  }
}
