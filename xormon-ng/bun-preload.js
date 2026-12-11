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
// scripts compiled into the AOT executable (aot-entry.js) run that instead.
// The executable has no bun CLI, so it cannot fork itself; the manager stays on
// bun and only its forks are redirected. cluster.fork takes the program from
// process.execPath, child_process.fork from its execPath option. The executable
// refuses BUN_OPTIONS --preload, so routed forks get it empty (aot-entry.js
// loads node:cluster itself). Any other script still runs on bun.
const AOT_EXE = '/usr/local/lib/xormon-aot';
const AOT_SCRIPT = /\/dist\/(main|metrics-server\/main|tasks-server\/main|health-monitor\/main|netflow-collector\/main)\.js$/;
if (require('node:fs').existsSync(AOT_EXE)) {
  const cluster = require('node:cluster'), cp = require('node:child_process');
  const clusterFork = cluster.fork;
  cluster.fork = function (...a) {
    if (!AOT_SCRIPT.test(String(cluster.settings.exec))) return clusterFork.apply(this, a);
    a[0] = { ...(a[0] || {}), BUN_OPTIONS: '' };
    const execPath = process.execPath;
    process.execPath = AOT_EXE;
    try { return clusterFork.apply(this, a); } finally { process.execPath = execPath; }
  };
  const cpFork = cp.fork;
  cp.fork = function (mod, args, opts) {
    if (!Array.isArray(args)) { opts = args; args = []; }
    if (AOT_SCRIPT.test(String(mod))) opts = { ...opts, execPath: AOT_EXE, env: { ...((opts && opts.env) || process.env), BUN_OPTIONS: '' } };
    return cpFork.call(this, mod, args, opts);
  };
}
