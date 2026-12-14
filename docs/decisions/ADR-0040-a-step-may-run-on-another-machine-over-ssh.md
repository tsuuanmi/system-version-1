---
id: ADR-0040
type: decision
status: accepted
date: 2026-12-14
summary: "The Host may run a step on another Machine it reaches over SSH - a web Account's browser first (only Chrome, its display and its VNC there, CDP over the `ssh` command's own stdio, outputs read by the Host), checks and CLI attempts after the stable release; still one Host and one store, no System server there, pinned host keys, a browser profile moved between Machines and never used on two, and a lost link ending a web attempt that may run again only once a probe shows its browser gone."
related: [ADR-0001, ADR-0007, ADR-0013, ADR-0014, RES-0015, RES-0047, RES-0055]
---

# A step may run on another Machine over SSH

Accepted 2026-12-14. The operator settled these decisions on 2026-12-10 in a grilling session over
[RES-0015](../research/RES-0015-orca-study.md), and on 2026-12-14 in a second one over PROP-0008 (pull request #1270)
changed four of them for the web Runtime: its attempts come first (decision 9), before the stable release but
outside its candidate (decision 10), with a dedicated user in place of the Sandbox (decision 3) and a browser profile
that moves between Machines (decision 8). For checks and CLI attempts the record is unchanged. Implemented so far: a
web Account's browser on a Machine ([how to add one](../operations/machines.md)); nothing else here is.

## Context

- Everything a step needs is on the Host's own computer today: the worktree is added from a local repository path, a
  process is known by its pid and start time, the Sandbox command is built from local paths and hides `~/.ssh`, an
  Account's credential is a local file or an environment value, and outputs are read from a local directory.
- The one recorded reason to leave that computer is its load: on 2026-11-20 the shared machine stood at a load
  average of about 274 on 256 cores and checks timed out ([ADR-0014](ADR-0014-checks-in-tiers-by-event.md)).
- [ADR-0007](ADR-0007-one-long-lived-host.md) is one Host per machine; [ADR-0001](ADR-0001-control-plane-on-dsh.md)
  defers a distributed control plane. No decision speaks of running a process elsewhere.
- Orca, read in RES-0046, does it with a long-lived server installed on the other machine, signs in there by hand,
  runs the agent in no sandbox, trusts an unknown host key on first contact and checks no digest on what comes back.
  One of its rules is System's own rule for an effect of unknown outcome: a command whose channel close was not
  confirmed has not been shown to end.
- Javis OS records a user whose Claude plan account was locked after unattended use on a VPS
  ([RES-0047](../research/RES-0047-javis-os-study.md)); one report, cause not stated.
- A web Runtime attempt runs a headed Chrome on an Xvfb of the Host's own computer
  ([runtime-web](../../packages/runtime-web/README.md)); measured on 2026-12-13 for PROP-0008, about 3 cores and
  2.5 GB of memory each. Its outputs are text the driver reads from the page over CDP: no file comes back.
- A spike on 2026-12-14 (not merged) launched the lock's Chrome on another Machine through Patchright's own
  `launchPersistentContext`, with `executablePath` a wrapper that runs `ssh` and carries the CDP pipe (file
  descriptors 3 and 4) on the command's stdin and stdout: the launch took 0.6 to 1.0 s, a CDP round trip 1.4 ms on
  the local network, and killing the local `ssh` ended Chrome and Xvfb there within 1 s. The cookies of the Host's
  web profiles are encrypted with Chrome's fixed Linux key (prefix `v10`), not one of the Host's keyrings.

## Decision

1. **Purpose.** A step runs on another Machine to take load off the Host's own, and the web Runtime's first use also
   shows that a step runs there at all. Data or hardware that exists only elsewhere, work that goes on while the
   Host's computer is off, and Accounts signed in elsewhere are not reasons this decision serves.
2. **One Host, one store.** The Host stays where it is and owns every Work. The other Machine runs no Host and
   keeps no store; what it holds for a step is disposable.
3. **The Sandbox is required there.** A check or an attempt on another Machine runs in the Sandbox, built on that
   Machine. A Machine that cannot build it is refused when it is added, not at the first step. A web Account's
   browser is the exception, as on the Host, where Chrome runs outside the Sandbox today: on the other Machine it
   runs as a user of its own whose home holds the profiles and the lock's Chrome, and nothing else.
4. **No server on the other Machine.** Each step is one batch `ssh` command the Host starts and watches, as it
   watches a local process. Nothing is installed there to stay: that means no System server, not no browser. A web
   Account's signed-in browser profile, and the browser while it serves attempts, live on its Machine (decision 8
   keeps the credential there; [runtime-web](../../packages/runtime-web/README.md) keeps one profile per Account).
   For the web Runtime only the browser, its Xvfb and, for a sign-in, `x11vnc` run there; the driver, the UI map
   and the reading of outputs stay on the Host. CDP travels on the `ssh` command's own stdin and stdout and VNC on
   another's, so the Machine opens no port. Its Chrome is the version of `chrome.lock.json`, held to the lock's
   sha256, because a newer Chrome upgrades a profile for good and the profile could not move back.
5. **Pinned host keys.** The Host connects only to a host key the operator pinned, with strict checking; an unknown
   or changed key refuses the step. Host names, users and key paths come from config, never from code.
6. **Code and results travel as hashed bundles.** The pinned commit goes over as a `git bundle`; the change comes
   back as a bundle and the other outputs as an archive; the Host hashes what it received before it stores it. No
   path of the other Machine is trusted and no directory is shared. A web attempt carries neither: the Host reads its
   outputs from the page over CDP, so the Artifacts are made on the Host as they are today.
7. **An unknown end is unknown.** When `ssh` ends without the remote command's own exit code, the step's outcome is
   recorded as unknown and it is not run again until a probe of that Machine (its boot ID and a scan for the step's
   processes) shows the command is dead. For a web attempt the end is not unknown: its prompt is an attempt, not an
   Effect (AGENTS.md, operator, 2026-12-14), so a lost link fails the attempt as an Outside failure of the Machine or
   the link and it may run again. Its Account's slot stays taken until the same probe shows that the Chrome on its
   profile is gone, as `gone` and `end` of the WorkerPort say for a local one.
8. **A credential stays on its Machine.** An Account is signed in by hand on the Machine its attempts run on, and
   belongs to that one Machine. The Host sends no token. A web Account's browser profile may move to another
   Machine, by one command that refuses while its attempts run, stops its Chrome, carries the profile over `ssh`,
   compares sha256 on both ends and keeps the old copy renamed until the first attempt there passes; it is never in
   use on two Machines, and it never goes through git or the Artifact store.
9. **The web Runtime first, then checks.** The first use is a web Account's browser on another Machine: the
   measurement in the context puts the load there, and its credential already lives in one directory. Checks come
   next, since they are what the load starved and need no credential; a CLI Worker's attempt comes after them, with
   decision 8.
10. **The web Runtime before the stable release, outside its candidate.** Its Items open now and land on the
    integration branch; a web Account on another Machine is not part of the candidate the gate qualifies, so it
    neither resets the gate nor blocks the release ([stability](../requirements/stability.md)), and the web Runtime
    on the Host stays qualified as it is. Checks and CLI attempts wait for the gate to pass.

## Considered

- **A second Host on the other machine:** two stores and two owners of Work; ADR-0007 exists to avoid that.
- **A long-lived server there, as Orca has:** it exists because a terminal must outlive its client; System's steps
  are batch commands, and a server is one more thing to install, update and trust.
- **A shared directory (NFS, sshfs):** a mutable path between Machines is what the Artifact rule forbids.
- **Trust on first use:** the first connection is the one an attacker would answer.
- **Sending the Account's token for each attempt:** one sign-in used from two addresses, on the report above.
- **Copying a web profile and using both copies:** the same report; moving it keeps one address at a time.
- **The whole web Worker on the other Machine** (PROP-0008, option B): System's code and its version there, results
  carried back as archives, a start receipt; it lets an attempt outlive the link, which a rerun already covers. Taken
  up only if the losses measured on the first Machine cost real quota.
- **Chrome on the Host with its traffic through `ssh -D`, as Orca routes its browser:** the load stays on the Host.
- **A CDP port on the other Machine's loopback, forwarded:** any local user there could reach the signed-in browser;
  the spike showed the pipe works.
- **The other Machine's own Chrome:** a newer one upgrades the profile, which could not come back.
- **Attempts first:** it needs decisions 6 and 8 at once and moves the credential question to the front for a gain
  (model time is not the Host's CPU) smaller than moving the checks. This holds for CLI attempts; a web attempt
  moves its browser's CPU and memory, which is why decision 9 puts it first
  ([RES-0055](../research/RES-0055-host-memory-and-spawn-cost.md) measures the Host's own memory).

## Consequences

- GLOSSARY gains **Machine**; "remote host", "node" and "runner" are not used.
- Two seams already carry a process or a whole attempt (`Spawner`, `WorkerPort`); which one a Machine sits behind is
  for the Items, not for this record.
- A step on another Machine can fail for a new Outside reason (the Machine or the link); it needs a failure kind,
  accepted by readers one release before a producer writes it.
- The Host's computer still carries the store, the Verifiers' bookkeeping and every merge; moving checks does not
  remove it as the single point of failure.
- For the web Runtime a Machine is named in the `runtime-web` row's config and checked when added by a command
  whose JSON names each gap and its fix; an operations page says how to add one, so that an agent can follow it.
  Its Account is seen in `system workers` like any other, unavailable with a reason while its Machine is unreachable.
- A link that drops without closing leaves the other Machine's Chrome running until its `sshd` notices
  (`ClientAliveInterval`); the probe of decision 7 is what frees the slot, not the drop.
- Open: how a Machine is named for checks and how its toolchain is kept equal to the Host's (the check environment
  digest).
