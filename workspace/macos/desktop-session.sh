#!/bin/sh
set -eu
umask 077
cd "$HOME/janus/workspace"
case "${1:-primary}" in
  primary) export JANUS_STATION=0 ;;
  secondary) export JANUS_STATION=1 ;;
  *) exit 2 ;;
esac
if [ "$JANUS_STATION" = 0 ] && [ -f /etc/systemd/system/janus-codex.service ]; then
  systemctl is-active --quiet janus-codex.service
elif ! tmux -L janus has-session -t '=janus' 2>/dev/null; then
  tmux -L janus new-session -d -s janus -c "$PWD" -e "JANUS_STATION=$JANUS_STATION" "exec node launcher.mjs"
fi
echo READY
while IFS= read -r line; do
  [ "$line" = PAIR ] && [ -z "${issued:-}" ] || exit 1
  issued=yes
  node macos/pair.mjs
done
