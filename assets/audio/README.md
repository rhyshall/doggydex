# DoggyDex audio assets

Music and instrumental sound effects are generated for DoggyDex by `scripts/generate-original-audio-assets.js`. The high-score voice uses the separate speech-generation script documented below. All playback uses bundled assets and works offline.

- `music/quiz_adventure.wav`: original 74-second, 104 BPM casual handheld town theme in G major, with spacious rounded-pulse and woodwind melodies, a gentle triangle-bass sway, sparse broken chords, and soft percussion. The 32-bar arrangement is composed in `scripts/quiz-adventure-theme.js`.
- `sfx/correct.wav`: crisp 180 ms rising chiptune success cue, played at its original speed
- `sfx/streak.wav`: compact 480 ms heating-up cue with an accelerating warm pitch sweep, soft air/sizzle, and a punchy open-fifth finish for 5 consecutive correct answers and every multiple of 5; replaces the ordinary correct cue, with larger unlock sounds following it. Uses the Sound Effects preference.
- `sfx/wrong.wav`: wrong-answer and timeout cue
- `sfx/timer_warning.wav`: subtle 150 ms single warning beep at 10 seconds.
- `sfx/countdown_tick.wav`: quieter 75 ms countdown tick at 5, 4, 3, 2, and 1 seconds. Both countdown sounds respect Sound Effects settings and are skipped during tutorial/paused/reward states. Light haptics at 10 and 5 independently respect Haptics settings; the existing timeout sound gains a heavy haptic at 0.
- `sfx/touch.wav`: soft 75 ms handheld-style electronic click with a short rising pitch step
- `sfx/page_turn.wav`: soft 190 ms paper turn for closing DoggyDex coat details; follows Touch Sounds volume and preference
- `sfx/discovery.wav`: original 1.25-second casual handheld discovery jingle with a bouncy pulse melody, light triangle bass, and a soft D-major-sixth finish
- `sfx/breed_complete.wav`: original 2.5-second handheld-style fanfare at 144 BPM, with a rounded pulse melody, triangle bass, and a major-chord finish
- `sfx/level_up.wav`: original 1.35-second handheld-RPG level-up fanfare with a bright pulse melody, triangle bass, and D-major finish
- `sfx/rank_unlock.wav`: retired slow ascending rank cue; no longer mapped for playback. Rank celebration visuals and haptics remain enabled.
- `sfx/tier_unlock.wav`: original 1.65-second handheld level-up flourish with a fast rising pulse melody, triangle bass, and a bright G-major finish; plays when a breed tier unlocks
- `sfx/game_over.wav`: original 1.4-second casual chiptune game-over melody with a gentle descent and warm major-chord resolution
- `sfx/high_score.wav`: original instrumental high-score celebration (retained source; no longer used by the app).
- `sfx/high_score_voice.wav` / `.mp3`: 1.69-second synthesized “New high score!” announcement, generated with Windows' Microsoft Zira Desktop voice. Replaces the instrumental cue at the existing confirmed high-score reveal, plays at natural speed, and respects Sound Effects settings.

To regenerate the voice on Windows, run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/generate-high-score-voice.ps1`, then `node scripts/convert-audio-to-mp3.js --high-score-voice-only`. This requires the installed Microsoft Zira Desktop voice. App playback uses the bundled MP3, not device text-to-speech.

Run `node scripts/generate-original-audio-assets.js` to regenerate the same source assets.

To regenerate just the page turn, run both generation and MP3 conversion scripts with `--page-turn-only`.

For just the breed-complete fanfare, run both scripts with `--breed-complete-only`.

For just the correct-answer cue, run both scripts with `--correct-only`.

For just the streak chime, run both scripts with `--streak-only`.

For just the 10-second timer warning, run both scripts with `--timer-warning-only`.

For just the new-breed discovery reveal, run both scripts with `--discovery-only`.

For just the game-over cue, run both scripts with `--game-over-only`.

For just the trainer level-up fanfare, run both scripts with `--level-up-only`.

For just the tier-unlock fanfare, run both scripts with `--tier-unlock-only`.

The music mix uses a softened high end and a damped 550 ms room reverb from `scripts/music-room-reverb.js`. Its tail wraps into the next loop.

To regenerate only the quiz theme and its bundled MP3:

```sh
node scripts/generate-original-audio-assets.js --music-only
node scripts/convert-audio-to-mp3.js --music-only
```

To regenerate only the shared touch sound and its bundled MP3:

```sh
node scripts/generate-original-audio-assets.js --touch-only
node scripts/convert-audio-to-mp3.js --touch-only
```
