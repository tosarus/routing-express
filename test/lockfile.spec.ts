import { readFileSync } from 'fs';
import { join } from 'path';

describe('yarn.lock', () => {
  // A private registry mirror writes its own URLs here. Fix: yarn lock:public
  it('only contains public registry URLs', () => {
    const lock = readFileSync(join(__dirname, '..', 'yarn.lock'), 'utf8');
    const urls = [...lock.matchAll(/^ {2}resolved "([^"]+)"/gm)].map((match) => match[1]);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((url) => !url.startsWith('https://registry.yarnpkg.com/'))).toEqual([]);
  });
});
