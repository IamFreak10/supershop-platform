import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  notificationsQuerySchema,
  registerPushTokenRequestSchema,
  unregisterPushTokenRequestSchema,
  uuidSchema,
  type NotificationsQuery,
  type RegisterPushTokenRequest,
  type UnregisterPushTokenRequest,
} from '@supershop/contracts';
import type { DatabaseConnection } from '@supershop/database';
import type { Request } from 'express';
import { DomainError } from '../../common/errors/domain-error';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { DATABASE_CONNECTION } from '../database/database.module';
import { AuthGuard } from '../identity/auth.guard';
import { resolveActiveTenantBySlug } from '../tenancy/public-tenant.util';
import { NotificationsService } from './notifications.service';

@Controller('store')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(
    @Inject(DATABASE_CONNECTION) private readonly dbConn: DatabaseConnection,
    private readonly notificationsService: NotificationsService,
  ) {}

  @Get('notifications')
  async listNotifications(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Query(new ZodValidationPipe(notificationsQuerySchema)) query: NotificationsQuery,
  ) {
    const { tenantId, userId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.notificationsService.listForUser(tenantId, userId, query);
  }

  @Post('notifications/read-all')
  @HttpCode(200)
  async markAllRead(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
  ) {
    const { tenantId, userId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.notificationsService.markAllRead(tenantId, userId);
  }

  @Post('notifications/:notificationId/read')
  @HttpCode(200)
  async markRead(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Param('notificationId', new ZodValidationPipe(uuidSchema)) notificationId: string,
  ) {
    const { tenantId, userId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.notificationsService.markRead(tenantId, userId, notificationId);
  }

  @Post('push-tokens')
  async registerPushToken(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Body(new ZodValidationPipe(registerPushTokenRequestSchema)) body: RegisterPushTokenRequest,
  ) {
    const { tenantId, userId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.notificationsService.registerPushToken(tenantId, userId, body);
  }

  @Delete('push-tokens')
  @HttpCode(200)
  async unregisterPushToken(
    @Req() request: Request,
    @Headers('x-tenant-slug') tenantSlug: string | undefined,
    @Body(new ZodValidationPipe(unregisterPushTokenRequestSchema)) body: UnregisterPushTokenRequest,
  ) {
    const { tenantId, userId } = await this.resolveCustomerContext(request, tenantSlug);
    return this.notificationsService.unregisterPushToken(tenantId, userId, body.token);
  }

  private async resolveCustomerContext(request: Request, tenantSlug: string | undefined) {
    if (!request.authSession) {
      throw DomainError.unauthorized('Authentication required.');
    }
    const tenant = await resolveActiveTenantBySlug(this.dbConn.db, tenantSlug);
    return { tenantId: tenant.id, userId: request.authSession.user.id };
  }
}
