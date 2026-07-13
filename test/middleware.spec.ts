import { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { Controller, Get, Middleware } from '../src';
import { createApp } from './helpers';

function tagHeader(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('x-fn-mw', 'hit');
  next();
}

class ClassMw implements Middleware {
  use(_req: Request, res: Response, next: NextFunction) {
    res.setHeader('x-class-mw', 'hit');
    next();
  }
}

class AsyncMw implements Middleware {
  async use(_req: Request, res: Response, next: NextFunction) {
    await Promise.resolve();
    res.setHeader('x-async-mw', 'hit');
    next();
  }
}

class ShortCircuitMw implements Middleware {
  use(_req: Request, res: Response) {
    res.status(401).json({ blocked: true });
    // deliberately never calls next() -> the chain must stop here
  }
}

@Controller('/chain', [tagHeader, ClassMw, AsyncMw])
class ChainController {
  @Get('/ok')
  ok() {
    return { reached: true };
  }
}

@Controller('/blocked', [ShortCircuitMw])
class BlockedController {
  @Get('/x')
  x() {
    return { reached: true };
  }
}

describe('middlewares', () => {
  const app = createApp({ controllers: [ChainController, BlockedController] });

  it('runs functional, sync-class and async-class middlewares before the handler', async () => {
    const res = await request(app).get('/chain/ok');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ reached: true });
    expect(res.headers['x-fn-mw']).toBe('hit');
    expect(res.headers['x-class-mw']).toBe('hit');
    expect(res.headers['x-async-mw']).toBe('hit');
  });

  it('lets a middleware short-circuit the request before the handler runs', async () => {
    const res = await request(app).get('/blocked/x');
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ blocked: true });
    expect(res.body.reached).toBeUndefined();
  });
});
