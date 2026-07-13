import request from 'supertest';
import { ActionMetadata, Controller, Get, Param } from '../src';
import { createApp } from './helpers';

@Controller()
class RootController {
  @Get()
  root() {
    return { ok: true };
  }
}

@Controller('/order')
class OrderController {
  // params are declared out of signature order; each must still bind to its
  // own slot, which relies on the by-index sort done at build time (#14).
  @Get('/:a/:b/:c')
  order(@Param('c') c: string, @Param('a') a: string, @Param('b') b: string) {
    return { a, b, c };
  }
}

describe('route building', () => {
  describe('empty controller route + empty action route (#15)', () => {
    const app = createApp({ controllers: [RootController] });

    it('is reachable at "/" instead of an unmatchable ""', async () => {
      const res = await request(app).get('/');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true });
    });
  });

  describe('parameters bound by index (#14, reflect-metadata #8)', () => {
    const app = createApp({ controllers: [OrderController] });

    it('binds each param to the right argument regardless of decorator order', async () => {
      const res = await request(app).get('/order/1/2/3');
      expect(res.body).toEqual({ a: '1', b: '2', c: '3' });
    });
  });

  describe('ActionMetadata.appendBaseRoute with RegExp routes (#9)', () => {
    it('keeps flags out of the path and applies them as real RegExp flags', () => {
      const combined = ActionMetadata.appendBaseRoute('/api', /\/users/i) as RegExp;
      expect(combined).toBeInstanceOf(RegExp);
      expect(combined.flags).toContain('i');
      expect(combined.test('/api/users')).toBe(true);
      expect(combined.test('/api/USERS')).toBe(true); // proves 'i' is a flag, not a literal
      expect(combined.test('/nope')).toBe(false);
    });

    it('does not double-anchor a route that already has ^ and $', () => {
      const combined = ActionMetadata.appendBaseRoute('/api', /^\/users$/) as RegExp;
      expect(combined.test('/api/users')).toBe(true);
    });

    it('prefixes string routes and normalises a missing leading slash', () => {
      expect(ActionMetadata.appendBaseRoute('api', '/users')).toBe('/api/users');
      expect(ActionMetadata.appendBaseRoute('/api', '/users')).toBe('/api/users');
    });
  });
});
