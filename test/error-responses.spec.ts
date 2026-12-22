import { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import {
  BadRequestError,
  ContentType,
  Controller,
  ErrorMiddleware,
  Get,
  Header,
  Middleware,
  Param,
  Res,
  TextController,
} from '../src';
import { createApp } from './helpers';

const html = '<img src=x onerror=alert(1)>';

@TextController('/text')
class TextErrorController {
  @Get('/number/:id')
  number(@Param('id') id: number) {
    return `${id}`;
  }

  @Get('/html/:id')
  @ContentType('text/html')
  html(@Param('id') id: number) {
    return `<b>${id}</b>`;
  }

  @Get('/object')
  object(): never {
    throw { reason: html };
  }

  @Get('/message')
  message(): never {
    throw new BadRequestError('my message');
  }
}

class FailingMiddleware implements Middleware {
  use(): never {
    throw new BadRequestError('from middleware');
  }
}

@Controller('/json')
class JsonErrorController {
  @Get('/html/:id')
  @Header('Content-Type', 'text/html')
  html(@Param('id') id: number) {
    return id;
  }

  @Get('/middleware', [FailingMiddleware])
  middleware() {
    return {};
  }

  @Get('/sent')
  sent(@Res() response: any): never {
    response.json({ sent: true });
    throw new Error('too late');
  }
}

class HandlingMiddleware implements ErrorMiddleware {
  error(error: any, _request: any, response: any, next: (err?: any) => any) {
    if (error.message === 'pass on') {
      return next(error);
    }
    response.status(418).json({ caught: error.message });
  }
}

function failingFunction(_req: Request, _res: Response, next: NextFunction) {
  next(new BadRequestError('pass on'));
}

@Controller('/mw', [HandlingMiddleware])
class HandledController {
  @Get('/handled')
  handled(): never {
    throw new BadRequestError('boom');
  }

  @Get('/passed')
  passed(): never {
    throw new BadRequestError('pass on');
  }

  @Get('/nullish')
  nullish(): never {
    throw null;
  }

  @Get('/function', [failingFunction])
  function() {
    return {};
  }
}

describe('error responses', () => {
  const controllers = [TextErrorController, JsonErrorController, HandledController];
  const app = createApp(
    { controllers },
    { errorHandler: (err, _req, res, next) => (res.headersSent ? next(err) : res.status(503).json({ app: err.message })) }
  );
  app.set('env', 'test');

  describe('content type', () => {
    it.each(['/text/number/', '/text/html/'])(
      'never echoes user input as HTML from a text controller (%s)',
      async (path) => {
        const res = await request(app).get(path + encodeURIComponent(html));
        expect(res.status).toBe(400);
        expect(res.text).toContain(html);
        expect(res.type).toBe('text/plain');
      }
    );

    it('never echoes user input as HTML from a JSON controller', async () => {
      const res = await request(app).get('/json/html/' + encodeURIComponent(html));
      expect(res.status).toBe(400);
      expect(res.type).toBe('application/json');
    });

    it('sends a thrown object as JSON', async () => {
      const res = await request(app).get('/text/object');
      expect(res.type).toBe('application/json');
      expect(res.body).toEqual({ reason: html });
    });

    it('sends class middleware errors of a JSON controller as JSON', async () => {
      const res = await request(app).get('/json/middleware');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ name: 'BadRequestError', message: 'from middleware' });
    });
  });

  it('includes the message in development text errors', async () => {
    const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const res = await request(createApp({ controllers, development: true })).get('/text/message');
    expect(res.text).toContain('BadRequestError: my message');
    logSpy.mockRestore();
  });

  it('keeps a response that was already sent', async () => {
    const res = await request(app).get('/json/sent');
    expect(res.body).toEqual({ sent: true });
  });

  describe('ErrorMiddleware with the default error handler', () => {
    it('handles action errors', async () => {
      const res = await request(app).get('/mw/handled');
      expect(res.status).toBe(418);
      expect(res.body).toEqual({ caught: 'boom' });
    });

    it('falls back to the default handler when the error is passed on', async () => {
      const res = await request(app).get('/mw/passed');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ name: 'BadRequestError', message: 'pass on' });
    });

    it('receives an Error when the action throws null', async () => {
      const res = await request(app).get('/mw/nullish');
      expect(res.status).toBe(418);
    });

    it('leaves errors of function middlewares to the app when passed on', async () => {
      const res = await request(app).get('/mw/function');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ app: 'pass on' });
    });
  });

  it('forwards a thrown null as an error when the default handler is disabled', async () => {
    const forwarding = createApp(
      { controllers: [HandledController], defaultErrorHandler: false },
      { errorHandler: (_err, _req, res, _next) => res.status(503).end() }
    );
    expect((await request(forwarding).get('/mw/nullish')).status).toBe(418);
  });
});
