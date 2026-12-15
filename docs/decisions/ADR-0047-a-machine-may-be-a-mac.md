---
id: ADR-0047
type: decision
status: proposed
date: 2026-12-15
summary: "Proposed, not accepted: a Machine of ADR-0040 may run macOS on Apple silicon itself, not a Linux virtual machine; the Host stays on Linux and nothing of System is installed or kept running on the Mac; a spike first shows that a headed Chrome started over `ssh` as the Machine's own user reaches a display; then the web Runtime, then checks and CLI attempts in a Seatbelt Sandbox after the stable release."
related: [ADR-0007, ADR-0016, ADR-0023, ADR-0040, RES-0047, RES-0059]
---

# A Machine may be a Mac

**Proposed 2026-12-15; not accepted, not implemented.** The operator has an idle Mac Mini (M4, Apple silicon) and chose
on 2026-12-15 to use it as macOS itself rather than through a Linux virtual machine
([RES-0059](../research/RES-0059-user-needs-and-external-tools.md#the-mac-mini) compares both). This record says what
ADR-0040 assumed about Linux and what each assumption becomes on a Mac, so the operator can accept, change or reject it.

## Context

- [ADR-0040](ADR-0040-a-step-may-run-on-another-machine-over-ssh.md) lets the Host run a step on another Machine over
  one batch `ssh` command, with no System server there, pinned host keys and the Sandbox required there. It names no
  operating system, but everything built for it is Linux:
  - `packages/runtime-web/src/machine.ts` (at `59c047c`) takes `CHROME_LOCK.packages['linux-x64']` for every Machine,
    unpacks Chrome with `dpkg-deb`, runs it on `Xvfb`, serves sign-in through `x11vnc` bridged by `perl`, takes locks with
    `flock` (util-linux), finds the holders of a lock through `/proc`, and hashes with `sha256sum`;
  - the Sandbox of a CLI attempt is bubblewrap through DSH's `dsh-sandbox-local` ([ADR-0016](ADR-0016-the-gate-is-enforced-by-reachability.md), [ADR-0023](ADR-0023-the-sandbox-is-dshs-sandbox-local-with-a-local-patch.md));
  - the probe of an unknown end (ADR-0040 decision 7) reads a boot ID, on Linux `/proc/sys/kernel/random/boot_id`.
- The Host itself is Linux-only (`packages/work/src/host-lock.ts`, `packages/schedule/src/lock.ts` use abstract Unix
  sockets) and stays where it is: this record does not move it.
- macOS ships `sandbox-exec` (Seatbelt). Its manual page has called it deprecated for years, yet Claude Code and Codex
  use it on macOS today, and Anthropic's
  [sandbox-runtime](https://github.com/anthropic-experimental/sandbox-runtime) (Apache-2.0, `srt`, head `6424f933` read
  2026-12-15) wraps a command in a generated Seatbelt profile on macOS and in bubblewrap on Linux, with network through
  a local proxy. Nothing of it was run here.
- A headed Chrome on macOS draws through WindowServer, which serves the user logged in at the console. Whether a
  Chrome started from an `ssh` command, as a user that is not logged in at the console, gets a window at all was
  **not checked**; it decides whether the web Runtime can run on a Mac without a person logged in there.

## Decision (proposed)

1. **A Machine may run macOS on Apple silicon.** Its platform key is `darwin-arm64`. Everything ADR-0040 says holds:
   one Host on Linux and one store, one batch `ssh` per step, pinned host keys, credentials signed in by hand on the
   Machine, hashed bundles in and out.
2. **Nothing of System runs on the Mac between steps.** No `launchd` agent or daemon: ADR-0040 decision 4 already
   rules out a server there, so the Host's `systemd` service has no Mac counterpart to build.
3. **First a spike, not code.** One test on the Mac Mini, by hand: as the Machine's own user, over `ssh` with no one
   logged in at the console, start the locked Chrome (`--user-data-dir` in that user's home), drive it over the CDP pipe
   as ADR-0040's spike did, and take a screenshot of a page. If it fails, record what macOS needs (automatic login of
   that user, or the user being the console user) and bring it back to the operator before decision 4.
4. **The web Runtime first** (ADR-0040 decision 9). Changes, all in `@system/runtime-web`:
   - `chrome.lock.json` gains a `darwin-arm64` package (Google's signed macOS Chrome at the lock's version, with its
     sha256), unpacked without `dpkg-deb`;
   - `machine.ts` picks the package by the Machine's `uname -sm`, not a constant;
   - no `Xvfb`: Chrome uses the Mac's own display; sign-in goes through macOS Screen Sharing (its VNC) reached over
     an `ssh` tunnel, not `x11vnc`;
   - `flock`, the `/proc` scan and `sha256sum` get Mac counterparts that the add-Machine check names when absent
     (for example `shasum -a 256`, `lsof` for the holders of a lock file); which ones is for the Item, by test.
5. **Checks and CLI attempts after the stable release** (ADR-0040 decision 10), in a Seatbelt Sandbox whose policy is
   ADR-0023's allowlist (home hidden, `$DSH_HOME/system` hidden, read-only and single-file roots, the worktree
   writable). Before writing a profile generator, `srt` is tried as the library that builds it (reuse first, RES-0059);
   a test on the Mac asserts that the Sandbox refuses `~/.ssh` and the Account's credential of another Account.
6. **A check on a Mac is not a check on Linux.** A check's verdict may differ by operating system, so a Mac Machine is
   not given checks of a repository until that repository's checks name macOS as a platform they hold on; the
   ADR-0040 open question of a check environment digest decides it.
7. **The unknown-end probe** reads the Mac's boot ID from `sysctl kern.bootsessionuuid` and scans processes with
   `ps`; both are machine-readable values, not English text.

## Considered

- **A Linux virtual machine on the Mac** (RES-0059): no new decision and the Linux code as it is, plus a
  `linux-arm64` Chrome. The operator chose macOS itself (2026-12-15).
- **A second Host on the Mac:** two stores, against [ADR-0007](ADR-0007-one-long-lived-host.md).
- **No Sandbox on the Mac for CLI attempts:** against ADR-0040 decision 3.
- **Headless Chrome on the Mac to avoid the display question:** the web Runtime runs a headed Chrome on purpose; a
  change there is the web Runtime's own decision, not this one.

## Consequences

- Items, once accepted (Item IDs come from the Host, [ADR-0041](ADR-0041-the-host-allocates-item-ids.md)): the spike
  of decision 3; `darwin-arm64` in the lock and the platform pick; the Mac counterparts of the shell steps and the
  add-Machine check; the Seatbelt Sandbox with `srt` tried first; the checks rule of decision 6.
- GLOSSARY's **Machine** gains "Linux or macOS" when an Item ships the first Mac step, not before.
- [machines.md](../operations/machines.md) gains a macOS section with that Item.
- Risk: an Account signed in on the Mac and used unattended; [RES-0047](../research/RES-0047-javis-os-study.md) records
  one Account locked after unattended use on a server (cause not stated).
