#!/usr/bin/env bash
# regenerate-countdown-audio.sh
#
# M36 (Round 11) — countdown audio re-edit (v3: "go hot" loudness).
#
# CONTEXT (locked 2026-05-07): The original plan assumed a static source MP4
# in ppt-service/data/. In reality, ppt-service/theme.py:generate_countdown_video()
# CREATES the countdown video on the fly via ffmpeg every render. There is no
# static source MP4 to re-edit.
#
# This script renders TWO preview MP4s using the same visual pipeline as
# theme.py, but with the NEW audio specs:
#
#   countdown_with_audio.mp4  (for weekly) — Option B + hot loudness:
#     - silence from t=0 to t=27.7 (D - 2.3)
#     - DING (0.3s, 880 Hz)        when timer reads "2"
#         RMS target: -12 dBFS, peak target: -9 dBFS
#         volume gain × DING_VOLUME, then alimiter limit=0.355 (= -9 dBFS peak)
#     - silence (1.0s gap)         between the two cues (28.0..29.0)
#     - LOUD beep (1.0s, 880 Hz)   when timer reads "1"
#         RMS target: -4 dBFS, peak target: -1 dBFS
#         volume gain × LOUD_BEEP_VOLUME, then alimiter limit=0.89 (= -1 dBFS peak)
#         ends exactly at video end (t=D)
#
#   countdown_silent.mp4      (for R&T):
#     - identical visuals, no audio stream (-an)
#
# WHY HOT: file plays through 80-person conference hall PA. Needs to cut through.
# The alimiter (true-peak limiter) guarantees we never clip the digital output
# regardless of how high we push `volume=N` — we just keep raising N until the
# RMS reaches the target window, and the limiter clamps the peaks at the
# specified ceiling. RMS for a clipped sine asymptotes to (peak ceiling - 3 dB).
#
# Both render to .cache/r11-audio-preview/ for user review BEFORE commit.
# Pass --commit to copy from cache into ppt-service/data/.
#
# Usage:
#   bash scripts/regenerate-countdown-audio.sh           # preview only
#   bash scripts/regenerate-countdown-audio.sh --commit  # copy to data/

set -euo pipefail

# ── locate the bundled ffmpeg (same one theme.py uses) ────────────────────────
FFMPEG="$(python -c 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())')"
if [[ ! -x "$FFMPEG" ]] && [[ ! -f "$FFMPEG" ]]; then
    echo "ERROR: bundled ffmpeg not found at: $FFMPEG"
    echo "       run 'pip install imageio-ffmpeg' inside the ppt-service venv first."
    exit 1
fi

# ── tweakables ────────────────────────────────────────────────────────────────
# Option B layout (locked 2026-05-07): both beeps live inside the existing 30s
# clip (no extension). Ding fires while timer reads "2", a 1.0s gap of silence,
# then the loud beep fires while timer reads "1" and ends exactly at video end.
DING_FREQ_HZ=880                # pitch of the small "2 second left" ding
DING_DURATION=0.3               # length of that ding (seconds)
DING_OFFSET_FROM_END=2.3        # ding STARTS at t=(D - 2.3)s → 27.7 for D=30
                                # (timer reads "2"); ends at t=(D - 2.0)s → 28.0

LOUD_BEEP_FREQ_HZ=880           # pitch of the "time's up" long beep
LOUD_BEEP_DURATION=1.0          # length of that beep (seconds)
LOUD_BEEP_OFFSET_FROM_END=1.0   # loud beep ends at video end → starts at t=(D-1.0)s
                                # (timer reads "1"); 1.0s silence between cues

# ── HOT loudness (v3, locked 2026-05-07) ──────────────────────────────────────
# These multipliers were calibrated empirically (regen + astats) until the
# acceptance windows below were hit:
#   ding active region (27.7..28.0):  RMS in [-14,-10] dBFS, peak in [-10,-7] dBFS
#   loud active region (29.0..30.0):  RMS in  [-6,-2] dBFS, peak in   [-3, 0] dBFS
# Each filter chain ends with alimiter to enforce the hard peak ceiling.
DING_VOLUME=4.0                 # gain multiplier for the ding (raw lavfi sine = 1.0 = 0 dBFS peak)
DING_LIMITER_CEILING=0.355      # 10^(-9/20) ≈ -9 dBFS true-peak ceiling for ding
LOUD_BEEP_VOLUME=11.0           # gain multiplier for the loud beep
LOUD_LIMITER_CEILING=0.89       # 10^(-1/20) ≈ -1 dBFS true-peak ceiling for loud beep

COUNTDOWN_DURATION=30           # 30 for weekly preview (R&T variant is 15s, not regenerated here)
COUNTDOWN_SIZE=240              # matches templates_weekly.py:42 (size=240)

# ── paths ─────────────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PPT_SVC_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
REPO_ROOT="$(cd "$PPT_SVC_DIR/.." && pwd)"

PREVIEW_DIR="$REPO_ROOT/.cache/r11-audio-preview"
DATA_DIR="$PPT_SVC_DIR/data"

mkdir -p "$PREVIEW_DIR"

WITH_AUDIO_OUT="$PREVIEW_DIR/countdown_with_audio.mp4"
SILENT_OUT="$PREVIEW_DIR/countdown_silent.mp4"

# ── derived ───────────────────────────────────────────────────────────────────
FONTSIZE=$(python -c "print(int($COUNTDOWN_SIZE * 0.7))")

DING_START_TIME=$(python -c "print($COUNTDOWN_DURATION - $DING_OFFSET_FROM_END)")          # 27.7
DING_DELAY_MS=$(python  -c "print(int(($COUNTDOWN_DURATION - $DING_OFFSET_FROM_END) * 1000))")

LOUD_START_TIME=$(python -c "print($COUNTDOWN_DURATION - $LOUD_BEEP_OFFSET_FROM_END)")     # 29.0
LOUD_DELAY_MS=$(python  -c "print(int(($COUNTDOWN_DURATION - $LOUD_BEEP_OFFSET_FROM_END) * 1000))")

echo "==> rendering countdown_with_audio.mp4 to: $WITH_AUDIO_OUT"
echo "    visual:  ${COUNTDOWN_SIZE}px @ ${COUNTDOWN_DURATION}s, white digits on black"
echo "    audio:   silence  from t=0 to t=${DING_START_TIME}s"
echo "             ding     ${DING_DURATION}s ${DING_FREQ_HZ}Hz at t=${DING_START_TIME}s (vol ${DING_VOLUME}, ceiling ${DING_LIMITER_CEILING})"
echo "             gap      1.0s silence"
echo "             loud     ${LOUD_BEEP_DURATION}s ${LOUD_BEEP_FREQ_HZ}Hz at t=${LOUD_START_TIME}s (vol ${LOUD_BEEP_VOLUME}, ceiling ${LOUD_LIMITER_CEILING})"

# ── render ────────────────────────────────────────────────────────────────────
# Strategy: generate two sine sources, gain + true-peak-limit each independently,
# delay each, amix (no normalize so limiter ceilings are preserved), then apad
# to D so the audio stream covers the full video duration with leading silence.
CMD_WITH_AUDIO=(
    "$FFMPEG" -y
    -f lavfi -i "color=c=0x000000:s=${COUNTDOWN_SIZE}x${COUNTDOWN_SIZE}:d=${COUNTDOWN_DURATION}:r=30"
    -f lavfi -i "sine=frequency=${DING_FREQ_HZ}:duration=${DING_DURATION}:sample_rate=44100"
    -f lavfi -i "sine=frequency=${LOUD_BEEP_FREQ_HZ}:duration=${LOUD_BEEP_DURATION}:sample_rate=44100"
    -filter_complex
        "[0:v]drawtext=text='%{eif\\:${COUNTDOWN_DURATION}-t\\:d}':fontsize=${FONTSIZE}:fontcolor=white:x=(w-tw)/2:y=(h-th)/2[v];
         [1:a]volume=${DING_VOLUME},alimiter=limit=${DING_LIMITER_CEILING}:level=disabled,adelay=${DING_DELAY_MS}|${DING_DELAY_MS}[a1];
         [2:a]volume=${LOUD_BEEP_VOLUME},alimiter=limit=${LOUD_LIMITER_CEILING}:level=disabled,adelay=${LOUD_DELAY_MS}|${LOUD_DELAY_MS}[a2];
         [a1][a2]amix=inputs=2:duration=longest:normalize=0,apad=pad_dur=${COUNTDOWN_DURATION}[a]"
    -map "[v]" -map "[a]"
    -c:v libx264 -preset ultrafast -pix_fmt yuv420p
    -c:a aac -b:a 128k
    -t "$COUNTDOWN_DURATION"
    "$WITH_AUDIO_OUT"
)
echo "    cmd:     ${CMD_WITH_AUDIO[*]}"
"${CMD_WITH_AUDIO[@]}" 2>&1 | tail -3

# ── countdown_silent.mp4: same visuals, -an ───────────────────────────────────
echo
echo "==> rendering countdown_silent.mp4 to: $SILENT_OUT"

CMD_SILENT=(
    "$FFMPEG" -y
    -f lavfi -i "color=c=0x000000:s=${COUNTDOWN_SIZE}x${COUNTDOWN_SIZE}:d=${COUNTDOWN_DURATION}:r=30"
    -filter_complex
        "[0:v]drawtext=text='%{eif\\:${COUNTDOWN_DURATION}-t\\:d}':fontsize=${FONTSIZE}:fontcolor=white:x=(w-tw)/2:y=(h-th)/2[v]"
    -map "[v]"
    -c:v libx264 -preset ultrafast -pix_fmt yuv420p
    -an
    -t "$COUNTDOWN_DURATION"
    "$SILENT_OUT"
)
echo "    cmd:     ${CMD_SILENT[*]}"
"${CMD_SILENT[@]}" 2>&1 | tail -3

# ── probe + report ────────────────────────────────────────────────────────────
echo
echo "==> ffprobe summary"
echo "--- countdown_with_audio.mp4 ---"
"$FFMPEG" -i "$WITH_AUDIO_OUT" 2>&1 | grep -E "Duration|Stream" || true
echo "--- countdown_silent.mp4 ---"
"$FFMPEG" -i "$SILENT_OUT" 2>&1 | grep -E "Duration|Stream" || true

# ── --commit copies into ppt-service/data/ ────────────────────────────────────
if [[ "${1:-}" == "--commit" ]]; then
    echo
    echo "==> --commit flag set: copying preview files to $DATA_DIR/"
    mkdir -p "$DATA_DIR"
    cp -v "$WITH_AUDIO_OUT" "$DATA_DIR/countdown_with_audio.mp4"
    cp -v "$SILENT_OUT" "$DATA_DIR/countdown_silent.mp4"
fi

echo
echo "Done. Previews at:"
echo "  $WITH_AUDIO_OUT"
echo "  $SILENT_OUT"
