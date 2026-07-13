import request from 'supertest';
import { Controller, Get, Param } from '../src';
import { createApp } from './helpers';

// Base controller is NOT registered itself; two controllers extend it and
// inherit its @Get action plus the @Param metadata declared on the base.
class BaseController {
  @Get('/echo/:id')
  echo(@Param('id') id: string) {
    return { id, from: 'base' };
  }
}

@Controller('/a')
class AController extends BaseController {}

@Controller('/b')
class BController extends BaseController {}

describe('controller inheritance (#2 / #3)', () => {
  // Both controllers are built in one call so building A cannot corrupt the
  // shared metadata storage that B then reads (finding #2).
  const app = createApp({ controllers: [AController, BController] });

  it('serves the inherited route on the first derived controller', async () => {
    const res = await request(app).get('/a/echo/7');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: '7', from: 'base' });
  });

  it('still serves the inherited route on the second derived controller', async () => {
    const res = await request(app).get('/b/echo/7');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: '7', from: 'base' });
  });

  it('resolves the inherited @Param so the argument is not dropped (#3)', async () => {
    const res = await request(app).get('/b/echo/xyz');
    expect(res.body.id).toBe('xyz');
  });
});
