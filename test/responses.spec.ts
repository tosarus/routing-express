import { Readable } from 'stream';
import request from 'supertest';
import {
  Action,
  ContentType,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpError,
  Location,
  OnNull,
  OnUndefined,
  TextController,
} from '../src';
import { createApp } from './helpers';

class TeapotWhenUndefined extends HttpError {
  constructor(_action: Action) {
    super(418, 'nothing here');
  }
}

class GoneWhenNull extends HttpError {
  constructor(_action: Action) {
    super(410, 'gone');
  }
}

@Controller('/r')
class ResponsesController {
  @Get('/created')
  @HttpCode(201)
  created() {
    return { id: 1 };
  }

  @Get('/with-header')
  @Header('X-Custom', 'yes')
  withHeader() {
    return { ok: true };
  }

  @Get('/with-location')
  @Location('/elsewhere')
  withLocation() {
    return { ok: true };
  }

  @Get('/null-default')
  nullDefault(): null {
    return null;
  }

  @Get('/null-error')
  @OnNull(GoneWhenNull)
  nullError(): null {
    return null;
  }

  @Get('/undefined-default')
  undefinedDefault(): undefined {
    return undefined;
  }

  @Get('/undefined-code')
  @OnUndefined(205)
  undefinedCode(): undefined {
    return undefined;
  }

  @Get('/undefined-error')
  @OnUndefined(TeapotWhenUndefined)
  undefinedError(): undefined {
    return undefined;
  }

  @Get('/buffer')
  buffer() {
    return Buffer.from('buffer-bytes');
  }

  @Get('/typed')
  typed() {
    return new Uint8Array([104, 105]); // "hi"
  }

  @Get('/stream')
  stream() {
    return Readable.from(['streamed']);
  }
}

@TextController('/t')
class TextCtrl {
  @Get('/plain')
  plain() {
    return 'plain text';
  }

  @Get('/as-json')
  @ContentType('application/json')
  asJson() {
    return { forced: 'json' };
  }
}

describe('response handling', () => {
  const app = createApp({ controllers: [ResponsesController, TextCtrl] });

  it('@HttpCode sets a success status', async () => {
    const res = await request(app).get('/r/created');
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: 1 });
  });

  it('@Header sets a response header', async () => {
    const res = await request(app).get('/r/with-header');
    expect(res.headers['x-custom']).toBe('yes');
  });

  it('@Location sets the Location header', async () => {
    const res = await request(app).get('/r/with-location');
    expect(res.headers['location']).toBe('/elsewhere');
  });

  it('null result defaults to 204', async () => {
    const res = await request(app).get('/r/null-default');
    expect(res.status).toBe(204);
  });

  it('@OnNull with an error class throws it (410)', async () => {
    const res = await request(app).get('/r/null-error');
    expect(res.status).toBe(410);
  });

  it('undefined result without a handler is a 404 (NotFoundError)', async () => {
    const res = await request(app).get('/r/undefined-default');
    expect(res.status).toBe(404);
  });

  it('@OnUndefined with a code sets that status', async () => {
    const res = await request(app).get('/r/undefined-code');
    expect(res.status).toBe(205);
  });

  it('@OnUndefined with an error class throws it (418)', async () => {
    const res = await request(app).get('/r/undefined-error');
    expect(res.status).toBe(418);
  });

  it('serialises a Buffer', async () => {
    const res = await request(app).get('/r/buffer');
    expect(res.status).toBe(200);
    expect(res.text).toBe('buffer-bytes');
  });

  it('serialises a Uint8Array', async () => {
    const res = await request(app).get('/r/typed');
    expect(res.status).toBe(200);
    expect(res.text).toBe('hi');
  });

  it('pipes a stream', async () => {
    const res = await request(app).get('/r/stream');
    expect(res.status).toBe(200);
    expect(res.text).toBe('streamed');
  });

  it('a text controller sends plain text', async () => {
    const res = await request(app).get('/t/plain');
    expect(res.text).toBe('plain text');
  });

  it('@ContentType("application/json") forces JSON on a text controller', async () => {
    const res = await request(app).get('/t/as-json');
    expect(res.type).toMatch(/json/);
    expect(res.body).toEqual({ forced: 'json' });
  });
});
