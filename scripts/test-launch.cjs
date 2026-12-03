'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const childProcess = require('node:child_process');
const { pack, hash } = require('../lib/asar.cjs');

// Never inspect or change the host Postman. All process checks and application
// spawns are simulated; archives live in a newly created OS temporary directory.
let running = false;
const originalExec = childProcess.execFileSync;
childProcess.execFileSync = (command, args, options) => {
  if (command === 'tasklist.exe' || command === 'ps') {
    return running ? (process.platform === 'win32' ? '"Postman.exe","123"' : 'Postman') : '';
  }
  throw Error('Unexpected external command: ' + command);
};
const { run, resourcesAt } = require('../bin/postman-zh-cn.cjs');
const { launch } = require('../bin/launch-postman.cjs');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'postman-zh-launch-test-'));
function fixture(name) {
  const root = path.join(temporary, name);
  const resources = path.join(root, 'app-12.39.5', 'resources');
  fs.mkdirSync(resources, { recursive: true });
  const header = { files: {} };
  const entries = ['main.js', 'preload.js', 'preload_desktop.js'].map(name => {
    const entry = { offset: '0', size: 0 };
    header.files[name] = entry;
    return { path: name, entry, data: Buffer.from('"use strict";\nvoid 0;\n') };
  });
  fs.writeFileSync(path.join(resources, 'app.asar'), pack({ header, entries }, new Map()));
  fs.writeFileSync(path.join(path.dirname(resources), 'Postman.exe'), 'test placeholder, not executable');
  return { root, resources, asar: path.join(resources, 'app.asar') };
}
async function main() {
  const first = fixture('first install');
  const original = fs.readFileSync(first.asar);
  const installed = run(['--ensure-installed', '--path', first.root]);
  assert.equal(installed.skipped, false);
  const backup = path.join(first.resources, '.postman-zh-cn-backup');
  assert.deepEqual(fs.readFileSync(path.join(backup, 'app.asar')), original);
  const patchedHash = hash(fs.readFileSync(first.asar));
  assert.notEqual(patchedHash, hash(original));
  const before = fs.statSync(first.asar).mtimeMs;
  running = true;
  assert.equal(run(['--ensure-installed', '--path', first.root]).skipped, true);
  assert.equal(fs.statSync(first.asar).mtimeMs, before);
  assert.equal(hash(fs.readFileSync(first.asar)), patchedHash);
  console.log('PASS first install backs up; repeated/running patched launch skips writes');

  const blocked = fixture('running unpatched');
  const untouched = hash(fs.readFileSync(blocked.asar));
  assert.throws(() => run(['--ensure-installed', '--path', blocked.root]), /退出 Postman/);
  assert.equal(hash(fs.readFileSync(blocked.asar)), untouched);
  assert.equal(fs.existsSync(path.join(blocked.resources, '.postman-zh-cn-backup')), false);
  running = false;
  console.log('PASS running unpatched app is preserved without terminating a process');

  fs.writeFileSync(path.join(first.resources, 'postman-zh', 'pm-main-cn.js'), 'tampered');
  assert.throws(() => run(['--ensure-installed', '--path', first.root]), /备份记录不一致/);
  assert.equal(hash(fs.readFileSync(first.asar)), patchedHash);
  console.log('PASS inconsistent installation is rejected without replacing ASAR');

  const corrupt = fixture('corrupt recovery copy');
  run(['--ensure-installed', '--path', corrupt.root]);
  const corruptPatchedHash = hash(fs.readFileSync(corrupt.asar));
  fs.writeFileSync(path.join(corrupt.resources, '.postman-zh-cn-backup', 'app.asar'), 'damaged backup');
  assert.throws(() => run(['--ensure-installed', '--path', corrupt.root]), /备份校验失败/);
  assert.equal(hash(fs.readFileSync(corrupt.asar)), corruptPatchedHash);
  const interrupted = fixture('interrupted transaction');
  fs.writeFileSync(path.join(interrupted.resources, '.postman-zh-cn.lock'), 'fixture lock');
  assert.throws(() => run(['--ensure-installed', '--path', interrupted.root]), /Interrupted transaction/);
  assert.deepEqual(fs.readFileSync(interrupted.asar), original);
  const unsupported = fixture('unsupported upstream');
  fs.writeFileSync(unsupported.asar, 'unsupported archive');
  assert.throws(() => run(['--ensure-installed', '--path', unsupported.root]), /ASAR/);
  assert.equal(fs.readFileSync(unsupported.asar, 'utf8'), 'unsupported archive');
  assert.equal(fs.existsSync(path.join(unsupported.resources, '.postman-zh-cn-backup')), false);
  console.log('PASS corrupt backup, interrupted transaction and unsupported archive preserve current files');

  let spawned = 0;
  const latest = fixture('latest version');
  const older = path.join(latest.root, 'app-9.99.0', 'resources');
  fs.mkdirSync(older, { recursive: true });
  fs.writeFileSync(path.join(older, 'app.asar'), original);
  assert.equal(resourcesAt(latest.root), latest.resources);
  await launch(['--path', latest.root], {
    prepare(args) { assert.deepEqual(args, ['--ensure-installed', '--path', fs.realpathSync(latest.resources)]); },
    spawn(executable, args, options) {
      spawned++;
      assert.equal(executable, path.join(path.dirname(fs.realpathSync(latest.resources)), 'Postman.exe'));
      assert.deepEqual(args, []);
      assert.equal(options.detached, true);
      const child = new EventEmitter();
      child.unref = () => {};
      process.nextTick(() => child.emit('spawn'));
      return child;
    }
  });
  assert.equal(spawned, 1);
  await assert.rejects(launch(['--path', latest.root], {
    prepare() { throw Error('simulated preparation failure'); },
    spawn() { throw Error('Must never launch after preparation failure'); }
  }), /simulated preparation failure/);
  await assert.rejects(launch(['--path', latest.root], {
    prepare() {},
    spawn() {
      const child = new EventEmitter();
      process.nextTick(() => child.emit('error', Error('simulated spawn failure')));
      return child;
    }
  }), /simulated spawn failure/);
  await assert.rejects(launch(['--restore']), /只支持/);
  console.log('PASS latest version is pinned; preparation/spawn errors are reported safely');
  console.log('All isolated launch tests passed. Fixtures retained at: ' + temporary);
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => { childProcess.execFileSync = originalExec; });
