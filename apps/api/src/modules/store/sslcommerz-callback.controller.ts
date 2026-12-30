import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { SslcommerzService } from './sslcommerz.service';

const callbackSchema = z
  .object({
    tran_id: z.string().trim().min(1).max(30),
    val_id: z.string().trim().min(1).max(100).optional(),
    status: z.string().trim().max(30).optional(),
  })
  .passthrough();
type SslcommerzCallback = z.infer<typeof callbackSchema>;

@Controller('payments/sslcommerz')
export class SslcommerzCallbackController {
  constructor(private readonly sslcommerzService: SslcommerzService) {}

  @Post('success')
  async success(
    @Body(new ZodValidationPipe(callbackSchema)) body: SslcommerzCallback,
    @Res() response: Response,
  ) {
    const result = await this.sslcommerzService.processCallback(
      body.tran_id,
      'success',
      body.val_id,
    );
    return response.redirect(
      303,
      this.sslcommerzService.getReturnUrl(result.orderId, result.status),
    );
  }

  @Post('fail')
  async fail(
    @Body(new ZodValidationPipe(callbackSchema)) body: SslcommerzCallback,
    @Res() response: Response,
  ) {
    const result = await this.sslcommerzService.processCallback(body.tran_id, 'fail');
    return response.redirect(
      303,
      this.sslcommerzService.getReturnUrl(result.orderId, result.status),
    );
  }

  @Post('cancel')
  async cancel(
    @Body(new ZodValidationPipe(callbackSchema)) body: SslcommerzCallback,
    @Res() response: Response,
  ) {
    const result = await this.sslcommerzService.processCallback(body.tran_id, 'cancel');
    return response.redirect(
      303,
      this.sslcommerzService.getReturnUrl(result.orderId, result.status),
    );
  }

  @Post('ipn')
  @HttpCode(200)
  async ipn(@Body(new ZodValidationPipe(callbackSchema)) body: SslcommerzCallback) {
    if (body.status?.toUpperCase() !== 'VALID' && body.status?.toUpperCase() !== 'VALIDATED') {
      return { received: true, status: 'pending' };
    }
    const result = await this.sslcommerzService.processCallback(
      body.tran_id,
      'success',
      body.val_id,
    );
    return { received: true, status: result.status };
  }
}
