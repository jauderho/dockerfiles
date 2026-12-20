// Preloaded into every bun process (BUN_OPTIONS in the Dockerfile).
//
// 1. Cluster "online". Node.js sets up a cluster worker at startup, which
// reports "online" to the primary at once. bun does that only when the worker
// loads node:cluster, which xormon's backend worker does not do before it waits
// on the process manager. The manager answers IPC only from workers it has seen
// come online, so without this the backend's requests time out and the manager
// restarts it every 30 s, and the microservices never start.
if (process.env.NODE_UNIQUE_ID) require('node:cluster');

// 2. AOT workers. The process manager forks each worker script with bun; the
// scripts compiled into the AOT program (aot-entry.js) run from it instead:
// bun --aot-program-file=<program> must be the first argument, so it goes first
// in execArgv. The program refuses BUN_OPTIONS --preload, so routed forks get
// it empty (aot-entry.js loads node:cluster itself). Other scripts run as usual.
const AOT_PROGRAM = '/usr/local/lib/xormon-aot';
const AOT_SCRIPT = /\/dist\/(main|metrics-server\/main|tasks-server\/main|health-monitor\/main|netflow-collector\/main)\.js$/;
if (require('node:fs').existsSync(AOT_PROGRAM)) {
  const cluster = require('node:cluster'), cp = require('node:child_process');
  const aotArg = '--aot-program-file=' + AOT_PROGRAM;
  const clusterFork = cluster.fork;
  cluster.fork = function (...a) {
    if (!AOT_SCRIPT.test(String(cluster.settings.exec))) return clusterFork.apply(this, a);
    a[0] = { ...(a[0] || {}), BUN_OPTIONS: '' };
    const execArgv = cluster.settings.execArgv;
    cluster.settings.execArgv = [aotArg, ...(execArgv || [])];
    try { return clusterFork.apply(this, a); } finally { cluster.settings.execArgv = execArgv; }
  };
  const cpFork = cp.fork;
  cp.fork = function (mod, args, opts) {
    if (!Array.isArray(args)) { opts = args; args = []; }
    if (AOT_SCRIPT.test(String(mod))) opts = { ...opts, execArgv: [aotArg, ...((opts && opts.execArgv) || process.execArgv)], env: { ...((opts && opts.env) || process.env), BUN_OPTIONS: '' } };
    return cpFork.call(this, mod, args, opts);
  };
}
