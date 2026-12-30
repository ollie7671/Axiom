# AXIOM

**A graph language for making native Windows games.** An agent can write the binary graph directly, change one node at a time and replay the game to see what changed. AXIOM compiles that graph into a standalone x86-64 Windows executable.

[**Download the Windows game kit**](https://raw.githubusercontent.com/ollie7671/Axiom/68b922ae1cd68eca9bd9853a1930913d0ec7e619/AXIOM-Game-Kit-win64.zip) · [Make your first game](docs/guide.md) · [Graph specification](docs/axg1.md) · [Build from source](docs/build.md)

<img src="docs/sunfall.gif" width="800" alt="Sunfall, an AXIOM game. A small ship fires through waves of drones above a striped sunset.">

*Sunfall runs from a single [game graph listing](examples/sunfall.ax). The clip shows frames drawn by the native replay runner.*

## Play on Windows

Extract the kit on an x64 Windows 10 or 11 PC. The games work offline and need no installer or AI service. This is an experimental, unsigned build.

| Open | Play |
| --- | --- |
| **sunfall.exe** | Press **Space** to launch. Steer with **A/D** or the arrows. Guns fire automatically. Charge a pulse with eight kills, then press **Space** to clear exposed raiders. **P** pauses. |
| **rally.exe** | Press **Space** to serve. Move with **W/S** or the arrows. Aim with the edge of the paddle. First to five wins. |
| **start.exe** | Move a square with **A/D**. Change its colour or movement speed in [23 lines of AXIOM](examples/start.ax). |

**M** toggles effects in Sunfall and Rally. **Esc** exits. The kit also includes [a box generator](examples/box.ax) that turns three dimensions into a Wavefront OBJ mesh.

## Make a change

Open Command Prompt in the extracted kit. Run these commands, saving your edit in Notepad before continuing.

```bat
copy examples\start.ax mygame.ax
notepad mygame.ax
make.cmd mygame.ax mygame
mygame.exe
```

Try changing `mul step axis 3` to `mul step axis 6`. This doubles the movement speed. Share just `mygame.exe` to play it on another Windows PC.

## For agents

The canonical format is [AXG1](docs/axg1.json). A record has a 16-bit opcode, up to five references to earlier results and a 32-bit immediate. Every record is 16 bytes. A compiler error identifies the offending node in JSON. The text listing is an optional way to exchange and review the graph.

| Tool | Role |
| --- | --- |
| `pack.exe` and `unpack.exe` | Convert listings to graphs and recover a canonical listing |
| `axiom.exe` | Validate a graph, optimize it and emit x86-64 instructions in a PE32+ executable |
| `replay.exe` | Compile a game with a headless host for screenshots, state traces and timing samples |
| `rebuild.cmd` | Recompile the compiler and tools from graphs, compare them with the originals and rebuild the examples |

For a repeatable performance check, use the [recorded flight](examples/flight.keys) in the kit.

```bat
replay.exe graphs\sunfall.axg flight.exe
flight.exe examples\flight.keys timings.csv
```

The replay measures game logic and software drawing. It excludes window presentation, audio and pacing. [The guide](docs/guide.md#replay-or-profile-a-game) explains how to inspect a frame or compare state after each tick.

## How it works

The [compiler](compiler/axiom.asm) is itself an AXIOM graph. A small, handwritten [assembly interpreter](bootstrap/seed.inc) executes that graph once to build a native compiler. The native compiler then compiles the same graph. The build checks that both executables are identical. NASM serializes the initial graphs and assembles the Windows hosts and seed. An existing kit can rebuild its compiler without NASM.

Today the compiler folds constant expressions, removes unused calculations and reuses adjacent results in a register. The player runs a single-threaded 60 Hz simulation, draws to a 480 × 270 CPU framebuffer and presents it with Windows GDI. Sound effects use Windows multimedia APIs. There is no bundled AI model, GPU renderer or claim of an FPS advantage.

For a source build, run `build.cmd` with NASM on Windows, or `./build.sh` with NASM and Wine on x86-64 Linux. The optional [integration tests](tests/verify.py) use Python only as an independent test driver. See [the bootstrap and verification guide](docs/build.md).

The earlier Python and Studio project, including its renderer and measurements, remains available on [archive/pre-game](https://github.com/ollie7671/Axiom/tree/archive/pre-game).
