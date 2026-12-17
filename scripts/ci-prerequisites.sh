#!/usr/bin/env bash
# Shared by Build and exact-candidate jobs. Run on a fresh GitHub-hosted Ubuntu 24.04 x64 VM, before pnpm install.
set -euo pipefail

die() { echo "CI prerequisites: $*" >&2; exit 1; }

# Q0 and the upgrade rehearsal must read the same released commit, not the candidate.
release_ref() {
  local main head release
  main=$(git rev-parse --verify 'refs/remotes/origin/main^{commit}') || die 'fetch origin/main (checkout fetch-depth: 0)'
  head=$(git rev-parse HEAD)
  release=${SYSTEM_TEST_RELEASE:-}
  if [[ -z $release && ${GITHUB_EVENT_NAME:-} != workflow_dispatch ]]; then release=$main; fi
  [[ $release =~ ^[0-9a-f]{40}$ && $release != "$head" ]] || die 'supply a distinct previous release SHA'
  if [[ $head == "$main" ]]; then
    git merge-base --is-ancestor "$release" "$main" || die 'the supplied predecessor is not in main history'
  else
    [[ $release == "$main" ]] || die "expected released origin/main $main, got $release"
  fi
  echo "$release"
}
[[ ${BASH_SOURCE[0]} == "$0" ]] || return 0

[[ ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_ARCH:-} == X64 ]] || die 'requires a disposable GitHub-hosted Linux x64 runner'
[[ -z ${SYSTEM_SKIP_HEADED:-} && -z ${SYSTEM_REAL_AGENTS:-} && -z ${SYSTEM_REAL_WEB:-} ]] || die 'cloud checks cannot skip browsers or request live accounts'
if [[ ${GITHUB_EVENT_NAME:-} == workflow_dispatch ]]; then
  [[ $(git rev-parse HEAD) == "$GITHUB_SHA" ]] || die 'checkout differs from the dispatched commit'
fi
lane=${1:?expected a check name}
case $lane in
  unit|upgrade)
    release=$(release_ref)
    echo "candidate: $(git rev-parse HEAD); release: $release"
    echo "SYSTEM_TEST_RELEASE=$release" >> "$GITHUB_ENV" ;;
  smoke|smoke-full|web|tools|install-guide) ;;
  *) die "unknown check: $lane" ;;
esac

packages=()
need() { command -v "$1" >/dev/null || packages+=("$2"); }
need bwrap bubblewrap
case $lane in
  unit) need pdftotext poppler-utils; need Xvfb xvfb ;;
  smoke|smoke-full) need pdftotext poppler-utils; need script util-linux ;;
  web)
    command -v google-chrome >/dev/null || command -v chromium >/dev/null || die 'headed Web fixtures need Chrome or Chromium'
    need Xvfb xvfb; need x11vnc x11vnc; need dpkg-deb dpkg ;;
esac
if (( ${#packages[@]} )); then
  # Only the Ubuntu archive, without deleting or contacting unrelated image sources.
  source_list=/etc/apt/sources.list.d/ubuntu.sources
  [[ -s $source_list ]] || source_list=/etc/apt/sources.list
  apt=(sudo apt-get -o "Dir::Etc::sourcelist=$source_list" -o Dir::Etc::sourceparts=-)
  "${apt[@]}" update -q
  "${apt[@]}" install -y --no-install-recommends "${packages[@]}"
fi
# ADR-0016: user namespaces for bubblewrap, on the throwaway VM only.
sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
{
  echo 'SYSTEM_REQUIRE_SANDBOX=1'
  echo "COREPACK_HOME=${COREPACK_HOME:-$RUNNER_TEMP/system-corepack}"
} >> "$GITHUB_ENV"

if [[ $lane == unit ]]; then
  # Match the operator runbook. Digest: https://github.com/gitleaks/gitleaks/releases/expanded_assets/v8.30.1
  archive="$RUNNER_TEMP/gitleaks.tar.gz"
  curl -fsSL https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz -o "$archive"
  echo "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb  $archive" | sha256sum -c -
  tar -xzf "$archive" -C "$RUNNER_TEMP" gitleaks
  "$RUNNER_TEMP/gitleaks" version
  echo "GITLEAKS_BIN=$RUNNER_TEMP/gitleaks" >> "$GITHUB_ENV"
fi
