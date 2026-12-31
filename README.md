# AXIOM

**A graph language for making games on Windows and the web.** An agent can write an AXG1 graph directly or use a text listing. AXIOM compiles that graph into native Windows x64 code or a WebAssembly module.

## Dustwake · Multiplayer FPS

[**Download Dustwake**](https://raw.githubusercontent.com/ollie7671/Axiom/13d3fe030d498ce0d7689fb039014c52fb86b31e/Dustwake.zip) · [How to play](docs/dustwake.md) · [Game rules](examples/dustwake.ax) · [Build from source](docs/build.md#build-dustwake) · [Checksums](https://raw.githubusercontent.com/ollie7671/Axiom/13d3fe030d498ce0d7689fb039014c52fb86b31e/SHA256SUMS)

<img src="docs/dustwake.jpg" width="800" alt="Dustwake in first person. Three opponents cross the sunlit courtyard around Relay Station 07.">

Extract **Dustwake.html** and double-click it to open in a recent Chrome or Edge with WebGL 2. The whole game fits in that file.

* **Online** — Choose **Host match** and share the six-character code privately. Up to five friends can open the same file and choose **Join match**. Start when everyone is in the lobby. Keep the host tab active.
* **Offline** — Choose **Practice** for bots or **Split screen** for two players on one PC. The second player can use a gamepad or the [shared keyboard layout](docs/dustwake.md#controls).
* **Controls** — Move with **WASD**, aim with the mouse and left-click to shoot. **Q** swaps weapons, **R** reloads, **Space** jumps and **Tab** shows scores. **P** opens the match menu. The live FPS counter is on by default.

The HTML contains the editable AXIOM source, the packer and the WebAssembly compiler. AXIOM handles the arena, movement, collision, weapons, damage and scoring. JavaScript handles rendering with Three.js, bot decisions, audio, input and multiplayer. Room codes use PeerJS Cloud for discovery. Direct invites are also available. [Connection and privacy notes](docs/dustwake.md#play-with-friends)

## Skytrail · Lantern Isles

[**Download Skytrail for Windows x64**](https://raw.githubusercontent.com/ollie7671/Axiom/d8045da9579b0c5c9d1efc83e97c316600eb5785/Skytrail-Windows-x64.zip) · [Full game kit](https://raw.githubusercontent.com/ollie7671/Axiom/d8045da9579b0c5c9d1efc83e97c316600eb5785/AXIOM-Game-Kit-win64.zip) · [Checksums](https://raw.githubusercontent.com/ollie7671/Axiom/d8045da9579b0c5c9d1efc83e97c316600eb5785/SHA256SUMS) · [Build from source](docs/build.md)

<img src="docs/skytrail.gif" width="800" alt="Skytrail, a 3D AXIOM game. A red plane banks through gold rings over islands, with a live FPS counter in the top right.">

Extract the ZIP, open **skytrail.exe** and press **Space**. Fly through 20 rings before sunset. Steer with **WASD** or the **arrow keys**. The small sight turns mint when you're lined up. Hold **Space** to boost for extra points. **P** pauses the flight, **X** restarts while paused and **Esc** quits.

The clip shows the native Windows game running under Wine. Its FPS counter measures foreground frame submissions. The recording plays at 12 frames per second. [See how scoring works](docs/guide.md#fly-skytrail) or [edit the course](examples/skytrail.ax).

## Play on Windows

The native Windows kit includes Skytrail, the games below and the x64 compiler. Dustwake is a separate download. Extract it on an x64 Windows 10 or 11 PC. The games work offline and need no installer or AI service. This is an experimental, unsigned build.

| Open | Play |
| --- | --- |
| **sunfall.exe** | Press **Space** to launch. Steer with **A/D** or the arrows. Guns fire automatically. Charge a pulse with eight kills, then press **Space** to clear exposed raiders. **P** pauses. |
| **rally.exe** | Press **Space** to serve. Move with **W/S** or the arrows. Aim with the edge of the paddle. First to five wins. |
| **start.exe** | Move a square with **A/D**. Change its colour or movement speed in [23 lines of AXIOM](examples/start.ax). |

**M** toggles effects in Skytrail, Sunfall and Rally. **Esc** exits. The kit also includes [a box generator](examples/box.ax) that turns three dimensions into a Wavefront OBJ mesh.

<details>
<summary>Watch Sunfall in the replay runner</summary>

<img src="docs/sunfall.gif" width="640" alt="A small ship fires through waves of drones above a striped sunset.">

[Sunfall source](examples/sunfall.ax)

</details>

## Make a change

Open Command Prompt in the extracted kit. Run these commands, saving your edit in Notepad before continuing.

```bat
copy examples\start.ax mygame.ax
notepad mygame.ax
make.cmd mygame.ax mygame
mygame.exe
```

Try changing `mul step axis 3` to `mul step axis 6`. This doubles the movement speed. Share just `mygame.exe` to play it on another Windows PC.

For a short 3D example, try the [spinning octahedron](docs/axg1.md#3d-drawing). The [game guide](docs/guide.md) walks through modifying Skytrail, replaying a run and generating an OBJ.

## For agents

The canonical format is [AXG1](docs/axg1.json). A record has a 16-bit opcode, up to five references to earlier results and a 32-bit immediate. Every record is 16 bytes. A compiler error identifies the offending node in JSON. The text listing is an optional way to exchange and review the graph.

| Tool | Role |
| --- | --- |
| `pack.exe` and `unpack.exe` | Convert listings to graphs and recover a canonical listing |
| `axiom.exe` | Validate a graph, optimize it and emit x86-64 instructions in a PE32+ executable |
| `replay.exe` | Compile a game with a headless host for screenshots, state traces and timing samples |
| `rebuild.cmd` | Recompile the compiler and tools from graphs, compare them with the originals and rebuild the examples |

In a [source checkout](docs/build.md#build-dustwake), the [WebAssembly compiler](compiler/wasm.asm) also builds as `wasm.exe`. It accepts an AXG1 graph and emits a module with [a small host interface](docs/axg1.md#webassembly-host).

For a repeatable performance check, use the [recorded Skytrail flight](examples/skytrail.keys) in the kit. It collects all 20 rings at full boost and scores 3,850.

```bat
replay.exe graphs\skytrail.axg flight.exe
flight.exe examples\skytrail.keys timings.csv
```

The replay measures game logic and software drawing. It excludes window presentation, audio and pacing. [The guide](docs/guide.md#replay-or-profile-a-game) explains how to inspect a frame or compare state after each tick.

## How it works

The [compiler](compiler/axiom.asm) is itself an AXIOM graph. A small, handwritten [assembly interpreter](bootstrap/seed.inc) executes that graph once to build a native compiler. The native compiler then compiles the same graph. The build checks that both executables are identical. NASM serializes the initial graphs and assembles the Windows hosts and seed. An existing kit can rebuild its compiler without NASM.

The native compiler folds constant expressions, removes unused calculations and reuses adjacent results in a register. The native Windows player runs a single-threaded 60 Hz simulation, draws to a 480 × 270 CPU framebuffer and presents it with Windows GDI. Its [3D renderer](runtime/mesh.inc) supports perspective projection, mesh rotation, near-plane clipping, fog and depth testing. Sound effects use Windows multimedia APIs. The native player uses CPU rendering. Dustwake uses WebGL 2. Neither requires a bundled AI model or makes a claim of higher FPS.

For a native source build, run `build.cmd` with NASM on Windows, or `./build.sh` with NASM and Wine on x86-64 Linux. The [native tests](tests/verify.py) use Python as an independent driver. The [browser target tests](tests/web.mjs) compare Windows and WebAssembly output. See [the bootstrap and verification guide](docs/build.md).

The earlier Python and Studio project, including its renderer and measurements, remains available on [archive/pre-game](https://github.com/ollie7671/Axiom/tree/archive/pre-game).
