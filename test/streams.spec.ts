import { createReadStream } from 'fs';
import { Readable } from 'stream';
import request from 'supertest';
import { ContentType, Controller, Get } from '../src';
import { createApp } from './helpers';

let openStream: Readable;

@Controller('/stream')
class StreamController {
  @Get('/missing')
  @ContentType('image/png')
  missing() {
    return createReadStream('/no/such/file');
  }

  @Get('/partial')
  partial() {
    return Readable.from(
      (async function* () {
        yield 'first chunk';
        await new Promise((resolve) => setTimeout(resolve, 50));
        throw new Error('disk failure');
      })()
    );
  }

  @Get('/endless')
  endless() {
    openStream = new Readable({ read() {} });
    openStream.push('data');
    return openStream;
  }
}

describe('stream results', () => {
  const app = createApp({ controllers: [StreamController] }, { errorHandler: (err, _req, _res, next) => next(err) });

  // Express logs errors it can no longer respond to unless env is 'test'
  app.set('env', 'test');

  it('answers with an error when the stream fails before sending data', async () => {
    const res = await request(app).get('/stream/missing').timeout(2000);
    expect(res.status).toBe(500);
    expect(res.type).not.toBe('image/png'); // the action's content type is for the stream only
  });

  it('closes the connection when the stream fails halfway', async () => {
    await expect(request(app).get('/stream/partial').timeout(2000)).rejects.toThrow(/aborted|socket hang up/);
  });

  it('destroys the source when the client disconnects', async () => {
    await expect(request(app).get('/stream/endless').timeout(200)).rejects.toThrow(/timeout/i);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(openStream.destroyed).toBe(true);
  });
});
