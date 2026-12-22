import request from 'supertest';
import { Body, Controller, Get, Param, Post, createParamDecorator } from '../src';
import { createApp } from './helpers';

@Controller('/body')
class BodyController {
  @Post('/required')
  required(@Body({ required: true }) body: any) {
    return { received: body };
  }
}

// A custom-converter param whose required option used to be silently ignored.
function RequiredHeader(name: string) {
  return createParamDecorator({
    required: true,
    value: (action) => action.request.headers[name.toLowerCase()],
  });
}

@Controller('/custom')
class CustomController {
  @Get('/required')
  required(@RequiredHeader('x-token') token: string) {
    return { token };
  }
}

@Controller('/num')
class NumController {
  @Get('/:id')
  byId(@Param('id') id: number) {
    return { id, type: typeof id };
  }
}

describe('parameter validation', () => {
  describe('required @Body (#4)', () => {
    const app = createApp({ controllers: [BodyController] });

    it('accepts an empty array as a present body (arrays are not "empty objects")', async () => {
      const res = await request(app).post('/body/required').send([]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ received: [] });
    });

    it('still rejects an empty object with 400', async () => {
      const res = await request(app).post('/body/required').send({});
      expect(res.status).toBe(400);
    });

    it('rejects a null body with 400 instead of crashing with 500 on Object.keys(null)', async () => {
      // strict json rejects primitives before the controller, so relax it here
      const laxApp = createApp({ controllers: [BodyController] }, { jsonStrict: false });
      const res = await request(laxApp).post('/body/required').set('Content-Type', 'application/json').send('null');
      expect(res.status).toBe(400);
    });
  });

  describe('required custom-converter param (#5)', () => {
    const app = createApp({ controllers: [CustomController] });

    it('passes the resolved value through when present', async () => {
      const res = await request(app).get('/custom/required').set('x-token', 'abc');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ token: 'abc' });
    });

    it('rejects with 400 when a required custom param resolves to undefined', async () => {
      const res = await request(app).get('/custom/required');
      expect(res.status).toBe(400);
    });
  });

  describe('number normalization (#13)', () => {
    const app = createApp({ controllers: [NumController] });

    it('parses a valid decimal into a number', async () => {
      const res = await request(app).get('/num/42');
      expect(res.body).toEqual({ id: 42, type: 'number' });
    });

    it('rejects a whitespace-only value instead of coercing " " to 0', async () => {
      const res = await request(app).get('/num/%20');
      expect(res.status).toBe(400);
    });

    it('rejects a hex string instead of coercing "0x1A" to 26', async () => {
      const res = await request(app).get('/num/0x1A');
      expect(res.status).toBe(400);
    });

    it('rejects a non-numeric value', async () => {
      const res = await request(app).get('/num/abc');
      expect(res.status).toBe(400);
    });
  });
});

const Nothing = (required?: boolean) => createParamDecorator({ required, value: () => undefined });

@Controller('/defaults')
class DefaultRequiredController {
  @Get('/unset')
  unset(@Nothing() value: any) {
    return { value };
  }

  @Get('/optional')
  optional(@Nothing(false) value: any) {
    return { value };
  }

  @Post('/number')
  number(@Body() value: number) {
    return { value };
  }
}

describe('custom decorators and defaults.paramOptions.required', () => {
  const app = createApp({
    controllers: [DefaultRequiredController],
    defaults: { paramOptions: { required: true } },
  });

  it('applies the default when required is not set', async () => {
    expect((await request(app).get('/defaults/unset')).status).toBe(400);
  });

  it('respects an explicit required: false', async () => {
    expect((await request(app).get('/defaults/optional')).status).toBe(200);
  });

  it('rejects an array sent for a number body with 400', async () => {
    const res = await request(app).post('/defaults/number').send([1]);
    expect(res.status).toBe(400);
    expect(res.body.name).toBe('ParamNormalizationError');
  });
});
