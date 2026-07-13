import request from 'supertest';
import { Body, Controller, Get, HeaderParam, Post, Req, Res } from '../src';
import { createApp } from './helpers';

@Controller('/p')
class ParamsController {
  @Get('/header')
  header(@HeaderParam('x-token') token: string) {
    return { token: token ?? null };
  }

  @Get('/header-required')
  headerRequired(@HeaderParam('x-token', { required: true }) token: string) {
    return { token };
  }

  @Get('/num')
  num(@HeaderParam('x-n') n: number) {
    return { n, type: typeof n };
  }

  @Get('/bool')
  bool(@HeaderParam('x-flag') flag: boolean) {
    return { flag, type: typeof flag };
  }

  @Get('/date')
  date(@HeaderParam('x-date') d: Date) {
    return { iso: d.toISOString() };
  }

  @Get('/list')
  list(@HeaderParam('x-list') items: string[]) {
    return { items };
  }

  @Get('/json')
  json(@HeaderParam('x-json') data: object) {
    return { data };
  }

  @Get('/req')
  req(@Req() request: any) {
    return { path: request.path, ua: request.headers['x-ua'] };
  }

  @Get('/res')
  res(@Res() response: any) {
    response.status(202).json({ direct: true });
    return response; // returning the response object short-circuits the driver
  }

  @Post('/echo')
  echo(@Body() body: any) {
    return body;
  }
}

describe('parameter decorators', () => {
  const app = createApp({ controllers: [ParamsController] });

  describe('@HeaderParam', () => {
    it('reads an optional header (absent -> undefined)', async () => {
      const res = await request(app).get('/p/header');
      expect(res.body).toEqual({ token: null });
    });

    it('reads an optional header (present)', async () => {
      const res = await request(app).get('/p/header').set('x-token', 'abc');
      expect(res.body).toEqual({ token: 'abc' });
    });

    it('400s when a required header is missing', async () => {
      const res = await request(app).get('/p/header-required');
      expect(res.status).toBe(400);
    });

    it('normalises to number', async () => {
      const res = await request(app).get('/p/num').set('x-n', '42');
      expect(res.body).toEqual({ n: 42, type: 'number' });
    });

    it('normalises to boolean', async () => {
      expect((await request(app).get('/p/bool').set('x-flag', 'true')).body).toEqual({ flag: true, type: 'boolean' });
      expect((await request(app).get('/p/bool').set('x-flag', 'false')).body).toEqual({ flag: false, type: 'boolean' });
      expect((await request(app).get('/p/bool').set('x-flag', 'maybe')).status).toBe(400);
    });

    it('normalises to date', async () => {
      const iso = '2020-06-15T12:00:00.000Z';
      const res = await request(app).get('/p/date').set('x-date', iso);
      expect(res.body).toEqual({ iso });
      expect((await request(app).get('/p/date').set('x-date', 'not-a-date')).status).toBe(400);
    });

    it('wraps a single value into an array for array-typed params', async () => {
      const res = await request(app).get('/p/list').set('x-list', 'abc');
      expect(res.body).toEqual({ items: ['abc'] });
    });

    it('JSON-parses object-typed header values', async () => {
      const res = await request(app).get('/p/json').set('x-json', '{"a":1}');
      expect(res.body).toEqual({ data: { a: 1 } });
    });

    it('400s (ParameterParseJsonError) on invalid JSON for object-typed params', async () => {
      const res = await request(app).get('/p/json').set('x-json', 'not-json');
      expect(res.status).toBe(400);
    });
  });

  describe('@Req / @Res', () => {
    it('exposes the raw request', async () => {
      const res = await request(app).get('/p/req').set('x-ua', 'jest');
      expect(res.body.path).toBe('/p/req');
      expect(res.body.ua).toBe('jest');
    });

    it('short-circuits when the action writes to and returns the response', async () => {
      const res = await request(app).get('/p/res');
      expect(res.status).toBe(202);
      expect(res.body).toEqual({ direct: true });
    });
  });

  describe('@Body', () => {
    it('echoes a parsed JSON body', async () => {
      const res = await request(app).post('/p/echo').send({ hello: 'world' });
      expect(res.body).toEqual({ hello: 'world' });
    });
  });
});
