#!/usr/bin/env bash
# Periodically commit and push the private question bank (project/aml/private, worktree of the aml-question-bank clone).
# Usage: backup_bank.sh [interval_seconds]   (run from the site repository root)
set -u
INTERVAL="${1:-600}"
GITDIR=/home/user/aml-question-bank
while true; do
  python3 -I project/aml/tools/merge_bank.py >/dev/null 2>&1
  if [ -n "$(git -C "$GITDIR" status --porcelain)" ]; then
    git -C "$GITDIR" add -A
    git -C "$GITDIR" -c user.name="Claude" -c user.email="noreply@anthropic.com" commit -q -m "Bank backup $(date -u +%Y-%m-%dT%H:%MZ): $(python3 -I project/aml/tools/merge_bank.py | tail -1)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01FzgkdrnLqFgPjrAxY9cMcu"
    for i in 1 2 3 4; do git -C "$GITDIR" -c push.negotiate=true push -q origin main && break; sleep $((i * 10)); done
    echo "$(date -u +%H:%M) pushed $(git -C "$GITDIR" rev-parse --short HEAD)"
  fi
  sleep "$INTERVAL"
done
