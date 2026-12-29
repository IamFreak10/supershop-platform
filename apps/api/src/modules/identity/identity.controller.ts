import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { AppEnvironment } from '@supershop/config';
import {
  loginRequestSchema,
  refreshRequestSchema,
  registerRequestSchema,
  sendOtpRequestSchema,
  verifyOtpRequestSchema,
  type LoginRequest,
  type RefreshRequest,
  type RegisterRequest,
  type SendOtpRequest,
  type VerifyOtpRequest,
} from '@supershop/contracts';
import type { Request, Response } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  clearAuthCookies,
  extractBearerToken,
  parseCookies,
  setAuthCookies,
} from '../../common/http/cookies';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { APP_ENV } from '../config/config.module';
import { AuthGuard } from './auth.guard';
import { IdentityService } from './identity.service';
import { OtpService } from './otp.service';

@Controller('auth')
export class IdentityController {
  constructor(
    private readonly identityService: IdentityService,
    private readonly otpService: OtpService,
    @Inject(APP_ENV) private readonly env: AppEnvironment,
  ) {}

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, tokens } = await this.identityService.register(body);
    setAuthCookies(response, tokens, this.useSecureCookies());
    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.accessExpiresAt,
    };
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, tokens } = await this.identityService.login(body);
    setAuthCookies(response, tokens, this.useSecureCookies());
    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.accessExpiresAt,
    };
  }

  @Post('send-otp')
  @HttpCode(200)
  async sendOtp(@Body(new ZodValidationPipe(sendOtpRequestSchema)) body: SendOtpRequest) {
    return this.otpService.sendOtp(body);
  }

  @Post('verify-otp')
  @HttpCode(200)
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyOtpRequestSchema)) body: VerifyOtpRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { user, tokens } = await this.otpService.verifyOtp(body);
    setAuthCookies(response, tokens, this.useSecureCookies());
    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.accessExpiresAt,
    };
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Body(new ZodValidationPipe(refreshRequestSchema)) body: RefreshRequest,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookies = parseCookies(request.headers.cookie);
    const { user, tokens } = await this.identityService.refresh(body, cookies[REFRESH_COOKIE_NAME]);
    setAuthCookies(response, tokens, this.useSecureCookies());
    return {
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.accessExpiresAt,
    };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const cookies = parseCookies(request.headers.cookie);
    const accessToken = extractBearerToken(request) ?? cookies[ACCESS_COOKIE_NAME];
    const refreshToken = cookies[REFRESH_COOKIE_NAME];
    await this.identityService.logout(accessToken, refreshToken);
    clearAuthCookies(response, this.useSecureCookies());
    return { ok: true };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@Req() request: Request) {
    if (!request.authSession) {
      throw DomainError.unauthorized();
    }
    return this.identityService.getMe(request.authSession.user);
  }

  private useSecureCookies(): boolean {
    return this.env.COOKIE_SECURE ?? this.env.NODE_ENV === 'production';
  }
}
