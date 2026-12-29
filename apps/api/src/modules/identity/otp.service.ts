import { Inject, Injectable } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import type { SendOtpRequest, VerifyOtpRequest } from '@supershop/contracts';
import {
  and,
  authSessions,
  desc,
  eq,
  isNull,
  phoneOtpChallenges,
  sql,
  users,
  type DatabaseConnection,
} from '@supershop/database';
import { DomainError } from '../../common/errors/domain-error';
import { APP_ENV } from '../config/config.module';
import { DATABASE_CONNECTION } from '../database/database.module';
import type { AuthenticatedUser, IssuedAuthTokens } from './auth-provider.interface';
import { generateOtpCode, generateOtpSalt, hashOtpCode, verifyOtpCode } from './otp.util';
import { generateOpaqueToken, hashToken } from './password.util';

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;

export interface OtpSender {
  readonly providerName: string;
  sendOtp(phone: string, code: string): Promise<void>;
}

export const OTP_SENDER = Symbol('OTP_SENDER');

/**
 * Local/test SMS adapter that does not log phone numbers or verification codes.
 * Bind an SMS gateway implementation on OTP_SENDER in production deployments.
 */
@Injectable()
export class NoopOtpSender implements OtpSender {
  readonly providerName = 'noop';

  async sendOtp(_phone: string, _code: string): Promise<void> {
    // Intentionally a no-op outside production.
  }
}

type VerifyOtpTxResult =
  | { ok: true; user: AuthenticatedUser; tokens: IssuedAuthTokens }
  | { ok: false; error: DomainError };

@Injectable()
export class OtpService {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
    @Inject(OTP_SENDER) private readonly otpSender: OtpSender,
  ) {}

  async sendOtp(input: SendOtpRequest): Promise<{
    sent: true;
    expiresAt: Date;
    devCode?: string;
  }> {
    if (this.env.NODE_ENV === 'production' && this.otpSender.providerName === 'noop') {
      throw new DomainError(
        503,
        'SERVICE_UNAVAILABLE',
        'SMS verification is not configured for this environment.',
      );
    }

    const code = generateOtpCode();
    const salt = generateOtpSalt();
    const codeHash = hashOtpCode(salt, code);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

    const cooldownError = await this.dbConn.db.transaction(async (tx) => {
      // Serialize concurrent OTP sends for the same phone number.
      const recent = await tx.execute<{ created_at: Date | string }>(sql`
        SELECT created_at
        FROM phone_otp_challenges
        WHERE phone = ${input.phone}
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `);

      const latest = recent.rows[0];
      if (latest) {
        const elapsedMs = now.getTime() - new Date(latest.created_at).getTime();
        if (elapsedMs < OTP_RESEND_COOLDOWN_MS) {
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000),
          );
          return DomainError.tooManyRequests(
            `Please wait ${retryAfterSeconds} seconds before requesting another verification code.`,
          );
        }
      }

      await tx
        .update(phoneOtpChallenges)
        .set({ consumedAt: now })
        .where(
          and(eq(phoneOtpChallenges.phone, input.phone), isNull(phoneOtpChallenges.consumedAt)),
        );

      await tx.insert(phoneOtpChallenges).values({
        phone: input.phone,
        codeHash,
        codeSalt: salt,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        expiresAt,
      });

      return null;
    });

    if (cooldownError) {
      throw cooldownError;
    }

    await this.otpSender.sendOtp(input.phone, code);

    return {
      sent: true,
      expiresAt,
      ...(this.env.NODE_ENV === 'production' ? {} : { devCode: code }),
    };
  }

  async verifyOtp(
    input: VerifyOtpRequest,
  ): Promise<{ user: AuthenticatedUser; tokens: IssuedAuthTokens }> {
    const result = await this.dbConn.db.transaction(async (tx): Promise<VerifyOtpTxResult> => {
      const locked = await tx.execute<{
        id: string;
        code_hash: string;
        code_salt: string;
        attempts: number;
        max_attempts: number;
        expires_at: Date | string;
      }>(sql`
        SELECT id, code_hash, code_salt, attempts, max_attempts, expires_at
        FROM phone_otp_challenges
        WHERE phone = ${input.phone}
          AND consumed_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1
        FOR UPDATE
      `);

      const challenge = locked.rows[0];
      if (!challenge) {
        return {
          ok: false,
          error: DomainError.unauthorized('No active verification code found. Request a new one.'),
        };
      }

      const now = new Date();
      if (new Date(challenge.expires_at).getTime() <= now.getTime()) {
        await tx
          .update(phoneOtpChallenges)
          .set({ consumedAt: now })
          .where(eq(phoneOtpChallenges.id, challenge.id));
        return {
          ok: false,
          error: DomainError.conflict('Verification code has expired. Request a new one.'),
        };
      }

      if (challenge.attempts >= challenge.max_attempts) {
        await tx
          .update(phoneOtpChallenges)
          .set({ consumedAt: now })
          .where(eq(phoneOtpChallenges.id, challenge.id));
        return {
          ok: false,
          error: DomainError.tooManyRequests('Too many invalid attempts. Request a new code.'),
        };
      }

      if (!verifyOtpCode(challenge.code_salt, input.code, challenge.code_hash)) {
        const nextAttempts = challenge.attempts + 1;
        await tx
          .update(phoneOtpChallenges)
          .set({
            attempts: nextAttempts,
            ...(nextAttempts >= challenge.max_attempts ? { consumedAt: now } : {}),
          })
          .where(eq(phoneOtpChallenges.id, challenge.id));
        return {
          ok: false,
          error:
            nextAttempts >= challenge.max_attempts
              ? DomainError.tooManyRequests('Too many invalid attempts. Request a new code.')
              : DomainError.unauthorized('Invalid verification code.'),
        };
      }

      await tx
        .update(phoneOtpChallenges)
        .set({ consumedAt: now })
        .where(eq(phoneOtpChallenges.id, challenge.id));

      const [existingUser] = await tx
        .select({
          id: users.id,
          email: users.email,
          phone: users.phone,
          displayName: users.displayName,
          authProvider: users.authProvider,
          isActive: users.isActive,
        })
        .from(users)
        .where(eq(users.phone, input.phone))
        .orderBy(desc(users.createdAt))
        .limit(1);

      let user: AuthenticatedUser;
      if (existingUser) {
        if (!existingUser.isActive) {
          return {
            ok: false,
            error: DomainError.unauthorized('This account is disabled.'),
          };
        }
        user = {
          id: existingUser.id,
          email: existingUser.email,
          phone: existingUser.phone,
          displayName: existingUser.displayName,
          authProvider: existingUser.authProvider,
        };
      } else {
        const [created] = await tx
          .insert(users)
          .values({
            phone: input.phone,
            email: null,
            displayName: input.displayName ?? `Customer ${input.phone.slice(-4)}`,
            passwordHash: null,
            authProvider: 'phone_otp',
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
          throw new Error('Failed to create customer account.');
        }
        user = created;
      }

      const tokens = this.createTokenPair();
      await tx.insert(authSessions).values({
        userId: user.id,
        accessTokenHash: hashToken(tokens.accessToken),
        refreshTokenHash: hashToken(tokens.refreshToken),
        accessExpiresAt: tokens.accessExpiresAt,
        refreshExpiresAt: tokens.refreshExpiresAt,
      });

      return { ok: true, user, tokens };
    });

    if (!result.ok) {
      throw result.error;
    }

    return { user: result.user, tokens: result.tokens };
  }

  private createTokenPair(): IssuedAuthTokens {
    const nowMs = Date.now();
    return {
      accessToken: generateOpaqueToken(),
      refreshToken: generateOpaqueToken(),
      accessExpiresAt: new Date(nowMs + this.env.SESSION_TTL_HOURS * 3_600_000),
      refreshExpiresAt: new Date(nowMs + this.env.REFRESH_TTL_DAYS * 86_400_000),
    };
  }
}
