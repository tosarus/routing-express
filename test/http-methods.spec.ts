import { NextFunction, Request, RequestHandler, Response } from 'express';
import request from 'supertest';
import { All, Controller, Delete, Get, Head, Method, Options, Patch, Post, Put } from '../src';
import { createApp } from './helpers';

@Controller('/m')
class MethodsController {
  @Get('/r')
  getR() {
    return { verb: 'get' };
  }

  @Post('/r')
  postR() {
    return { verb: 'post' };
  }

  @Put('/r')
  putR() {
    return { verb: 'put' };
  }

  @Patch('/r')
  patchR() {
    return { verb: 'patch' };
  }

  @Delete('/r')
  deleteR() {
    return { verb: 'delete' };
  }

  @Options('/r')
  optionsR() {
    return { verb: 'options' };
  }

  @Method('put', '/via-method')
  viaMethod() {
    return { verb: 'method-put' };
  }

  @Head('/head')
  headR() {
    return { hidden: true };
  }
}

@Controller('/all')
class AllController {
  @All('/any')
  any() {
    return { verb: 'all' };
  }
}

const tag: RequestHandler = (_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('x-action-mw', 'hit');
  next();
};

@Controller('/action')
class ActionMwController {
  @Get('/x', [tag])
  x() {
    return { ok: true };
  }
}

describe('HTTP method decorators', () => {
  const app = createApp({ controllers: [MethodsController, AllController, ActionMwController] });

  it.each([
    ['get', 'get'],
    ['post', 'post'],
    ['put', 'put'],
    ['patch', 'patch'],
    ['delete', 'delete'],
    ['options', 'options'],
  ])('routes @%s to the matching handler', async (method, verb) => {
    const res = await (request(app) as any)[method]('/m/r');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verb });
  });

  it('routes @Method("put", ...) to the put verb', async () => {
    const res = await request(app).put('/m/via-method');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ verb: 'method-put' });
  });

  it('responds to HEAD without a body', async () => {
    const res = await request(app).head('/m/head');
    expect(res.status).toBe(200);
    expect(res.text).toBeUndefined();
  });

  it('routes @All to any verb', async () => {
    const asGet = await request(app).get('/all/any');
    const asPost = await request(app).post('/all/any');
    expect(asGet.body).toEqual({ verb: 'all' });
    expect(asPost.body).toEqual({ verb: 'all' });
  });

  it('applies the array-form action middleware', async () => {
    const res = await request(app).get('/action/x');
    expect(res.status).toBe(200);
    expect(res.headers['x-action-mw']).toBe('hit');
  });
});
