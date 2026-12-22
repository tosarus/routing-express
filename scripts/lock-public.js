/**
 * Points every package URL in yarn.lock to the public registry.
 *
 * Installing through a private registry mirror writes the mirror's URLs into
 * yarn.lock, where they don't work for anyone without access to it. Versions and
 * integrity hashes are left untouched.
 */
const fs = require('fs');
const path = require('path');

const PUBLIC_REGISTRY = 'https://registry.yarnpkg.com/';
const lockPath = path.join(__dirname, '..', 'yarn.lock');

let count = 0;
const lock = fs.readFileSync(lockPath, 'utf8');
// <any registry>/[@scope/]name/-/file.tgz#hash
const result = lock.replace(
  /(^ {2}resolved ")(https?:\/\/[^"]*?\/)((?:@[^/"]+(?:\/|%2f))?[^/"@]+\/-\/[^/"]+")/gim,
  (match, start, registry, file) => {
    if (registry === PUBLIC_REGISTRY) {
      return match;
    }
    count++;
    return start + PUBLIC_REGISTRY + file.replace(/%2f/i, '/');
  }
);

if (count > 0) {
  fs.writeFileSync(lockPath, result);
}
console.log(`yarn.lock: ${count} URL(s) changed to ${PUBLIC_REGISTRY}`);
