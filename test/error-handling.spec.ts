import { ErrorRequestHandler } from 'express';
import request from 'supertest';
import { Controller, ErrorMiddleware, Get, HttpError, Middleware } from '../src';
import { createApp } from './helpers';

@Controller('/def')
class DefaultErrController {
  @Get('/http')
  http(): never {
    throw new HttpError(418, "i'm a teapot");
  }

  @Get('/nullish')
  nullish(): never {
    // eslint-disable-next-line @typescript-eslint/only-throw-error
    throw null;
  }
}

@Controller('/fwd')
class ForwardController {
  @Get('/boom')
  boom(): never {
    throw new HttpError(400, 'forwarded');
  }
}

class RejectingMiddleware implements Middleware {
  use(): Promise<never> {
    return Promise.reject(new HttpError(403, 'nope'));
  }
}

@Controller('/mw', [RejectingMiddleware])
class MwController {
  @Get('/x')
  x() {
    return { reached: true };
  }
}

class TeapotErrorMiddleware implements ErrorMiddleware {
  error(error: any, _request: any, response: any) {
    response.status(418).json({ caughtBy: 'error-mw', message: error.message });
  }
}

@Controller('/em', [TeapotErrorMiddleware])
class EmController {
  @Get('/boom')
  boom(): never {
    throw new HttpError(400, 'from-action');
  }
}

const appErrorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  res.status(err?.httpCode || 500).json({ handledBy: 'app', message: err?.message });
};

describe('error handling', () => {
  describe('default handler', () => {
    const app = createApp({ controllers: [DefaultErrController] });

    it('formats an HttpError with its httpCode as JSON', async () => {
      const res = await request(app).get('/def/http');
      expect(res.status).toBe(418);
      expect(res.body.message).toBe("i'm a teapot");
    });

    it('does not crash on a nullish thrown value (#10)', async () => {
      const res = await request(app).get('/def/nullish');
      expect(res.status).toBe(500);
      expect(res.type).toMatch(/json/); // handled by the driver, not Express' default HTML page
    });
  });

  describe('defaultErrorHandler: false forwards to Express (#1)', () => {
    const app = createApp(
      { controllers: [ForwardController], defaultErrorHandler: false },
      { errorHandler: appErrorHandler }
    );

    it('reaches the app-level error middleware instead of hanging', async () => {
      const res = await request(app).get('/fwd/boom');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ handledBy: 'app', message: 'forwarded' });
    });
  });

  describe('class middleware rejection (#6)', () => {
    const app = createApp({ controllers: [MwController] });

    it('handles the rejection with the error status and never runs the handler', async () => {
      const res = await request(app).get('/mw/x');
      expect(res.status).toBe(403);
      expect(res.body.reached).toBeUndefined();
    });
  });

  describe('ErrorMiddleware catches action errors when mounted after the handler (#7)', () => {
    const app = createApp({ controllers: [EmController], defaultErrorHandler: false });

    it('lets the controller-scoped error middleware handle the action error', async () => {
      const res = await request(app).get('/em/boom');
      expect(res.status).toBe(418);
      expect(res.body).toEqual({ caughtBy: 'error-mw', message: 'from-action' });
    });
  });
});
