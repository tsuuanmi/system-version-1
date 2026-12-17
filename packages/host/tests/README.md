# @system/host tests

Unit tests run with `node --test`.

- `serve.test.ts`: `serveHost` refuses a path that is not a socket and one that is too long, makes the operator socket's directory mode 0700, and closes the core even on upgrade handoff failure (the running process is in [smoke](../../testing/smoke/README.md));
- `workflow-file.test.ts`: a used Workflow file is read at the input Task's base commit, else beside the Host's code;
- `release-holds.test.ts`: an unknown release commit is checked again without switching the running checkout;
- `workers-view.test.ts`: the Workers view over the capability registry;
- `missing-service.test.ts`: `run()` without the `work` row names the missing service;
- `unload.test.ts`: one connection follows credential row removal and replacement; disposing the Host row closes both sockets and releases the lock.
