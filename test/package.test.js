import { it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cliPath = fileURLToPath(new URL('../src/cli.js', import.meta.url));
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const pkg = JSON.parse(read('package.json'));

it('should print the package version for --version and exit 0', () => {
  const result = spawnSync(process.execPath, [cliPath, '--version'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.equal(result.stdout, `${pkg.version}\n`);
  assert.equal(result.stderr, '');
});

it('should have a changelog entry for the package version', () => {
  assert.ok(read('CHANGELOG.md').includes(`## [${pkg.version}] - `));
});

it('should have a name npm accepts and publish it publicly', () => {
  // npm refuses the plain name because it is too close to another package, n8nlint.
  assert.equal(pkg.name, '@lorenzespinosa/n8n-lint');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].name, pkg.name);
  // A scoped package is private unless this says otherwise.
  assert.equal(pkg.publishConfig?.access, 'public');
  assert.deepEqual(Object.keys(pkg.bin), ['n8n-lint']);
});

it('should tell people to install the package by its real name', () => {
  for (const file of ['README.md', 'CHANGELOG.md']) {
    assert.ok(read(file).includes(`npm install -g ${pkg.name}`), file);
    assert.doesNotMatch(read(file), /npm install (-g|--save-dev) n8n-lint|npx n8n-lint@/, file);
  }
});
