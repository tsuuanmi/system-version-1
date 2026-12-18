---
type: operations
status: active
reviewed: 2026-12-14
summary: How to add a Machine, another computer a web Account's browser runs on over ssh, and how to check it.
related: [operations/accounts-and-workers]
decided-by: [ADR-0040]
covers: [packages/runtime-web/src/machine.ts]
---

# Adding a Machine

Part of the [runbook](README.md). A **Machine** runs a web Account's Chrome
and display, not checks or CLI attempts. The Host controls Chrome through one
`ssh` pipe: no System code or extra listening port on the Machine
([ADR-0040](../decisions/ADR-0040-a-step-may-run-on-another-machine-over-ssh.md)).

- **Required:** dedicated user, `sshd`, `Xvfb`, `x11vnc`, `flock` (util-linux)
  and `dpkg-deb`. Sign-in also needs `perl`.
- **First download:** `curl` or `wget` and `sha256sum`. Only
  [pinned Chrome](../../packages/runtime-web/chrome.lock.json) runs under the
  user's home. A newer system Chrome can permanently upgrade profiles.

Replace all `<angle brackets>` locally. Keep addresses, users and company names out of git.

## 1. A key and the host key, on the Host

```sh
mkdir -p "$DSH_HOME/system/machines" && chmod 700 "$DSH_HOME/system/machines"
ssh-keygen -t ed25519 -N '' -f "$DSH_HOME/system/machines/<name>.key"
```

The Host rejects unknown or changed keys. **Verify `ssh-keygen -lf` against
the Machine's console or another trusted source**, never the network scan alone:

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

Reserve `<user>` for Chrome and profiles: no `sudo` or other credentials.
System creates the configured absolute `home` (e.g. `/home/<user>/system`).

## 3. Let the Host in

```sh
ssh-copy-id -i "$DSH_HOME/system/machines/<name>.key.pub" -p <port> <user>@<host>
```

Test the Host connection (`BatchMode` fails instead of prompting):

```sh
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$DSH_HOME/system/machines/<name>.known_hosts" \
    -i "$DSH_HOME/system/machines/<name>.key" -p <port> <user>@<host> true
```

## 4. The config row

In `$DSH_HOME/profiles/system/cordis.patch.yml`, add the Machine and set
`machine` on the [web Account](accounts-and-workers.md#the-web-account) in `runtime-web`:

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

Restart the Host. It finds `ssh` on `PATH` but takes host, user and key only
from config. Remote profiles use `<home>/web/<site>/<account>` and
`<home>/web/<site>/<account>.lock`. Local `profileDir` and `chromePath` conflict with `machine`.

## 5. Check it: `system workers`

```sh
system workers
```

Expect `registering` during the single `ssh` JSON probe, then `available`
or `unavailable` with each missing prerequisite and fix:

```
web/chatgpt/<account>   unavailable   machine <name> (<user>@<host>) is not ready: x11vnc is not installed (fix: sudo apt install x11vnc)
```

The probe checks `Xvfb`, `x11vnc`, `flock`, `dpkg-deb`, writable `home` and
`<home>/browsers/google-chrome/<version>`. It downloads missing Chrome and
unpacks only on a matching SHA-256. Fix gaps, restart the Host and repeat
`system workers` until `available`. Agents must stop if a fix requires `sudo`.

## What happens at run time

- One `ssh` command launches Xvfb and Chrome. Its `flock` lasts until all
  children exit. A busy lock blocks launch. The launcher removes Chrome's
  `SingletonLock` only under that flock.
- When `ssh` exits, Chrome dies. Open attempts report Outside failure
  (`adapter`, `machine-link`); the step may retry.
- A silent link drop can leave Chrome running until `sshd` detects it
  (`ClientAliveInterval`). Only a successful remote flock probe frees the slot.

## Signing in an Account on a Machine

[Login](accounts-and-workers.md#the-web-account) requires exclusive browser
access and refuses active attempts. Window login without flags is local only.

- `system workers login <ref> --remote` runs Xvfb, pinned Chrome and
  `x11vnc -inetd` under the Machine's flock. VNC travels over `ssh` to noVNC
  on the Host. Use the printed tunnel and address. `perl` (Debian/Ubuntu
  perl-base) bridges SSH pipes to the required socket. Save, Cancel, expiry
  or browser close end the session and release the lock. A dropped connection
  means no sign-in; Account state stays unchanged.
- `system workers login <ref> --cookies <file>` reads the file on the Host.
  Only cookies reach remote Chrome via the SSH CDP pipe, never the file.

## Moving an Account's profile

Set `machine:` to the destination or remove it for the Host. If a signed-in
profile exists elsewhere in the row, the Account stays `unavailable` with
the location and move command. It never starts empty or runs in two places.

1. Change `machine:` of the Account in the row's config.
2. Restart the row with nothing in flight (`system workers` shows the Account `unavailable` and the place the profile is on).
3. `system workers move <ref>` (`--json` for the report: `{ moved, ref, from, to, sha256, kept }`). Only the operator's CLI sends it
   (`workers.move`); `system mcp` does not offer it, as a profile is a credential.
4. Run one research Work on the Account and check it is signed in.
5. Delete the `<name>.moved-<time>` copy the move left beside the old profile (`kept` in the report).

Moves reject CLI Accounts, active attempts or sign-ins, a locked endpoint
(Chrome lock locally, flock remotely) or a mismatched destination Chrome
version. Newer Chrome permanently upgrades profiles.

Under the source lock, the move packs with `tar`, streams through the Host
over `ssh` (BatchMode, pinned key), compares `sha256` at both ends and renames
the source to `<name>.moved-<ISO time>`. It unpacks under the destination
flock without `SingletonLock` files and restores the source on unpack failure.
Profiles never enter git, Artifacts or logs.
