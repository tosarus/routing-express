import request from 'supertest';
import { Controller, Post, UploadedFile } from '../src';
import { createApp } from './helpers';

@Controller('/upload')
class UploadController {
  @Post('/single')
  single(@UploadedFile('file') file: any) {
    return { name: file.originalname, content: file.buffer.toString() };
  }

  @Post('/multi')
  multi(@UploadedFile('first') first: any, @UploadedFile('second') second: any) {
    return {
      first: { name: first.originalname, content: first.buffer.toString() },
      second: { name: second.originalname, content: second.buffer.toString() },
    };
  }
}

describe('file uploads (#11)', () => {
  const app = createApp({ controllers: [UploadController] });

  it('parses a single uploaded file', async () => {
    const res = await request(app).post('/upload/single').attach('file', Buffer.from('hello world'), 'hello.txt');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: 'hello.txt', content: 'hello world' });
  });

  it('parses multiple file params with one parser and binds each by field name', async () => {
    const res = await request(app)
      .post('/upload/multi')
      .attach('first', Buffer.from('AAA'), 'a.txt')
      .attach('second', Buffer.from('BBB'), 'b.txt');
    expect(res.status).toBe(200);
    expect(res.body.first).toEqual({ name: 'a.txt', content: 'AAA' });
    expect(res.body.second).toEqual({ name: 'b.txt', content: 'BBB' });
  });
});

describe('upload errors', () => {
  const app = createApp({ controllers: [UploadController], uploadLimits: { fileSize: 10 } });

  it('rejects a file over uploadLimits.fileSize with 413', async () => {
    const res = await request(app).post('/upload/single').attach('file', Buffer.alloc(11), 'big.bin');
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('LIMIT_FILE_SIZE');
  });

  it('rejects an unexpected field with 400', async () => {
    const res = await request(app).post('/upload/multi').attach('other', Buffer.from('a'), 'a.txt');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('LIMIT_UNEXPECTED_FILE');
  });

  it('forwards the original error when the default handler is disabled', async () => {
    const forwarding = createApp(
      { controllers: [UploadController], defaultErrorHandler: false },
      { errorHandler: (err, _req, res, _next) => res.status(err.httpCode).json({ code: err.code, name: err.name }) }
    );
    const res = await request(forwarding).post('/upload/single').attach('other', Buffer.from('a'), 'a.txt');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ code: 'LIMIT_UNEXPECTED_FILE', name: 'MulterError' });
  });
});
