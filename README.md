# Centurion in JavaScript

A reconstruction for the browser, or for a window of its own, of *Centurion: Defender of Rome* (DOS, 1990), rewritten from its disassembly.
It has no game data. You need your own copy of version 1.00A.

## Run it

    node server.js /path/to/your/centurion/folder

Then open http://localhost:8080. Add `?map` to skip the intro.
You can also open `index.html` directly and choose the game's zip or files.
`viewer.html` shows every picture and sprite.

## Run it in its own window (SDL)

With [Node](https://nodejs.org) 22 or newer, and no browser or server:

    npm install                              # once: fetches SDL2 and the build tools
    node src/sdl.js /path/to/your/centurion  # the folder, or a zip of it; without one it looks in gamedata/

If it finds no game files, drop the zip or folder onto the window. `--fullscreen` starts full screen and `--map` skips the intro.
F11 or Alt+Enter switches full screen. All other keys are the ones below. Quitting the game closes the window.

Saved games are `0.CSV` to `8.CSV` in `~/.centurionjs` (on Windows `%USERPROFILE%\.centurionjs`).
They are separate from the ones a browser keeps.

### Make a stand-alone executable

    npm run exe                              # for the machine you're on
    node tools/build-exe.mjs win-x64         # or name them: win-x64 linux-x64 linux-arm64 darwin-x64 darwin-arm64

This writes `dist/centurion-win-x64.exe` (about 86 MB; Linux about 122 MB), which needs nothing else installed. Any of them can be built on any system.
The game files aren't in it. Put them, or their zip, in a `gamedata` folder beside it or right next to it, or drop them onto the .exe or its window.

- On first start it unpacks SDL2 to `~/.centurionjs/native`.
- The Windows .exe is unsigned, so SmartScreen warns the first time. A console window opens beside the game, for messages.
- A Mac build must be signed on a Mac: `codesign --sign - dist/centurion-darwin-arm64`.

`src/sdl.js` and `tools/build-exe.mjs` are adapted from Jill-JS. Its GPL-licensed DBOPL is not used here: the music comes from this project's own OPL2 emulator.
`npm test` checks the window, input, saving and sound with a made-up stand-in for the game's files (`tools/fake-game.js`).

## Keys

Keys on the map: E end turn, F fleets, L legions, P provinces, M redraw, Q quit, Esc game menu.
Left click opens a province or orders a fleet. Right click orders the legion standing there.

In a land battle, click or press a key to pause. Then drag from a Roman unit to give it a march,
or select it and press Melee or Retreat. With no unit selected, those buttons command the whole legion.
Orders only reach units within the general's voice range. Done (or D) resumes.

**Sea battles:** left and right steer, up and down change speed, Space fires the catapult ahead, Enter runs out
the gangplank to board, R breaks off. Archers shoot by themselves when close. Ram with the bow.

**Gladiators:** left and right walk. Home (or left and up together) is the high blow, End (or left and down) the low one.
Up guards against high blows, down against low ones. Up or down, or a click, gives the verdict.

**Chariots:** up whips your horses, down brakes, left and right change lane. Up with left or right whips a neighbour.
The mouse buttons whip too. The red line on the speed bar is how fast this lane can take the next curve.

**Sound:** Ctrl+S turns the music off and on. Browsers stay silent until your first key or click.

## Status

The whole game is there, from the title to the triumph and credits.

Left out:
- The manual-lookup question at start-up.
- The Roland, Tandy and PC speaker versions of the music. The port plays the AdLib version. The game has no sound effects.
- EGA graphics. The port uses the VGA set.

The game's state stays in one array at the original's own addresses (see `src/game.js`),
so it can be compared byte for byte with the running original. Hex numbers in comments are code addresses.
Bugs of the original are kept and marked in comments.
