# Axiom

**A programming environment for AI agents.** Axiom's first job is to make the next verified change to its own code cheaper. Its first creative project is a working mechanical model of a solar system.

[![Meridian, a brass orrery under a moving camera](gallery/studio.png)](https://github.com/ollie7671/Axiom/raw/refs/heads/main/gallery/meridian.mp4)

[Watch Meridian](https://github.com/ollie7671/Axiom/raw/refs/heads/main/gallery/meridian.mp4) · [Watch the ink version](https://github.com/ollie7671/Axiom/raw/refs/heads/main/gallery/meridian-ink.mp4) · [Open the 4K still](gallery/meridian-4k.png) · [Download the animated 3D model](https://github.com/ollie7671/Axiom/raw/refs/heads/main/gallery/meridian.glb)

## What can it make?

One [scene program](examples/meridian.ax) describes the geometry, materials, moving gears, planets and camera. Axiom builds 659 objects from 75 meshes. Change one setting and the same shot becomes an ink illustration or a blueprint. The two eight-second films are silent 1920×1080 renders at 24 frames per second.

| Ink | Blueprint |
| --- | --- |
| [![Ink illustration of the orrery](gallery/ink.png)](gallery/ink.png) | [![Blueprint of the orrery](gallery/blueprint.png)](gallery/blueprint.png) |

Studio uses a local CPU renderer. Python compiles the scene, C++ draws the pixels and FFmpeg encodes movies. Once an agent has described a scene, you can reproduce it without an AI service or Blender. An animated GLB lets you take the same asset into another renderer. Axiom currently creates procedural objects and rigid motion. It has no trained text-to-video model.

On one four-thread CPU preview test, the median time was **0.58 seconds** for Axiom and **1.23 seconds** for Blender Cycles. Both rendered the same asset and camera at 960×540. The lighting methods and image quality differ. This tells us about the cost of these two preview setups. It gives no general ranking for film quality, GPU speed or AI video.

[Studio guide](docs/studio.md) · [Rendering comparison and limitations](bench/README.md#rendering-the-same-animated-asset)

## How does it help build itself?

An agent can ask for a function and its users, work within a context budget and try an edit on a temporary copy. Axiom runs the tests before it changes the working files. It records the previous state so the change can be undone.

Axiom 0.1 helped build 0.2. An AI supplied the change and Axiom installed it after checking all 31 tests. The new feature traces how a change to one function could affect other parts of the project.

| Ways to make the same verified change | Tokens exchanged with tools |
| --- | ---: |
| Read the four relevant files | 3,456 |
| Read just the right lines, given their locations in advance | 1,487 |
| Use Axiom 0.1 | 1,459 |
| Replay with Axiom 0.3's compact format | **1,317** |

The first run saved **58%** against reading the four files. It was close to the exact-line approach and took longer to verify. The later format saved another **9.7%** on replay. All approaches produced the same Python files, byte for byte. These figures measure tool messages for one task. Overall AI costs and development speed remain open questions.

[Measurements and reproduction steps](bench/README.md) · [Original experiment plan](docs/experiment.md) · [The first self-edit](https://github.com/ollie7671/Axiom/commit/f905ef9cd8bf1144ba2a3c9e9064e9e1710fcc53)

In a later experiment, an agent tracking three definitions across three reads exchanged **1,106 tokens** instead of **1,854**. A single tracked read costs slightly more. Running the same 46 tests with three workers reduced median verification time from **3.74 s to 1.94 s** at a cost of about 29% more CPU time. [See the measurements](bench/README.md#repeating-queries-and-parallel-checks).

## Development tools

- **Project memory.** Reuse previous analysis, save notes and define new instructions. Source backups and local memory stay on the machine.
- **Focused context.** Fetch an exact definition with nearby code under a byte limit. Explore likely dependencies before editing.
- **Verified changes.** Check the project revision, preview edits, test them on a separate copy and recover from interrupted writes.
- **Agent access.** Use a command line or connect an AI client locally through the Model Context Protocol. Editing is off by default.

Axiom's verified editor currently works with Python projects that use standard-library tests. The instruction language is designed for agents. Its bootstrap interpreter is written in Python. An AI supplies the ideas and edits. Axiom does not run an agent in the background.

## Try it

From this checkout, use Python 3.11+ on Linux or macOS. The core needs no installation.

```sh
python3 -m axiom --blocks < examples/meridian.ax
python3 -m axiom '["status"]'
python3 -m axiom --blocks '["focus","Graph.edges",1200]'
python3 -m axiom '["impact","Graph.edges",5]'
python3 -m axiom --write < examples/review.jsonl
python3 -m axiom --write '["check"]'
```

The first command counts the meshes and triangles in Meridian. The JSON Lines example teaches Axiom a reusable instruction to retrieve a function and its callers. Run the tests independently with `python3 -m unittest discover`.

**Use a trusted checkout.** Tests run with the permissions of your account. The temporary copy keeps ordinary test writes away from the working files, but cannot contain malicious code.

[Connect an AI client](docs/agents.md) · [Instruction reference](docs/language.md) · [Develop Axiom](AGENTS.md)
