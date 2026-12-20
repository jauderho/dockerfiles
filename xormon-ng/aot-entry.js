// Entry point of the AOT program (/usr/local/lib/xormon-aot), which bun runs
// with --aot-program-file. It is built in place in server-nest, so the requires
// below are compiled in and every other module still loads from its path on disk.
// bun-preload.js routes the process manager's forks of these scripts here, with
// the arguments bun would get:
// [--require <workerPreload.js>] [--trace-warnings] <script>.
require('node:cluster'); // bun reports a cluster worker "online" only once it loads node:cluster
// The backend starts extra metrics-server and tasks-server workers by os.cpus(),
// which counts the host's cores; count only the CPUs the container may use.
const os = require('node:os'), hostCpus = os.cpus;
let cpuLimit = os.availableParallelism(); // cpuset (--cpuset-cpus)
try {
  const [quota, period] = require('node:fs').readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(' ');
  if (quota !== 'max') cpuLimit = Math.min(cpuLimit, Math.max(1, Math.ceil(quota / period))); // --cpus
} catch {}
os.cpus = () => hostCpus().slice(0, cpuLimit);
const args = process.argv.slice(2);
const script = args.find((a) => /\/dist\/.+\.js$/.test(a) && !a.endsWith('/workerPreload.js'));
if (!script) throw new Error('xormon-aot: no worker script in ' + JSON.stringify(args));
process.argv = [process.execPath, script];
if (process.env.XORMON_AOT_SELFTEST) {
  // the Dockerfile's build check: report back over IPC instead of starting the worker
  process.send({ execPath: process.execPath, script }, () => process.exit(0));
} else {
  if (args.some((a) => a.endsWith('/workerPreload.js'))) require('./dist/process-manager/workerPreload.js');
  switch (script.replace(/^.*\/dist\//, 'dist/')) {
    case 'dist/main.js': require('./dist/main.js'); break;
    case 'dist/metrics-server/main.js': require('./dist/metrics-server/main.js'); break;
    case 'dist/tasks-server/main.js': require('./dist/tasks-server/main.js'); break;
    case 'dist/health-monitor/main.js': require('./dist/health-monitor/main.js'); break;
    case 'dist/netflow-collector/main.js': require('./dist/netflow-collector/main.js'); break;
    default: throw new Error('xormon-aot: no compiled entry for ' + script);
  }
}
