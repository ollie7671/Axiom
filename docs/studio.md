# Axiom Studio

Studio turns a compact Axiom program into a scene of reusable 3D objects, their movement and a camera. One scene can produce an image, a silent video or an animated asset. An agent can inspect geometry without touching the file system or running native code.

[Meridian source](../examples/meridian.ax) · [4K still](../gallery/meridian-4k.png) · [Animated GLB](../gallery/meridian.glb)

| Studio | Ink | Blueprint |
| --- | --- | --- |
| ![Brass and enamel orrery](../gallery/studio.png) | ![Orrery on paper](../gallery/ink.png) | ![Orrery line drawing](../gallery/blueprint.png) |

## Run it locally

Start from the repository root on Linux with Python 3.11+ and a C++17 compiler. The reference run used g++ with OpenMP on a CPU. Studio runs locally without a GPU, Blender, cloud calls or AI weights. MP4 output also requires FFmpeg with the libx264 encoder. The standalone integration test uses FFprobe. Set CXX to a compiler executable to override g++.

```sh
python3 -m axiom --blocks < examples/meridian.ax
python3 -m axiom.studio examples/meridian.ax preview.png --time 0.22 --look blueprint
python3 -m axiom.studio examples/meridian.ax shot.png --width 3840 --height 2160 --time 0.22 --aa 2 --shadow 4096
python3 -m axiom.studio examples/meridian.ax film.mp4 --width 1920 --height 1080 --seconds 8 --fps 24 --aa 2 --shadow 3072
python3 -m axiom.studio examples/meridian.ax line.mp4 --width 1920 --height 1080 --seconds 8 --fps 24 --aa 2 --shadow 3072 --look ink
python3 -m axiom.studio examples/meridian.ax model.glb --seconds 8 --fps 24
```

Omit the output path to inspect a scene. Supply a fresh output path or pass `--replace` to overwrite a previous render. Studio writes into a temporary directory under the output parent and moves the finished file into place. The installed command is `axiom-studio`. Run only with trusted compilers and executables.

### Quality controls

- Images default to 1280×720. Each dimension must be 16–4096 pixels and video needs even dimensions. `--time` chooses a still at a normalized time from 0 to 1.
- `--aa 2` shades four samples per pixel. The range is 1–3 per axis with at most 36 million internal samples per frame. `--shadow` chooses the side of the square shadow map from 64 to 8192, default 2048. A 4K render at 2×2 uses over a gigabyte of RAM.
- Movies default to 6 seconds at 24 fps. The frame count is the rounded product, limited to 1–14,400. The first and last frames sample the endpoints. A one-frame movie samples time 0. Maximum duration is 600 seconds and maximum rate is 120 fps. Encoding uses H.264, yuv420p, CRF 15.
- `--look studio`, `--look ink` and `--look blueprint` select a finish for PNG or MP4. The last two use depth, normals, material and shadow data for outlines and crosshatching. The CLI overrides the optional scene setting. Changing the finish preserves the motion and framing.
- For repeated renders with the same trusted engine, build once and supply `--engine /absolute/path/to/binary`. Rebuild after native changes. Set OMP_NUM_THREADS to cap parallel workers. A typical Linux build is `g++ -std=c++17 -O3 -march=native -fopenmp axiom/studio/native.cpp -o /tmp/my-axiom-engine`. Use a private directory for executables.

## The scene language

A program is one JSON expression. Here a reusable satellite is instanced six times and the parent rotates the assembly.

```json
["scene",{"camera":[[-80,-30],25,10,0,0,0,36],"light":[-4,-3,7],"sky":"0a1530","power":1.4},
 ["mat","gold","ffb84e",0.85,0.23,0,"brushed","ffffff"],
 ["mat","sun","ff4206",0,0.3,3,"lava","ffdf68"],
 ["def","orb",1,["x",[{"$":0},0,0],[0,0,0],["sphere","gold",0.25,40]]],
 ["sphere","sun",0.7,80],
 ["torus","gold",2,0.03,96,12],
 ["x",[0,0,0],[0,0,[0,120]],["radial",6,0,["use","orb",2]]]]
```

The first object defines a camera as `[azimuth,elevation,distance,targetX,targetY,targetZ,verticalFov]`. Angles are in degrees. The system is right-handed with Z up. Azimuth zero places the camera on the positive X axis relative to its target. Elevation stays strictly between −89.99 and 89.99 degrees. Field of view is 1–120 degrees. The light is a nonzero direction toward the source. Sky and material colors are six hexadecimal digits in RGB order without a prefix. Power controls directional intensity.

Any camera or transform component can be a constant or a pair of endpoints. Local transforms interpolate linearly. The camera eases using `0.2t + 0.8t²(3−2t)`. Object rotations apply X, Y, then Z, followed by translation. A nested transform moves with its parent. Use nested pivots for an orbit with independent spin.

| Instruction | Operands after the instruction name |
| --- | --- |
| mat | name, base RGB, metal fraction 0–1, roughness 0.025–1, glow 0–100, pattern, tint RGB |
| def | local name, scalar parameter count 0–24, one body |
| use | local name and arguments. A body references parameter zero as `{"$":0}` |
| group | one or more children |
| x | translation triple, rotation triple, one or more children |
| radial | count 1–512, start angle, children to repeat at equal intervals about Z |
| box | material, full X, Y and Z lengths, bevel |
| cyl | material, radius, full height, bevel, segments |
| sphere | material, radius, segments |
| torus | material, major radius, tube radius, segments, tube sides 4–64 |
| lathe | material, ordered profile of 2–128 radius/height pairs, segments |
| gear | material, bore radius, root radius, tip radius, height, tooth count |

Material and macro declarations go at the top level before use. Patterns are `plain`, `marble`, `bands`, `lava`, `brushed`, `stone`, `stars` and `ripple`. Dimensions are positive and regular segment counts and gear tooth counts are 8–256. Use zero to disable a bevel. Lathe profiles sweep around Z. Trace the exterior upward and repeat the first point to close a ring. Equal shape specifications share indexed geometry across materials and instances.

Input is limited to 4 MiB. Compilation allows 30,000 expanded expressions, nesting depths below 32, 800,000 unique triangles and 3 million instantiated triangles. These limits protect against common mistakes. Only process trusted workloads.

## What is in the files?

The Axiom interpreter and geometry compiler run in Python. A compact binary stream sends geometry once and then a camera and transforms per frame to a C++ CPU rasterizer. It bins triangles into tiles, handles visibility and shadows, evaluates procedural materials and approximates ambient occlusion, reflections and glow. It works best for opaque objects viewed from outside. It has no indirect path tracing, glass, hair or character rigging. Avoid crossing geometry with the camera. It currently drops triangles that cross the near plane.

The GLB stores shared meshes, normals, material parameters, baked procedural colors for patterned surfaces other than brushed metal, and a perspective camera. A root rotation converts to glTF Y up. Rigid tracks are sampled at movie frame times. The last key is at (frames − 1) / fps. Animated field of view is rejected for GLB. Lighting, brushed microdetail, background, bloom and print styles are specific to the renderer. Other viewers will light the asset differently.

## Checks

`python3 integration/studio_smoke.py` builds the backend, renders three styles, compares one and two threads, decodes a short movie and checks an animated GLB. The [rendering comparison](../bench/README.md#rendering-the-same-animated-asset) also imports the public GLB into Blender and checks geometry and motion. Review the films visually alongside the counts. A fast or high-resolution render is only one part of quality.
