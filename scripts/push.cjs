'use strict';

// Publish a snapshot of local main. Never stage files or modify the working tree.
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const cwd = path.resolve(__dirname, '..');
const env = {...process.env};
const branch = 'refs/heads/main';
const transport = process.platform === 'win32' ? [
  '-c','http.sslBackend=schannel','-c','http.sslVerify=true','-c','http.version=HTTP/1.1',
  '-c','http.lowSpeedLimit=1','-c','http.lowSpeedTime=30',
] : [];

function git(args, allowMissing = false) {
  const r = spawnSync('git', [...transport, ...args], {cwd, env, encoding:'utf8', stdio:['inherit','pipe','inherit']});
  if (r.error?.code === 'ENOENT') throw Error('请先安装 Git for Windows。');
  if (r.error) throw r.error;
  if (allowMissing && r.status === 1) return null;
  if (r.status !== 0) throw Error('git ' + args[0] + ' 执行失败，请查看上方信息。');
  return r.stdout.trim();
}

// Respect Git and environment settings first. Never persist or print proxy credentials.
function useSystemProxy(url) {
  if (process.platform !== 'win32' || !url.startsWith('https://') ||
      env.HTTPS_PROXY || env.https_proxy || env.ALL_PROXY || env.all_proxy ||
      git(['config', '--get-urlmatch', 'http.proxy', url], true) !== null) return;
  const script = "$ErrorActionPreference='Stop'; $u=[uri]$env:ISEEMATH_PUSH_URL; " +
    "$p=[Net.WebRequest]::GetSystemWebProxy(); if ($p) { $a=$p.GetProxy($u); " +
    "if ($a -and $a -ne $u) { $a.AbsoluteUri } }";
  const r = spawnSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',script], {
    cwd, env:{...env, ISEEMATH_PUSH_URL:url}, encoding:'utf8', timeout:20000, windowsHide:true,
  });
  if (r.error || r.status !== 0) throw Error('无法读取系统代理，请检查 Windows 网络设置。');
  if (r.stdout.trim()) env.HTTPS_PROXY = r.stdout.trim();
}

function remoteHead() {
  const result = git(['ls-remote', '--refs', 'origin', branch]);
  const [hash, ref] = result.split(/\s+/);
  if (ref !== branch || !/^[a-f0-9]{40,64}$/.test(hash)) throw Error('无法核实远端 main 分支。');
  return hash;
}

function main() {
  if (git(['rev-parse','--show-prefix']) || git(['branch','--show-current']) !== 'main') {
    throw Error('请在数值工具仓库的 main 分支运行。');
  }
  const origin = git(['remote','get-url','origin']);
  if (git(['remote','get-url','--push','--all','origin']) !== origin) {
    throw Error('origin 的拉取和推送地址不一致，请检查远端设置。');
  }
  const head = git(['rev-parse','--verify',branch]);
  console.log('本地 main  ' + head.slice(0,10) + '  ' + git(['log','-1','--format=%s',head]));
  console.log('目标分支  origin/main');
  console.log('仅推送本地已提交的版本，未提交的修改和新文件会留在本机。');
  useSystemProxy(origin);
  const remote = remoteHead();
  if (remote === head) {
    console.log('远端 main 已是这个版本，无需推送。');
    return;
  }
  // A missing remote commit, a divergent history and a failed check all stop the push.
  const check = spawnSync('git',['merge-base','--is-ancestor',remote,head],{cwd,env});
  if (check.error || check.status !== 0) {
    throw Error('远端含本地没有的提交。请先同步并检查改动，再重试。');
  }
  console.log('本次推送的提交');
  console.log(git(['log','--oneline','--reverse',remote+'..'+head]));
  git(['push','--no-follow-tags','--recurse-submodules=no','origin',head+':'+branch]);
  if (remoteHead() !== head) throw Error('推送后远端版本不同，请检查 GitHub 的提交记录。');
  console.log('推送成功，已核对远端 main  ' + head);
}

try {
  main();
} catch (error) {
  console.error('未确认推送成功。' + error.message);
  process.exitCode = 1;
}
