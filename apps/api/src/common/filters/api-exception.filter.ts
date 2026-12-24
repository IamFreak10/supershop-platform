import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError } from '../errors/domain-error';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();

    if (exception instanceof DomainError) {
      response.status(exception.statusCode).json({
        code: exception.code,
        message: exception.message,
        details: exception.details,
        requestId: request.requestId,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'object' && body !== null && 'message' in body
          ? Array.isArray(body.message)
            ? body.message.join(', ')
            : String(body.message)
          : exception.message;

      response.status(status).json({
        code: status === HttpStatus.NOT_FOUND ? 'NOT_FOUND' : 'REQUEST_FAILED',
        message,
        details: {},
        requestId: request.requestId,
      });
      return;
    }

    // Never leak internal error messages, SQL, or stack traces to API callers.
    const pgCode =
      typeof exception === 'object' && exception !== null && 'code' in exception
        ? String(exception.code)
        : undefined;
    if (pgCode === '23505') {
      response.status(HttpStatus.CONFLICT).json({
        code: 'CONFLICT',
        message: 'A record with the same unique value already exists.',
        details: {},
        requestId: request.requestId,
      });
      return;
    }

    console.error('[ApiExceptionFilter]', {
      requestId: request.requestId,
      errorName: exception instanceof Error ? exception.name : typeof exception,
      message: exception instanceof Error ? exception.message : 'Unknown error',
    });

    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      details: {},
      requestId: request.requestId,
    });
  }
}
