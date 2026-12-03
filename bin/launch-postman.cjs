#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { run, resourcesAt } = require('./postman-zh-cn.cjs');

async function launch(args = process.argv.slice(2), dependencies = {}) {
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log('launch.bat [--path <Postman/app-*/resources目录>]\n默认每次查找最新版本；未汉化才备份安装，已汉化则校验后跳过。');
    return;
  }
  if (args.length && (args.length !== 2 || args[0] !== '--path' || !args[1] || args[1].startsWith('--'))) {
    throw Error('只支持 --path <Postman/app-*/resources目录>');
  }
  const root = args[1] || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Postman'));
  if (!root) throw Error('未设置 LOCALAPPDATA；请使用 --path 指定安装目录');
  const resources = fs.realpathSync(resourcesAt(root));
  const executable = path.join(path.dirname(resources), 'Postman.exe');
  if (!fs.statSync(executable).isFile()) throw Error('所选版本缺少 Postman.exe，未安装或启动');
  // Pin both preparation and launch to the same discovered version. Never start the
  // official updater/root launcher, which might switch to an unchecked new version.
  (dependencies.prepare || run)(['--ensure-installed', '--path', resources]);
  await new Promise((resolve, reject) => {
    const child = (dependencies.spawn || spawn)(executable, [], {
      cwd: path.dirname(executable), detached: true, stdio: 'ignore', windowsHide: false
    });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
  console.log('已启动中文 Postman：' + executable);
}

if (require.main === module) {
  launch().catch(error => {
    console.error('启动失败：' + error.message);
    console.error('未强制关闭任何进程。请保留原包与备份；如 Postman 正在运行，请完全退出后重试。');
    process.exitCode = 1;
  });
}
module.exports = { launch };
