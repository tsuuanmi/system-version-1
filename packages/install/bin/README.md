# @system/install scripts

[service.mjs](service.mjs) (typed by [service.d.mts](service.d.mts)) and [update.mjs](update.mjs), with [records.mjs](records.mjs), the hold and the Install record they and the Host share: see the
[package README](../README.md); `bin.ts` of [`@system/cli`](../../cli/README.md) is their caller.
[upgrade-rehearsal.mjs](upgrade-rehearsal.mjs) is the `upgrade` check of the repository's stored config (ADR-0052; its checks come from `--config <file>` or the Host's approved config, and the rehearsal stores an altered copy on the last release's Host):
it runs an update from the last release to the commit under check in temporary homes. Like the operator's Host, it first migrates the install's repository to the Host's store (`items.migrate`, ADR-0049) on the last release's Host;
[build-lock.mjs](build-lock.mjs) is the lock of its release cache (a waiter goes on while the builder's process lives).
