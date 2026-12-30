# Did Axiom help build Axiom?

**Yes for the amount of code an AI needs to exchange, with a clear limit.** In this first case Axiom used 58% fewer tool-message tokens than reading four relevant files. Against a developer given exactly the right lines to read, the difference was about 2%. Verification took longer in Axiom.

## One change, three ways

The [plan](../docs/experiment.md) predates the implementation. The job was to add `impact`, which follows references from a function to its users, then their users. The [starting point](https://github.com/ollie7671/Axiom/tree/c02fe8d8820f5ea4f1475e8a74b84e8d2f76bed2) is 0.1. The [result](https://github.com/ollie7671/Axiom/tree/f905ef9cd8bf1144ba2a3c9e9064e9e1710fcc53) is 0.2.

| Workflow | Agent sent | Agent received | Total tokens | Median tool time |
| --- | ---: | ---: | ---: | ---: |
| Read the four known files | 821 | 2,635 | 3,456 | 3.97 s |
| Read just the seven known spans | 894 | 593 | 1,487 | 4.53 s |
| Axiom 0.1 | 696 | 763 | 1,459 | 5.27 s |

All three new tests failed on the base. All 31 tests passed after each change. Each replay reproduced all 16 Python files of the target, byte for byte. All paths delivered the same seven source excerpts. See the [raw measurements](impact/results.json).

Axiom's first in-process project query took a median 48.8 ms for 15 files. The unchanged query took 2.1 ms and parsed zero files. After a one-file change it took 10.7 ms and parsed one file. This measures index reuse. Most of the time to deliver a verified change went elsewhere, including running tests.

## How to reproduce

Use a full Git checkout with the two commits above, Python 3.11+, Node.js 20+, npm, Git and standard Unix tools. Run from the project root.

```sh
npm ci --prefix bench --ignore-scripts
python3 bench/replay.py --trace-dir .axiom/traces
```

The tokenizer is the only benchmark dependency outside the standard tools. The benchmark extracts the two pinned Python trees from Git and works in temporary directories. It executes trusted historical tests. It does not edit the checkout. The optional trace directory contains every message counted. Use `--rounds 1` for a quick integrity check, or `--out PATH` to save a new report.

## What the numbers mean

- The AI authored the edit. The actual [read](impact/read.json) and [apply](impact/apply.json) requests were sent to the 0.1 CLI. During development the two replay responses were compared to the live responses. They matched. No failed Axiom requests occurred in that two-request change. Formatting, additional quality checks and documentation after the target are outside this experiment.
- The alternatives are controlled scripts. One uses cat on just the known files. The other gets exact line numbers for free and uses sed. Both apply a zero-context Git patch and run the same unittest suite. Axiom additionally checks the source revision, compiles all sources, creates a separate test copy and records recovery data. The scripts run in fresh disposable copies and have no undo journal.
- The table counts each request and response separately using gpt-tokenizer 4.1.2 with o200k_base. Axiom uses the JSON messages inside its CLI. Shell workflows count command text, patch stdin and output. Transport line terminators and shell launch wrappers are excluded. Only the variable printed test duration is normalized. Replays rotate the three workflows across three rounds. Times include starting the tools, editing and testing. Index timings use seven fresh processes and exclude interpreter startup.
- This is a boundary measurement on one task. It excludes reasoning, chat, tool schemas, environment setup, prompt caching, writing the original interpreter and benchmark, and creating the request files. The author already knew the code. No other model independently solved the task. The counts do not establish an API bill, general productivity gain, or faster elapsed development. A concise hand-written patch or editor tool can change the result. Treat the 28-token gap against known spans as a near tie.

## Did the next optimization help?

We noticed that returning the seven source excerpts inside JSON used more tokens than the unescaped text. That observation motivated the optional [raw blocks format](../docs/language.md#raw-blocks) in 0.3. Run `python3 bench/transport.py` after the npm setup above to repeat the comparison.

The new interpreter replayed the same two requests on 0.1. It checked that both decoded requests and responses matched the originals and reproduced all 16 target sources. The **1,317 tokens** in that replay represent a further **9.7% reduction** from 1,459. The 0.3 format was developed after seeing the original measurement. This is a retrospective replay.

As a second check, the script fetched every class, function and method from the 0.3 engine and tests individually. The 97 requests and responses used 21,452 tokens with blocks and 23,930 with plain JSON, a 10.4% reduction. Of those responses, 74 got shorter, 23 stayed the same and none got longer. The encoder falls back to JSON based on character length. It cannot guarantee a token reduction on other inputs or tokenizers. [View measurements](impact/transport.json).

## Can we reduce the time to open a project?

Axiom grouped the six SQLite table creations and the first index update into one transaction. Running `python3 bench/startup.py` compares the two pinned commits with the same 20 Python files, alternating which engine goes first across 20 pairs. The script requires identical results. It times the first and second requests inside a fresh process, excluding Python startup and copying the files.

Median first-query time went from **50.2 ms to 33.7 ms**. The median of the individual paired reductions was 29.1%. The unchanged query went from 2.41 ms to 2.49 ms. Storage and machine load affect the results. These measurements apply to opening a new project index. They do not show an improvement in the full test cycle. [See the individual times](impact/startup.json).

## Repeating queries and parallel checks

Run `python3 bench/iteration.py` after the tokenizer setup. The [pinned replay](iteration.json) follows three symbols during the parallel-test implementation. We read them before the edit, confirm an unchanged view and read again after the edit. Reconstructing all three complete responses from tracked updates matched ordinary reads and reduced tool messages from **1,854 to 1,106 tokens** including setup. A single read costs slightly more with tracking. This helps when the client retains the previous data. A client that knows nothing changed can simply skip that query.

On this Linux host with four CPU cores of quota, the same 46 tests took a median **3.74 seconds** with one worker and **1.94 seconds** with three workers over six measurements per mode in alternating order. Median CPU time rose from 3.53 to 4.55 seconds, including child processes. Wall time includes starting the CLI, copying, compiling, discovery and verification. These tests include independent subprocess workloads. Other suites can see smaller gains or slowdowns.

## Rendering the same animated asset

The [rendering run](frames.json) compares the same 659 mesh instances, 192,632 triangles, frame positions, camera and image dimensions. Axiom reads the scene program. Blender 4.3.2 imports the animated GLB. The Blender script checks the geometry totals and world-space positions of the camera and outer planet at five points before rendering.

| Pipeline | Configuration | Median time per PNG |
| --- | --- | ---: |
| Axiom Studio | CPU rasterization, 2×2 supersampling, 2048 shadow map | 0.580 s |
| Blender Cycles | CPU path tracing, 4 samples, 4 maximum bounces, no denoiser | 1.230 s |

This measures **two different ways of making previews**. Axiom shades visible surfaces using shadow maps, local occlusion, analytic studio reflections and bloom. Cycles follows light paths, including indirect lighting and reflections between objects. It uses its own light rig and color management. This Blender build lacks OpenImageDenoise and the low-sample Cycles frames show substantial noise. The GLB carries baked material textures and a camera. It does not encode Axiom's background, lights or postprocessing. The images are not visually equivalent. The timings say nothing about GPU rendering, Eevee, generative video models or the relative speed of programming languages.

We rendered frames 55, 112 and 182 at 960×540 three times each per pipeline with four threads on a Linux x86-64 CPU. The table uses the median of all nine samples. Axiom times include serializing geometry, launching a prebuilt renderer and writing PNG. Blender timings start at the render call in a running process with persistent data enabled and include writing PNG. Both exclude installation, import or compilation of the scene, building the native binary and the one-time GLB export.

To reproduce from a full checkout with Blender, Python and a C++17 compiler installed, run `python3 bench/frames.py .axiom/comparison` with a fresh output folder. That saves all six PNG views and a timing report. Use the published commit in the report for the original source. The [studio guide](../docs/studio.md) covers rendering options.
