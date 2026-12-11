# PomodoroDesk

A simple one-button Pomodoro Timer plugin for Elgato Stream Deck (compatible with Stream Deck 7.1+ on macOS and Windows).

## Screenshots

### Stream Deck Key States
![PomodoroDesk Stream Deck Key States](docs/screenshots/key-states.png)

### Settings Panel (Property Inspector)
![PomodoroDesk Settings Panel](docs/screenshots/settings-panel.png)

## Features

- **One-button control**:
  - **Short press (when idle)**: Starts the current section.
  - **Short press (when running)**: Resets the current section back to its full configured duration and stops.
  - **Short press (when alarm is ringing)**: Silences the alarm and prepares the next section.
  - **Long press (hold 0.7s)**: Skips to the next section (`Work -> Short Break -> ... -> Long Break -> Work`).
- **Full session duration controls**:
  - Configure Work, Short Break, and Long Break durations (in minutes), the number of work sessions before a long break, optional auto-start, and a toggle to either continue counting down or pause/resume automatically when your computer is locked.
- **Built-in alarm sounds & separate Work/Relax audio**:
  - Comes with distinct bundled default chimes for Work end (`sounds/default-alarm.wav`) and Relax/Break end (`sounds/default-relax-alarm.wav`), adjustable volume, separate custom file pickers (`.wav`, `.mp3`, `.m4a`, `.aiff`, `.caf`), and Test / Use Default buttons for each.
- **Live visual ring & custom colors on the key**:
  - Customizable colors for Work, Short Break, Long Break, and Background (defaults: Red = Work, Green = Short Break, Blue = Long Break, Black `#000000` = Background), with reset buttons, live `MM:SS` countdown, and cycle progress dots.

## Installation

Download the ready-to-install `.streamDeckPlugin` package from the [Releases](https://github.com/CyrilMatrosov/PomodoroDesk/releases) page (or from `dist/`) and double-click it to install directly into Elgato Stream Deck.

## Development

```bash
npm install
npm run generate:assets   # Regenerate bundled default alarm WAVs and plugin icons
npm run test              # Run unit tests
npm run build             # Bundle the Stream Deck plugin
npm run pack              # Validate and build the .streamDeckPlugin installer in dist/
npm run install:plugin    # Copy the plugin bundle into Stream Deck's Plugins folder
```

After installing or updating the plugin, restart the Elgato Stream Deck app (or reload the plugin) and drag **Pomodoro Timer** onto any key.
