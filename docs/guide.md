# Build your first AXIOM game

The Windows kit runs on x86-64 Windows 10 and 11. Extract the zip before starting. You can move a finished game anywhere on its own. Each game includes its code, sprites, font and sound generator.

## Play

| Program | Goal | Controls |
| --- | --- | --- |
| **sunfall.exe** | Intercept descending raiders before three get through. Each hit earns 100 points. Eight ordinary hits charge a pulse that clears exposed raiders. | Space launches, pulses or retries. A/D or Left/Right steer. Guns fire automatically. P pauses. M toggles effects. |
| **rally.exe** | Beat the computer to five points. Catch the ball near the edge of your paddle to aim a sharper return. | W/S or Up/Down move. Space serves or resets the match. M toggles effects. |
| **start.exe** | A movable square for testing a first change. | A/D or Left/Right move. |

Escape closes the active game. Switching to another app suspends the simulation. The best score in Sunfall lasts until the game closes.

## Make a change in under a minute

Open the extracted folder in File Explorer. Type `cmd` in its address bar and press Enter. The commands on this page use Command Prompt in the kit folder.

```bat
copy examples\start.ax mygame.ax
notepad mygame.ax
```

Change `mul step axis 3` to `mul step axis 6`. Change the colour at the end of `rect player 206 16 16 0x32eec9` to `0xff725d`. Save it as plain text in UTF-8 without a byte order mark.

```bat
make.cmd mygame.ax mygame
mygame.exe
```

This creates a game with an orange square that moves twice as fast. Close the game before rebuilding it. Pick a fresh output name each time you want to keep an older build. The build commands replace existing output files.

## Design a game loop

Each game graph runs once per tick. This small listing makes a falling block wrap around after crossing the bottom. It uses no state slots because its position follows directly from the tick number.

```text
game
sys tick 0
mul travelled tick 2
mod y travelled 270
clear 0x10132b
rect 232 y 16 16 0xff725d
```

To combine it with the starter, add the two arithmetic lines after the starter's `clear` line, replace `tick` with `frame` and add the rectangle below them. Keep the starter's single `game` declaration and `clear` operation. Try adjusting the fall rate or adding more obstacles at different positions.

Use [Rally](../examples/rally.ax) for paddle collision, bouncing, aiming and scoring. [Sunfall](../examples/sunfall.ax) adds a title, an enemy pool, sprite palettes, scrolling scenery, short sound effects, hit detection and game modes. You can tune ship speed, shot speed, pulse cost and firing interval at the top of the listing. Keep the interval and pulse cost positive.

## Work with the binary graph

```bat
pack.exe examples\sunfall.ax trial.axg
axiom.exe trial.axg
axiom.exe trial.axg trial.exe
unpack.exe trial.axg trial.ax
```

The second command checks a graph without saving an executable. A successful tool run exits with code 0. An error prints a JSON object to standard error. For example, error 18 points to an edge that refers to itself or a later node. See the [wire format and error table](axg1.md).

The unpacked listing gives results numeric names such as `n37`. Packing it again preserves the bytes of a valid graph within the listing limits. Original names and comments disappear in the binary, so keep your source listing as well.

## Replay or profile a game

```bat
replay.exe graphs\sunfall.axg flight.exe
flight.exe examples\flight.keys timings.csv
```

Open the CSV in a spreadsheet or text editor. The first column counts ticks from zero. The second gives elapsed nanoseconds in the game graph, including software drawing. The recorded inputs play 1,118 ticks, reach wave two, discharge a pulse and finish with 1,600 points and three lives.

Replay skips the display, sound, wall-clock pacing and window event loop. A 60 Hz display gives you about 16.67 ms for a frame. These samples cover only part of that budget. Compare builds with the same input and machine. The first few ticks may be slower while Windows maps memory.

For a screenshot, run these lines in **PowerShell** inside the kit after building flight.exe.

```powershell
$keys = [IO.File]::ReadAllBytes((Resolve-Path 'examples/flight.keys'))
$keys[0] = 0
[IO.File]::WriteAllBytes("$PWD/frame.keys", $keys)
.\flight.exe frame.keys frame.bmp
```

Mode 1 returns binary state for a debugger. See [replay formats](axg1.md#replay).

## Make an OBJ model

```bat
box.exe examples\size.txt box.obj
```

The input is three digits from 1 to 9, for width, height and depth. Change `426` to `111` for a unit cube. Import the OBJ into a 3D editor. AXIOM currently renders games in 2D.

## Rebuild the kit

Run `rebuild.cmd` from Command Prompt. This recreates the compiler and tools from the included binary graphs, checks the new executables against the originals, and rebuilds all four examples in a folder called `rebuilt`. It leaves your installed tools alone.

These experimental executables are unsigned. Only use programs and sources you trust. As with any native development toolkit, avoid running untrusted code on your main machine.
