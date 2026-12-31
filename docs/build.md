# How AXIOM builds itself

The native AXIOM toolchain targets Windows x86-64. The optional [browser build](#build-dustwake) adds a WebAssembly backend. The compiler, listing tools and examples are AXG1 graphs. The initial interpreter and the two runtime shells use handwritten x86-64 assembly. NASM converts assembly and data declarations to flat binaries. There is no LLVM, C compiler, linker, game engine or language runtime in the native build path.

## Reproduce the bootstrap

Use [NASM 2.16.03](https://www.nasm.us/pub/nasm/releasebuilds/2.16.03/) or a compatible version. Start from a trusted checkout. Build scripts run the binaries they create and replace files under `build/`.

* **Windows 10/11 x64** — put `nasm.exe` on PATH and run `build.cmd` from Command Prompt.
* **Linux x86-64** — install NASM and Wine with 64-bit support. Run `./build.sh`. If the loader is called `wine64`, use `WINE=wine64 ./build.sh`. Interactive games need a display. The compiler and replay runner are console applications.

Both scripts build tool and game hosts, the compiler, the replay variant, the packer, the unpacker and the examples. They compare two compiler generations before continuing. All products go to `build/`. Run `build\skytrail.exe` on Windows or `wine build/skytrail.exe` on Linux. Once you have the kit, [ordinary game development](guide.md) requires only its Windows executables.

## The trust chain

1. [runtime/pe.asm](../runtime/pe.asm) declares PE32+ templates, imports and section layout. The tool host reads and writes files. The game host supplies a fixed tick, input snapshots, framebuffer presentation, a live FPS meter, drawing primitives and sound. [mesh.inc](../runtime/mesh.inc) transforms indexed meshes, clips triangles, applies atmospheric fog and rasterizes them with a depth buffer. A replay variant substitutes a file-based host for the window.
2. [bootstrap/graph.inc](../bootstrap/graph.inc) provides data macros for writing the first AXG1 records before a listing packer exists. A line such as `v sum,add,x,y` emits a graph node. References become numeric IDs. The compiler logic in [compiler/axiom.asm](../compiler/axiom.asm) uses these macros. Its payload includes a table of x86 encodings and the two host templates.
3. [bootstrap/seed.inc](../bootstrap/seed.inc) is a small interpreter for the trusted, embedded compiler graph. Its command-line input is **data for the compiler**, never instructions for the interpreter itself. It has no verifier and must only be built from trusted bootstrap sources.
4. `seed.exe axiom.axg axiom.exe` interprets the compiler graph to emit a native copy. Then `axiom.exe axiom.axg stage2.exe` executes native code to compile that same graph again. The two executables must match byte for byte. The rebuilt tool compiles the other graphs.
5. [pack](../tools/pack.asm) and [unpack](../tools/unpack.asm) convert between graph binaries and a text listing. This also works on the compiler graph, so an existing kit can modify and rebuild the compiler without NASM. Changes to the original assembly hosts or the seed still need NASM to rebuild from this source tree.

This is self-hosting at the graph level. The window system, file host, bootstrap interpreter and drawing kernels remain assembly components. The fixed point is a reproducibility check. It cannot establish that the seed or compiler is free of bugs.

## From graph to machine instructions

The compiler bounds the file extent before processing records. A reverse pass in [optimize.inc](../compiler/optimize.inc) marks values reachable from effects. The forward pass validates every record, including dead ones. It checks operation profiles, immediates, unused fields, prior references and lexical region ownership. A stack pairs conditional branches and loops. Only the compiler supplies native branch displacements.

The emitter folds arithmetic over constants, removes unreferenced value calculations and forwards a result in EAX to an adjacent consumer when possible. A single-use result in that situation also avoids its temporary store. [encodings.inc](../compiler/encodings.inc) contains the operation bodies. Generated code loads operands, writes the x86 bytes, fixes relative branches and calls, then completes the executable header and appends the constant payload.

The generated function uses the Windows x64 stack alignment and shadow space. Its internal drawing helpers take a fifth input in R10D. R15 points at state and temporaries, R14 at embedded data and R13 at the scratch arena. Tools use R12 and RBX for input and output. The code is position independent with separate executable, read-only and writable sections. See [layout.inc](../runtime/layout.inc) for the offsets shared with the seed.

## Independent verification

After a build, use Python 3.10+ for the optional test harness. On Windows run `py -3 tests\verify.py`. On Linux run `python3 tests/verify.py` and set `WINE=wine64` if needed. Tests run native programs in temporary folders under `build/`.

The suite compares the compiler generations, packs and unpacks every example and tool, checks the opcode directory against the packer, and exercises malformed graphs, maximum sizes, memory boundaries, rectangle clipping, 3D projection, depth occlusion, fog, near-plane clipping, input transitions, score, restart, pulse, pause, a full 20-ring flight, both Rally outcomes and the OBJ mesh. A separate integer oracle checks folded and runtime arithmetic against the same inputs. Replay tests exercise the graph and the drawing kernels. They do not exercise a desktop compositor, real keyboard or audio driver.

For a manual desktop check, launch Skytrail, Sunfall and Rally in turn. Move, resize, switch focus, try M and Escape, and play past a scoring event. In Skytrail check the upper-right FPS reading after half a second and again after regaining focus. Check that P freezes flight while the FPS meter keeps updating. In Sunfall use P to pause and resume. In Rally check Space between serves. For timing comparisons use the same replay on the same host with identical game outputs. See [the profiling walkthrough](guide.md#replay-or-profile-a-game).

## Package a build

After running the tests on Linux, `tools/bundle.sh` builds a standalone Skytrail ZIP and the full game kit under `build/`. Both use a fixed file order and timestamp. The standalone archive contains the executable, its controls and the source listing. The kit also contains the tools, scripts, graphs, test inputs and examples.

## Remaining constraints

There is one native target, one simulation thread and a fixed 480 × 270 software framebuffer. Graph values are integers. The renderer uses SSE2 floating-point math and x87 trigonometry internally. The language lacks user function calls, GPU shaders, networking, debugger symbols and exception unwind records. The executables are unsigned. Graph validation does not sandbox execution. Keep timeouts and process isolation around generated programs from untrusted sources.

## Build Dustwake

The native build still works by itself. The optional browser build also requires Node.js 22 or later with npm, and dependencies pinned in [web/package-lock.json](../web/package-lock.json). From the repository root on Windows, use Command Prompt.

```bat
npm ci --prefix web
web\build.cmd
node tests\web.mjs
```

On Linux x86-64, choose the Wine loader installed on your machine.

```sh
export WINE=wine64
npm ci --prefix web
./web/build.sh
node tests/web.mjs
```

Both scripts run the existing native build, compile [the WebAssembly compiler graph](../compiler/wasm.asm) to `build/wasm.exe` and use that binary to emit WebAssembly for itself and the packer. They also build the Dustwake transaction as both a native Windows tool and WebAssembly. The playable result is **`build/Dustwake.html`**. The similarly named `build/dustwake.exe` is a console tool for comparing individual simulation steps.

[web/build.mjs](../web/build.mjs) bundles the browser host with esbuild and embeds the fonts, cover art, software notices, two compiler tools and plain-text AXIOM source. Three.js, PeerJS and the font assets are included at build time. Repacking browser or listing changes with `npm run build --prefix web` only requires the two already-built tool modules. For compiler edits or native parity tests, repeat the full build.

[tests/web.mjs](../tests/web.mjs) checks that the WebAssembly backend reproduces itself, that the native compiler running inside WebAssembly reproduces Windows binaries, that game opcodes reach the draw import, and that invalid graphs report the expected errors. It reads the actual HTML to compile the embedded listing, changes magazine capacity in memory, checks simulation snapshots against Windows output, then exercises 18,000 ticks of six-player collision and three bot matches. These are correctness checks. They do not measure displayed FPS.

For a browser smoke test, run `node web/check.mjs`. It uses installed Edge on Windows or Chrome elsewhere. Set the `CHROMIUM` environment variable to a Chromium executable to override discovery. It loads the production HTML offline, tests both local views and uses an instrumented test build for a deterministic two-tab duel. It checks the winning state, rematch and disconnect. The local transport test is independent of public signalling and physical network quality.

See [the ABI](axg1.md#webassembly-host) and [Dustwake's player and developer guide](dustwake.md).
