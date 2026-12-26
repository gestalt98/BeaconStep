#!/usr/bin/env bash
# BeaconStep Zero-Dependency Git Worktree Helper (S5-DEVOPS-01)
# Creates and removes isolated sibling worktrees for parallel vertical-slice PRs
# without dirtying main. Zero hardcoded usernames or private paths.
#
# Usage:
#   scripts/worktree.sh add <branch-name>      # e.g. feat/s5-voice-01-d1-context
#   scripts/worktree.sh remove <branch-name>   # removes worktree and prunes refs
#   scripts/worktree.sh list                   # lists active worktrees

set -euo pipefail

BRANCH_RE='^(feat|fix|chore|ci|docs|refactor|test|perf|build)/s[0-9]+-[a-z]+-[0-9]+[a-z]?-[a-z0-9-]+$'

REPO_ROOT="$(git rev-parse --show-toplevel)"
REPO_PARENT="$(dirname "$REPO_ROOT")"
REPO_NAME="$(basename "$REPO_ROOT")"
WORKTREE_BASE="${BEACONSTEP_WORKTREE_DIR:-${REPO_PARENT}/${REPO_NAME}-worktrees}"

usage() {
  echo "Usage: $0 {add <branch>|remove <branch>|list}" >&2
  exit 1
}

[[ $# -ge 1 ]] || usage
CMD="$1"

case "$CMD" in
  list)
    git worktree list
    ;;
  add)
    [[ $# -eq 2 ]] || usage
    BRANCH="$2"
    if [[ ! "$BRANCH" =~ $BRANCH_RE ]]; then
      echo "Error: branch '$BRANCH' does not match <type>/s<sprint>-<task-id>-<short-slug>" >&2
      exit 1
    fi
    SLUG="${BRANCH//\//-}"
    TARGET="${WORKTREE_BASE}/${SLUG}"
    mkdir -p "$WORKTREE_BASE"
    git fetch origin main --quiet
    if git show-ref --verify --quiet "refs/heads/${BRANCH}"; then
      git worktree add "$TARGET" "$BRANCH"
    else
      git worktree add -b "$BRANCH" "$TARGET" origin/main
    fi
    echo "Worktree ready: $TARGET"
    ;;
  remove)
    [[ $# -eq 2 ]] || usage
    BRANCH="$2"
    SLUG="${BRANCH//\//-}"
    TARGET="${WORKTREE_BASE}/${SLUG}"
    git worktree remove "$TARGET"
    git worktree prune
    echo "Worktree removed: $TARGET"
    ;;
  *)
    usage
    ;;
esac
