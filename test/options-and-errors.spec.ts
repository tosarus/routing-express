import request from 'supertest';
import {
  Action,
  BadRequestError,
  Controller,
  ForbiddenError,
  Get,
  HeaderParam,
  HttpError,
  InternalServerError,
  MethodNotAllowedError,
  NotAcceptableError,
  NotFoundError,
  TextController,
  UnauthorizedError,
} from '../src';
import { createApp } from './helpers';

@Controller('/dr')
class DefaultsRequiredController {
  @Get('/h')
  h(@HeaderParam('x-h') v: string) {
    return { v };
  }
}

@Controller('/dn')
class DefaultsNullController {
  @Get('/n')
  n(): null {
    return null;
  }
}

@Controller('/du')
class DefaultsUndefinedController {
  @Get('/u')
  u(): undefined {
    return undefined;
  }
}

class CustomError extends HttpError {
  detail = 'extra';
  constructor() {
    super(422, 'unprocessable');
    // HttpError's ctor re-sets the prototype to HttpError.prototype, so
    // subclasses must restore their own (matches the built-in error classes).
    Object.setPrototypeOf(this, CustomError.prototype);
    this.name = 'CustomError';
  }
}

class ToJsonError extends HttpError {
  constructor() {
    super(400);
    Object.setPrototypeOf(this, ToJsonError.prototype);
  }
  toJSON() {
    return { custom: true };
  }
}

@Controller('/errors')
class ErrorsController {
  @Get('/bad')
  bad(): never {
    throw new BadRequestError('bad');
  }
  @Get('/unauth')
  unauth(): never {
    throw new UnauthorizedError('unauth');
  }
  @Get('/forbidden')
  forbidden(): never {
    throw new ForbiddenError('forbidden');
  }
  @Get('/notfound')
  notfound(): never {
    throw new NotFoundError('missing');
  }
  @Get('/notallowed')
  notallowed(): never {
    throw new MethodNotAllowedError('not-allowed');
  }
  @Get('/notacceptable')
  notacceptable(): never {
    throw new NotAcceptableError('not-acceptable');
  }
  @Get('/internal')
  internal(): never {
    throw new InternalServerError('boom');
  }
  @Get('/custom')
  custom(): never {
    throw new CustomError();
  }
  @Get('/tojson')
  tojson(): never {
    throw new ToJsonError();
  }
}

@TextController('/text-errors')
class TextErrorsController {
  @Get('/boom')
  boom(): never {
    throw new HttpError(400, 'text-error');
  }
}

describe('options + error formatting', () => {
  describe('defaults.paramOptions.required', () => {
    const app = createApp({
      controllers: [DefaultsRequiredController],
      defaults: { paramOptions: { required: true } },
    });

    it('makes otherwise-optional params required', async () => {
      expect((await request(app).get('/dr/h')).status).toBe(400);
    });

    it('reads the header normally when provided', async () => {
      expect((await request(app).get('/dr/h').set('x-h', 'v')).body).toEqual({ v: 'v' });
    });
  });

  describe('defaults result codes', () => {
    it('applies defaults.nullResultCode', async () => {
      const app = createApp({ controllers: [DefaultsNullController], defaults: { nullResultCode: 205 } });
      expect((await request(app).get('/dn/n')).status).toBe(205);
    });

    it('applies defaults.undefinedResultCode', async () => {
      const app = createApp({ controllers: [DefaultsUndefinedController], defaults: { undefinedResultCode: 205 } });
      expect((await request(app).get('/du/u')).status).toBe(205);
    });
  });

  describe('HttpError subclasses map to their status', () => {
    const app = createApp({ controllers: [ErrorsController] });

    it.each([
      ['/errors/bad', 400, 'bad'],
      ['/errors/unauth', 401, 'unauth'],
      ['/errors/forbidden', 403, 'forbidden'],
      ['/errors/notfound', 404, 'missing'],
      ['/errors/notallowed', 405, 'not-allowed'],
      ['/errors/notacceptable', 406, 'not-acceptable'],
      ['/errors/internal', 500, 'boom'],
    ])('%s -> %i', async (path, status, message) => {
      const res = await request(app).get(path);
      expect(res.status).toBe(status);
      expect(res.body.message).toBe(message);
    });
  });

  describe('processJsonError shape', () => {
    const app = createApp({ controllers: [ErrorsController] });

    it('includes name/message/extra props but not stack (non-dev) or httpCode', async () => {
      const res = await request(app).get('/errors/custom');
      expect(res.status).toBe(422);
      expect(res.body).toEqual({ name: 'CustomError', message: 'unprocessable', detail: 'extra' });
      expect(res.body.stack).toBeUndefined();
      expect(res.body.httpCode).toBeUndefined();
    });

    it('honours a custom toJSON()', async () => {
      const res = await request(app).get('/errors/tojson');
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ custom: true });
    });

    it('includes the stack in development mode', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      const devApp = createApp({ controllers: [ErrorsController], development: true });
      const res = await request(devApp).get('/errors/bad');
      expect(typeof res.body.stack).toBe('string');
      logSpy.mockRestore();
    });
  });

  describe('processTextError on text controllers', () => {
    const app = createApp({ controllers: [TextErrorsController] });

    it('sends the error message as text', async () => {
      const res = await request(app).get('/text-errors/boom');
      expect(res.status).toBe(400);
      expect(res.text).toContain('text-error');
    });
  });
});
