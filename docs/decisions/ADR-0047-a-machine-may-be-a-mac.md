---
id: ADR-0047
type: decision
status: proposed
date: 2026-12-15
summary: "Proposed, not accepted: a Machine of ADR-0040 may run macOS on Apple silicon itself; the policy (Linux Host and one store, one batch `ssh` per step with pinned keys, nothing of System kept on the Mac, every step confined, a macOS pass never standing for Linux) is split from seven spike gates (display over `ssh`, Keychain, Screen Sharing tunnel, boot identity and unknown end, signed Chrome, Sandbox negatives, cleanup) and from candidate mechanics that wait for them."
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

The record is split as the review of 2026-12-15 on pull request #1391 asked (finding 3): a policy that holds whatever
the spike finds, gates the spike must pass, and mechanics that are candidates until their gate passes. Accepting this
ADR would accept the policy and the gates, not the mechanics.

### Policy

1. **A Machine may run macOS on Apple silicon** (platform key `darwin-arm64`). Everything ADR-0040 decides holds for it.
2. **The Host stays on Linux, with one authoritative store.** This record does not port the Host; its Linux-only
   locks (`packages/work/src/host-lock.ts`, `packages/schedule/src/lock.ts`) stay as they are.
3. **One batch `ssh` per step, pinned host keys, nothing of System between steps.** No `launchd` agent or daemon on
   the Mac (ADR-0040 decision 4).
4. **A step on the Mac runs confined.** A web Account's Chrome as the Machine's own user, as on a Linux Machine; a
   check or CLI attempt in a Sandbox that passes the negative tests of gate G6. No Sandbox, no checks or CLI attempts.
5. **A pass on macOS is evidence about macOS.** A verdict from a check run on the Mac is recorded with its platform and
   never stands for Linux; a repository's checks run on a Mac only where the repository says they hold there
   (ADR-0040's open question of a check environment digest).
6. **The same order as ADR-0040 decision 9 and 10.** The web Runtime first; checks and CLI attempts after the stable
   release. Each step waits for its gates.

### Spike gates (each a test on the Mac Mini, recorded with its output before any Item is written for it)

What a gate records in this public repository is its command, exit status and structured result. No cookie, key,
token, host name, address or account name of the operator's goes into a commit, a pull request or an Artifact
that is published.

- **G1 Display.** As the Machine's own user, over `ssh`, with nobody logged in at the console, the locked Chrome
  starts headed, reaches WindowServer, is driven over the CDP pipe and takes a screenshot. If it needs that user to be
  logged in at the console (automatic login), the gate records it and the operator decides before G2.
- **G2 Credential store.** Chrome on macOS encrypts cookies with a key in the user's login Keychain ("Chrome Safe
  Storage"), not Linux's fixed key. The gate shows the Keychain is unlocked for an `ssh` session of that user, and
  whether a profile can move between a Linux and a Mac Machine (ADR-0040 decision 8); if it cannot, a web Account on
  the Mac is signed in there and never moved.
- **G3 Sign-in channel.** macOS Screen Sharing is reachable only through an `ssh` tunnel to loopback, never on the
  network; the gate shows a connection from another address is refused, and that the channel is closed after sign-in.
- **G4 Identity and end.** A boot or session identity readable as a value (for example `sysctl kern.bootsessionuuid`)
  and a process scan as structured output; the gate kills the local `ssh` mid-step and shows the probe of ADR-0040
  decision 7 finds the Chrome gone or still there, with no blind retry and the Account's slot held until it is gone.
- **G5 Chrome artifact.** The `darwin-arm64` Chrome comes from Google, is held to a sha256 in the lock, and its code
  signature verifies (`codesign --verify`) before first use; a mismatch refuses the Machine.
- **G6 Sandbox negatives.** Before any check or CLI attempt: tests on the Mac show the Sandbox refuses reading
  `~/.ssh`, another Account's credential, the Host state directory and the hooks and config of the repository, and
  refuses writes outside the attempt's worktree, matching `packages/runtime-cli/tests/sandbox.test.ts:171` on Linux.
  Network: the Linux Sandbox reaches the network today (same test); the Mac matches it, and limiting it would be a
  decision of its own. Seatbelt is not assumed equal to bubblewrap; only these tests say what it holds.
- **G7 Cleanup.** After a step ends, cleanly or not, no Chrome, Screen Sharing session or temporary home of the step
  is left; shown by the same scan as G4.

### Candidate mechanics (not decided; each waits for its gate)

- `chrome.lock.json` gains a `darwin-arm64` package, unpacked without `dpkg-deb` (G5).
- `packages/runtime-web/src/machine.ts` picks the package by the Machine's `uname -sm` instead of `linux-x64` (line 75 at
  `59c047c`).
- No `Xvfb` or `x11vnc`: the Mac's own display and Screen Sharing (G1, G3).
- Mac counterparts of `flock`, the `/proc` scan and `sha256sum`, named by the add-Machine check when absent (G4).
- The Sandbox through Anthropic's `sandbox-runtime` (`srt`) as a library before a profile generator of System's own
  (G6; reuse first, RES-0059).

## Considered

- **A Linux virtual machine on the Mac** (RES-0059): no new decision and the Linux code as it is, plus a
  `linux-arm64` Chrome. The operator chose macOS itself (2026-12-15); that is a preference, not evidence that macOS
  works: the gates are the evidence, and none has run.
- **A second Host on the Mac:** two stores, against [ADR-0007](ADR-0007-one-long-lived-host.md).
- **No Sandbox on the Mac for CLI attempts:** against ADR-0040 decision 3.
- **Headless Chrome on the Mac to avoid the display question:** the web Runtime runs a headed Chrome on purpose; a
  change there is the web Runtime's own decision, not this one.

## Consequences

- Items, once accepted (Item IDs come from the Host, [ADR-0041](ADR-0041-the-host-allocates-item-ids.md)): one for the
  spike gates G1 to G5 and G7; then one per candidate mechanic whose gate passed; G6 and the Sandbox after the stable
  release.
- GLOSSARY's **Machine** gains "Linux or macOS" when an Item ships the first Mac step, not before.
- [machines.md](../operations/machines.md) gains a macOS section with that Item.
- Risk: an Account signed in on the Mac and used unattended; [RES-0047](../research/RES-0047-javis-os-study.md) records
  one Account locked after unattended use on a server (cause not stated).
