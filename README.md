# PomodoroDeck - Elgato Stream Deck Pomodoro Timer Plugin

[![Latest Release](https://img.shields.io/github/v/release/CyrilMatrosov/PomodoroDeck?label=Download%20Plugin)](https://github.com/CyrilMatrosov/PomodoroDeck/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Stream Deck](https://img.shields.io/badge/Stream%20Deck-7.1%2B-black)](https://www.elgato.com/stream-deck)
[![Platforms](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-lightgrey)](#installation)

A free, open-source, one-button **Pomodoro Timer plugin for Elgato Stream Deck** (macOS and Windows) designed for distraction-free focus sessions with customizable work/break durations, live circular countdown rings, custom section and background colors, automatic lock-screen pause/resume, and separate built-in Work and Break alarm sounds

Works with **Elgato Stream Deck Mini, Stream Deck MK.2, Stream Deck XL, Stream Deck Neo, and Stream Deck +** (Keypad keys) running Elgato Stream Deck software 7.1+

## Screenshots

### Stream Deck Key States
![Elgato Stream Deck Pomodoro Timer key states showing Work, Short Break, Long Break, Paused on Lock, and Session Done](docs/screenshots/key-states.png)

### Settings Panel (Property Inspector)
![PomodoroDeck Stream Deck Property Inspector settings panel for session durations, colors, lock-screen pause, and Work/Relax alarm sounds](docs/screenshots/settings-panel.png)

## Features

- **Simple one-button control**:
  - **Short press (when idle)**: Starts the current Pomodoro section
  - **Short press (when running)**: Resets the current section back to its full configured duration and stops
  - **Short press (when alarm is ringing)**: Silences the alarm and prepares the next section
  - **Long press (hold 0.7s)**: Skips to the next section (`Work -> Short Break -> ... -> Long Break -> Work`)
- **Configurable Pomodoro session durations**:
  - Set custom minutes for Work (default 25 min), Short Break (default 5 min), and Long Break (default 15 min), choose how many work sessions run before a long break (1-12), and toggle optional auto-start for the next session
- **Automatic device lock handling**:
  - Choose whether the countdown continues while your computer is locked or automatically pauses on lock/sleep and resumes from the exact remaining time when unlocked (macOS and Windows)
- **Built-in alarm sounds & separate Work/Relax audio**:
  - Ships with distinct built-in default chimes for Work end (`sounds/default-alarm.wav`) and Relax/Break end (`sounds/default-relax-alarm.wav`), adjustable volume (0-100%), separate custom audio file pickers (`.wav`, `.mp3`, `.m4a`, `.aiff`, `.caf`), and Test / Use Default buttons for each
- **Live visual ring & custom colors**:
  - Dynamic `144x144` SVG display with customizable colors for Work, Short Break, Long Break, and Background (pure black `#000000` by default), one-click color reset buttons, live `MM:SS` countdown, and cycle progress dots

## Quick Controls

| Input | State | Behavior |
| :--- | :--- | :--- |
| Short click | Idle | Start current section countdown |
| Short click | Running or Paused | Reset current section to full duration and stop |
| Short click | Alarm ringing | Silence alarm and prepare next section |
| Hold (0.7s) | Any | Skip to next section in the Pomodoro cycle |

## Installation

1. Download `com.pomodorodesk.streamDeckPlugin` from the [Latest Release](https://github.com/CyrilMatrosov/PomodoroDeck/releases/latest) page (or from `dist/com.pomodorodesk.streamDeckPlugin`)
2. Double-click the `.streamDeckPlugin` file to install it directly into **Elgato Stream Deck**
3. Drag **Pomodoro Timer** from the Stream Deck sidebar onto any key and customize your durations, colors, and alarm sounds in the Property Inspector

## Compatibility & FAQ

- **Which Stream Deck models are supported?** Any Elgato Stream Deck device with LCD keys (Stream Deck Mini, MK.2, XL, Neo, and Stream Deck + keypad keys) on Stream Deck software 7.1 or newer
- **Does it work offline?** Yes - all icons, Property Inspector components (`sdpi-components`), and default WAV alarm chimes are bundled directly inside the plugin
- **Can I use my own MP3 or WAV alarm sound?** Yes - pick any local `.wav`, `.mp3`, `.m4a`, `.aiff`, or `.caf` file separately for Work End Sound and Relax End Sound in the Property Inspector

## Development

```bash
npm install
npm run generate:assets   # Regenerate bundled default alarm WAVs and plugin icons
npm run test              # Run unit tests
npm run build             # Bundle the Stream Deck plugin
npm run pack              # Validate and build the .streamDeckPlugin installer in dist/
npm run install:plugin    # Copy the plugin bundle into Stream Deck's Plugins folder
```

After installing or updating from source, restart the Elgato Stream Deck app (or reload the plugin) and drag **Pomodoro Timer** onto any key

## License

MIT - see [LICENSE](LICENSE) for details
