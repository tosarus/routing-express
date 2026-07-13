import request from 'supertest';
import { Controller, Get, useContainer } from '../src';
import { getFromContainer } from '../src/container';
import { createApp } from './helpers';

class Greeter {
  greet() {
    return 'default';
  }
}

@Controller('/c')
class ContainerController {
  @Get('/g')
  g() {
    return { msg: getFromContainer(Greeter).greet() };
  }
}

describe('container', () => {
  const app = createApp({ controllers: [ContainerController] });

  // NOTE: useContainer is process-global and there is no public "reset", so the
  // default-container assertions must run before the custom container is set.
  describe('default container', () => {
    it('returns a cached singleton for the same class', () => {
      expect(getFromContainer(Greeter)).toBe(getFromContainer(Greeter));
    });

    it('resolves services through the default container', async () => {
      const res = await request(app).get('/c/g');
      expect(res.body).toEqual({ msg: 'default' });
    });
  });

  describe('custom container via useContainer', () => {
    beforeAll(() => {
      useContainer({
        get(cls: any) {
          if (cls === Greeter) {
            return { greet: () => 'custom' };
          }
          return new cls();
        },
      });
    });

    it('resolves controllers and services through the custom container', async () => {
      const res = await request(app).get('/c/g');
      expect(res.body).toEqual({ msg: 'custom' });
    });
  });
});
