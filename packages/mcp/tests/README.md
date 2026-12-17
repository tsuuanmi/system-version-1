# @system/mcp tests

Unit tests run with `node --test`; they use fake hosts only (the booted profile is covered by the [smoke tests](../../testing/smoke/README.md)).

- `mcp.test.ts`: `system mcp` through the SDK's MCP client, spawned against a Host served in the test process; the resources,
  subscriptions and notices, and that a client that was away reads `work.events` from its cursor and misses nothing;
- `resources.test.ts`: resource template round trips, oversized JSON resources and caller and operator Work results through the SDK’s in-memory transport.
- `workers-mcp-quota.test.ts`: `workers.list` through MCP returns each account quota.
- `task-projection.test.ts`: `taskOf`, the projection of a Work record onto an MCP Task: a held Work is `working` with a `statusMessage`, named by the Work ID, and the record is not changed.
- `front-release.test.ts`: the stdio front reports unsupported protocol versions for Task polls, and keeps serving when `current` declares no `bin` entry.
