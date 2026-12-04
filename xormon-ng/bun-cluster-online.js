// Preloaded into every bun process (BUN_OPTIONS in the Dockerfile).
//
// Node.js sets up a cluster worker at startup, which reports "online" to the
// primary at once. bun (1.4.5) does that only when the worker loads
// node:cluster, which xormon's backend worker does not do before it waits on
// the process manager. The manager answers IPC only from workers it has seen
// come online, so without this the backend's requests time out and the manager
// restarts it every 30 s, and the microservices never start.
if (process.env.NODE_UNIQUE_ID) require('node:cluster');
