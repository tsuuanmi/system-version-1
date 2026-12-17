# @system/schedule tests

Unit tests run with `node --test`; the booted profile is covered by the [smoke tests](../../testing/smoke/README.md). The carrying functions are tested through `system items carry` in [the CLI's tests](../../cli/tests/README.md).

- `schedule.test.ts`: Schedule files, Pass error handling, pinned selection through restart and retry, Workflow capabilities and deferred Item path conflicts.
- `schedule-naming.test.ts`: the retired name stays out of the tree.
- `work-schedule.test.ts`: Work Schedule position, failed submissions and invalid state.
