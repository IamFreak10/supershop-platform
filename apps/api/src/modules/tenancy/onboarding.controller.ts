import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import {
  createTenantOnboardingRequestSchema,
  type CreateTenantOnboardingRequest,
} from '@supershop/contracts';
import type { Request } from 'express';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthGuard } from '../identity/auth.guard';
import { TenancyService } from './tenancy.service';

@Controller('onboarding')
@UseGuards(AuthGuard)
export class OnboardingController {
  constructor(private readonly tenancyService: TenancyService) {}

  @Post('tenant')
  onboard(
    @Req() request: Request,
    @Body(new ZodValidationPipe(createTenantOnboardingRequestSchema))
    body: CreateTenantOnboardingRequest,
  ) {
    if (!request.authSession) {
      throw new Error('Authenticated session context is missing.');
    }
    return this.tenancyService.onboardTenant(request.authSession.user.id, body, request.ip);
  }
}
