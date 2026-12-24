import { PipeTransform } from '@nestjs/common';
import type { ZodTypeAny, output } from 'zod';
import { DomainError } from '../errors/domain-error';

export class ZodValidationPipe<T extends ZodTypeAny> implements PipeTransform<unknown, output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): output<T> {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw DomainError.badRequest('Request validation failed.', {
        issues: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    return result.data;
  }
}
