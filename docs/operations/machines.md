---
type: operations
status: active
reviewed: 2026-12-14
summary: How to add a Machine, another computer a web Account's browser runs on over ssh, and how to check it.
related: [operations/accounts-and-workers, decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh]
---

# Adding a Machine

Part of the [runbook](runbook.md). A **Machine** is another computer a web Account's Chrome and its display run on, reached
only over `ssh` ([ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md)). The Host stays where it is:
it drives that Chrome over a pipe carried by one `ssh` command, so nothing on the Machine listens on a port and no System
code runs there. Only a web Account can use a Machine; checks and CLI attempts cannot yet.

What the Machine needs: a user of its own (its home holds the profiles and the lock's Chrome and nothing else), `sshd`,
`Xvfb`, `x11vnc`, `flock` (util-linux), `dpkg-deb` and, for a sign-in, `perl`, and `curl` (or `wget`) with `sha256sum` when Chrome is not there yet. The
Machine's own Chrome is never used: the lock's Chrome ([chrome.lock.json](../../packages/runtime-web/chrome.lock.json)) is
unpacked under the Machine's home, because a newer Chrome upgrades a profile for good.

Every name below in `<angle brackets>` is yours: no address, user or company is part of the repository.

## 1. A key and the host key, on the Host

```sh
mkdir -p "$DSH_HOME/system/machines" && chmod 700 "$DSH_HOME/system/machines"
ssh-keygen -t ed25519 -N '' -f "$DSH_HOME/system/machines/<name>.key"
```

The Host connects only to a host key you pinned, with strict checking; an unknown or changed key refuses the Machine. Pin it
from a source you trust (the Machine's console, or the fingerprint you compare with `ssh-keygen -lf`), not from the network alone:

```sh
ssh-keyscan -p <port> <host> > "$DSH_HOME/system/machines/<name>.known_hosts"
ssh-keygen -lf "$DSH_HOME/system/machines/<name>.known_hosts"     # compare with the Machine's own key
```

## 2. The user, on the Machine (the one `sudo` step)

As a user with `sudo` on the Machine, once:

```sh
sudo apt install xvfb x11vnc util-linux dpkg curl coreutils openssh-server
sudo adduser --disabled-password --gecos '' <user>
```

`<user>` is the user the profiles and Chrome belong to; give it nothing else (no `sudo`, no other credentials). Its home is
the `home` of the config below, an absolute directory such as `/home/<user>/system`; System creates it.

## 3. Let the Host in

```sh
ssh-copy-id -i "$DSH_HOME/system/machines/<name>.key.pub" -p <port> <user>@<host>
```

Then check that the call the Host makes works (`BatchMode` never asks a question, so it fails instead of prompting):

```sh
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$DSH_HOME/system/machines/<name>.known_hosts" \
    -i "$DSH_HOME/system/machines/<name>.key" -p <port> <user>@<host> true
```

## 4. The config row

In the profile's patch (`$DSH_HOME/profiles/system/cordis.patch.yml`), on the `runtime-web` row
([the web account](accounts-and-workers.md#the-web-account)): list the Machine, and give an Account its `machine`:

```yaml
- id: runtime-web
  disabled: false
  config:
    machines:
      - name: <name>
        ssh:
          host: <host>
          user: <user>
          port: <port>                                        # optional
          identityFile: machines/<name>.key                   # relative to $DSH_HOME/system unless absolute
          knownHostsFile: machines/<name>.known_hosts
        home: /home/<user>/system                             # absolute, on the Machine
    accounts:
      - ref: web/chatgpt/<account>
        site: chatgpt
        capabilities: [research]
        machine: <name>                                       # absent: the browser runs on this computer
```

The Account's profile is `<home>/web/<site>/<account>` on the Machine, with its lock file `<home>/web/<site>/<account>.lock` beside
it; `profileDir` and `chromePath` name places on this computer and are refused with a `machine`. The `ssh` program is found on
`PATH`; the host, user and key come only from this config. Restart the Host.

## 5. Check it: `system workers`

```sh
system workers
```

The Account shows `registering` while the Host probes its Machine over one `ssh` call (the probe prints JSON, and nothing is read
from English text), then `available`, or `unavailable` with a reason that names each gap and the command that fixes it:

```
web/chatgpt/<account>   unavailable   machine <name> (<user>@<host>) is not ready: x11vnc is not installed (fix: sudo apt install x11vnc)
```

The probe checks `Xvfb`, `x11vnc`, `flock`, `dpkg-deb`, that `home` can be written, and the lock's Chrome under
`<home>/browsers/google-chrome/<version>`. A Chrome that is missing is fetched by the probe, held to the lock's sha256 and unpacked
there; a package that does not match the lock is not unpacked. Fix each gap it names, restart the Host, and run `system workers` again
until the Account is `available`. An agent follows these steps in order and stops at the first refusal it cannot fix without `sudo`.

## What happens at run time

- A session of the Account starts its Xvfb and Chrome with one `ssh` command that holds a `flock` on the lock file for as long as anything it
  started lives. A lock that is held (a Chrome of this Account is already running there) refuses the launch, as a held profile does on
  the Host; Chrome's `SingletonLock` is removed only while that flock is held.
- When the `ssh` ends, the Chrome is dead and the open attempts fail as an Outside failure, kind `adapter`, cause `machine-link`; the step
  may run again. The Account's slot stays taken until the Machine's flock can be taken (the Host asks over `ssh`).
- A link that drops without closing leaves the Machine's Chrome running until its `sshd` notices (`ClientAliveInterval` on the Machine);
  the flock probe, not the drop, frees the slot.
- Checks and CLI attempts on a Machine are not available yet; a web Account's profile moves with `system workers move` (below).

## Signing in an Account on a Machine

The same commands as for a local Account ([the web account](accounts-and-workers.md#the-web-account)); they take the whole browser and are
refused while an attempt of the Account runs, and the Account's profile is the Machine's.

- `system workers login <ref> --remote`: Xvfb, the lock's Chrome and `x11vnc -inetd` run on the Machine under the profile's flock; the
  VNC stream is carried on the stdin and stdout of an `ssh` command, and noVNC is served on the Host, so the tunnel and the address
  are the ones the command prints for a local Account. Save, Cancel, expiry and the browser closing end everything on the Machine
  and the flock is free again; an `ssh` that drops ends the sign-in as not signed in, and the Account stays as it was. `x11vnc -inetd`
  needs a socket and `sshd` gives pipes, so the Machine also needs `perl` (perl-base, installed on Debian and Ubuntu).
- `system workers login <ref> --cookies <file>`: the file is read on the Host and never copied to the Machine; only the cookies reach the
  Machine's Chrome, over the CDP pipe of its `ssh` command. A sign-in by hand in a window (neither flag) needs a display on this
  computer and is refused for a Machine's Account.

## Moving an Account's profile

`machine:` says where an Account runs. Change it (to a Machine, to another, or remove it for the Host) and the Account is `unavailable`
until its profile is there: it is never started on an empty profile when another place of the row holds a signed-in one, and its reason
names that place and the command. A profile is moved, never copied, so it is never in use in two places.

1. Change `machine:` of the Account in the row's config.
2. Restart the row with nothing in flight (`system workers` shows the Account `unavailable` and the place the profile is on).
3. `system workers move <ref>` (`--json` for the report: `{ moved, ref, from, to, sha256, kept }`). Only the operator's CLI sends it
   (`workers.move`); `system mcp` does not offer it, as a profile is a credential.
4. Run one research Work on the Account and check it is signed in.
5. Delete the `<name>.moved-<time>` copy the move left beside the old profile (`kept` in the report).

The move refuses while an attempt or a sign-in of the Account runs, while the source's or the destination's lock is held (Chrome's
profile lock on the Host, the flock on a Machine), and when the destination's Chrome is not the lock's version, because a newer Chrome
upgrades a profile for good. It packs the profile (`tar`) under the source's lock, sends it through the Host over `ssh` (BatchMode, the
pinned key), compares the `sha256` of the archive at both ends, renames the source to `<name>.moved-<ISO time>` (never deletes it), and
unpacks under the destination's flock without Chrome's `SingletonLock` files; a failed unpack puts the source back. The profile goes
through no git, Artifact or log. CLI Accounts are not moved.
