import type { NextFunction, Request, Response } from 'express';
import { createRateLimitMiddleware } from './rate-limit.middleware';

describe('createRateLimitMiddleware', () => {
  it('allows requests up to the threshold and returns 429 after', () => {
    const limiter = createRateLimitMiddleware({ windowMs: 60_000, maxRequests: 2 });
    const req = {
      ip: '127.0.0.1',
      socket: { remoteAddress: '127.0.0.1' },
      requestId: 'req-1',
    } as unknown as Request;

    const status = jest.fn().mockReturnThis();
    const json = jest.fn();
    const setHeader = jest.fn();
    const res = { status, json, setHeader } as unknown as Response;
    const next = jest.fn() as NextFunction;

    limiter(req, res, next);
    limiter(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);

    limiter(req, res, next);
    expect(next).toHaveBeenCalledTimes(2);
    expect(status).toHaveBeenCalledWith(429);
    expect(setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'TOO_MANY_REQUESTS',
        requestId: 'req-1',
      }),
    );
  });
});
