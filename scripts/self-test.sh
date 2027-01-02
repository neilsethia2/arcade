#!/bin/bash
#
# Starts the built app for real and checks that it works.
#
# The app is launched twice in self-test mode (see macos-app/App/SelfTest.swift).
# Each time it loads the arcade, reports what the page found, saves a picture
# of the window and quits. This script then checks that:
#
#   - the page loaded with no errors
#   - it knows it is running inside the Mac app
#   - it is saving through the app, to a file
#   - the saved launch counter was 1 on the first run and 2 on the second,
#     which proves saved data survives quitting the app
#   - on the first run, closing the window and then Command-Q leave the app
#     running with its menu bar icon (and no Dock icon)
#   - on the second run, every game opens without errors, with a picture
#     of each saved in the output folder
#
# A temporary folder is used for saved data, so real scores are never touched.
#
# Usage: scripts/self-test.sh "<path to Safari Arcade.app>" [output folder]

set -euo pipefail

APP="${1:?Usage: self-test.sh <path to .app> [output folder]}"
# Every game, in the order of GAME_IDS in src/games/meta.ts (a unit test checks they match).
ARCADE_GAMES="blocks snake pacman dino minesweeper sudoku tictactoe dots blackjack rps hangman connect4 battleship blockblast pong survival pinball stack bricks poker fruit hopper golf defenders ember swarm noodle brawler cab"
OUT="${2:-build/self-test}"
EXECUTABLE="${APP}/Contents/MacOS/Safari Arcade"
LIMIT_SECONDS=300

fail() {
  echo "::error::$1"
  echo "SELF-TEST FAILED: $1" >&2
  exit 1
}

[ -x "${EXECUTABLE}" ] || fail "app executable not found at ${EXECUTABLE}"

mkdir -p "${OUT}"
OUT="$(cd "${OUT}" && pwd)"
STORAGE="$(mktemp -d)"
trap 'rm -rf "${STORAGE}"' EXIT

field() {
  # Reads one value out of a result file, e.g. field run-1.json probe.launchCount
  plutil -extract "$2" raw -o - "$1" 2>/dev/null || echo "(missing)"
}

# Saved data for one test player, so the games open instead of the
# welcome screen. It has the same shape as the file the app writes.
cat > "${STORAGE}/storage.json" <<'JSON'
{
  "arcade:data" : "{\"version\":1,\"profiles\":[{\"id\":\"self-test\",\"name\":\"Tester\",\"color\":\"#0a84ff\",\"createdAt\":0}],\"currentProfileId\":\"self-test\",\"byProfile\":{}}"
}
JSON

run_once() {
  local number="$1"
  local tour="${2:-}"
  local menu_bar="${3:-0}"
  local result="${OUT}/run-${number}.json"
  local log="${OUT}/run-${number}.log"
  rm -f "${result}" "${OUT}/run-${number}.png"

  echo "--- Launch ${number}"
  ARCADE_STORAGE_DIR="${STORAGE}" \
    ARCADE_SELF_TEST_OUTPUT="${result}" \
    ARCADE_SELF_TEST_SNAPSHOT="${OUT}/run-${number}.png" \
    ARCADE_SELF_TEST_TOUR="${tour}" \
    ARCADE_SELF_TEST_MENU_BAR="${menu_bar}" \
    "${EXECUTABLE}" >"${log}" 2>&1 &
  local pid=$!

  # The app has its own 240 second limit (the tour opens every game). This outer limit only matters if
  # the app hangs so badly that its own limit never fires.
  local waited=0
  while kill -0 "${pid}" 2>/dev/null; do
    if [ "${waited}" -ge "${LIMIT_SECONDS}" ]; then
      kill -9 "${pid}" 2>/dev/null || true
      cat "${log}" || true
      fail "launch ${number}: the app was still running after ${LIMIT_SECONDS} seconds"
    fi
    sleep 1
    waited=$((waited + 1))
  done

  local status=0
  wait "${pid}" || status=$?
  cat "${log}" || true

  [ -f "${result}" ] || fail "launch ${number}: the app exited with status ${status} without writing a result"
  cat "${result}"
  echo

  [ "$(field "${result}" ok)" = "true" ] || fail "launch ${number}: $(field "${result}" failure)"
  [ "${status}" -eq 0 ] || fail "launch ${number}: the app exited with status ${status}"

  local environment storage count
  environment="$(field "${result}" probe.environment)"
  storage="$(field "${result}" probe.storage)"
  count="$(field "${result}" probe.launchCount)"

  [ "${environment}" = "native" ] || fail "launch ${number}: the page thinks it is running in '${environment}', expected 'native'"
  [ "${storage}" = "native" ] || fail "launch ${number}: the page is saving to '${storage}', expected 'native'"
  [ "${count}" = "${number}" ] || fail "launch ${number}: the saved launch count is ${count}, expected ${number}"
  echo "ok: launch ${number} loaded with no errors, saving through the app, launch count ${count}"

  if [ -n "${tour}" ]; then
    local games
    games="$(plutil -extract toured json -o - "${result}" 2>/dev/null || echo "[]")"
    for game in ${ARCADE_GAMES}; do
      case "${games}" in
        *"\"${game}\""*) ;;
        *) fail "launch ${number}: the ${game} game was not opened during the tour (toured: ${games})" ;;
      esac
      [ -s "${tour}/${game}.png" ] || fail "launch ${number}: no picture was saved of the ${game} game"
    done
    echo "ok: all $(echo ${ARCADE_GAMES} | wc -w | tr -d ' ') games opened in the app without errors"
  fi
}

run_once 1 "" 1
grep -q "stayed in the menu bar" "${OUT}/run-1.log" || fail "launch 1: the menu bar check did not run"
echo "ok: closing the window and Command-Q leave the app running in the menu bar"
mkdir -p "${OUT}/games"
run_once 2 "${OUT}/games"

# Nearby play: two copies of the app at once, one hosting and one joining, linked the
# way AirDrop links Macs. GitHub's build Macs may not allow this, so a failure here is
# reported as a warning, not a failed build.
run_nearby() {
  local pids=() role
  for role in host join; do
    local dir
    dir="$(mktemp -d)"
    cp "${STORAGE}/storage.json" "${dir}/storage.json"
    ARCADE_STORAGE_DIR="${dir}" \
      ARCADE_SELF_TEST_OUTPUT="${OUT}/nearby-${role}.json" \
      ARCADE_SELF_TEST_NEARBY="${role}" \
      "${EXECUTABLE}" >"${OUT}/nearby-${role}.log" 2>&1 &
    pids+=($!)
  done
  # Diagnostics: is the host's advert visible to the system's own Bonjour browser, and
  # did macOS's local network privacy block either copy?
  sleep 15
  echo "--- Bonjour adverts for nearby play seen by dns-sd (the system's own browser):"
  # dns-sd only writes its lines straight away to a terminal, so give it one with script.
  script -q "${OUT}/nearby-dns-sd.txt" dns-sd -B _sarcade._tcp local. > /dev/null 2>&1 &
  local dns=$!
  sleep 6
  kill "${dns}" 2>/dev/null || true
  pkill -f "dns-sd -B _sarcade" 2>/dev/null || true
  tr -d '\r' < "${OUT}/nearby-dns-sd.txt" || true
  echo "--- Local network privacy messages:"
  log show --last 1m --style compact --predicate 'eventMessage CONTAINS[c] "local network" OR eventMessage CONTAINS[c] "NECP" AND process CONTAINS "Safari Arcade"' 2>/dev/null | tail -20 || true
  local waited=0
  while kill -0 "${pids[0]}" 2>/dev/null || kill -0 "${pids[1]}" 2>/dev/null; do
    if [ "${waited}" -ge 120 ]; then
      kill -9 "${pids[@]}" 2>/dev/null || true
      break
    fi
    sleep 1
    waited=$((waited + 1))
  done
  cat "${OUT}/nearby-host.log" "${OUT}/nearby-join.log" || true
  local host join
  host="$(field "${OUT}/nearby-host.json" nearby)"
  join="$(field "${OUT}/nearby-join.json" nearby)"
  if [ "${host}" = "ok" ] && [ "${join}" = "ok" ]; then
    echo "ok: two copies of the app linked nearby and swapped messages"
  else
    echo "::warning::Nearby link not confirmed on this build machine (host: ${host}; join: ${join})"
  fi
}
run_nearby

echo
echo "Saved data file after both launches:"
cat "${STORAGE}/storage.json"
echo
echo
echo "Self-test passed: the app loads the arcade, saved data survives quitting, and every game opens."
