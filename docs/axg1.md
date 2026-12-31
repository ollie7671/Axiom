# AXG1 reference

[Machine-readable opcode directory](axg1.json) · [First game](guide.md) · [Compiler internals](build.md)

An AXG1 program is a graph of 32-bit values with an explicit order for effects. Edges describe data dependencies. Records execute in file order, with structured regions for choices and loops. This makes state snapshots, drawing order and I/O unambiguous. Both the Windows and WebAssembly backends execute a graph on one thread.

## Binary format

All integers are little-endian. The 16-byte header contains the ASCII bytes `AXG1`, then three unsigned 32-bit integers giving profile (0 tool, 1 game), node count and payload length in bytes. Exactly that many 16-byte nodes follow, then the payload. No trailing data is allowed.

| Offset in record | Size | Meaning |
| --- | --- | --- |
| 0 | 2 | Opcode |
| 2, 4, 6, 8, 10 | 2 each | Up to five input node IDs in argument order |
| 12 | 4 | Immediate for const, get, set or sys |

ID 0 always means the number zero. Node IDs are one-based and equal the record offset divided by 16. An edge can only name an earlier result in the same or an enclosing open scope. An effect has no result. Unused fields must be zero. A node inside a loop is evaluated for each iteration. Use state slots to carry values across iterations, closed regions or ticks.

For example, this complete 48-byte game clears the screen to teal. A producer can write the bytes directly.

```text
41 58 47 31  01 00 00 00  02 00 00 00  00 00 00 00
01 00 00 00  00 00 00 00  00 00 00 00  c9 ee 32 00
27 00 01 00  00 00 00 00  00 00 00 00  00 00 00 00
```

To change a constant while preserving graph topology, replace four bytes at `16 * id + 12` after checking that the record's opcode is 1. Check the resulting graph with `axiom.exe input.axg`. Inserting nodes changes later IDs. Remap all affected edges or edit a listing and repack it.

## Listings

`pack.exe` accepts a compact ASCII-compatible format, one instruction per line. A listing begins with `game` or `tool`. Lowercase operation names and symbols are case sensitive. Spaces and tabs separate tokens. Blank lines and semicolon comments are allowed. Save without a BOM. Both LF and CRLF work.

The order is opcode, result name if present, immediate if present, then edges. Results must have unique names. Names cannot start with a digit or a minus sign. Use decimal or `0x` hexadecimal literals, with an optional leading minus. The magnitude must fit in 32 bits. A literal in an edge position creates an implicit const node, except for zero.

| Listing | Meaning |
| --- | --- |
| `const width 480` | A constant with an immediate value |
| `get x 3` | Snapshot state slot 3 |
| `add nx x 1` | Compute x + 1 |
| `set 3 nx` | Store the result in slot 3. Earlier snapshots keep their original value. |
| `sys tick 0` | Read a host field by its immediate index |
| `if flag` … `end` | Execute the region when flag is nonzero |
| `loop` … `again test` | Execute at least once and repeat while test is nonzero |

State has 4,096 slots, initially zero. A game retains slots and scratch memory between ticks. Tools run once per invocation. A game graph may loop indefinitely and freeze the window. Give loops explicit termination conditions.

## Value operations

All values are 32-bit bit patterns. Addition, subtraction and multiplication wrap. Comparisons return 0 or 1. A predicate accepts any nonzero value, while `and` is bitwise. To combine unrelated input bits as booleans, first use `ne` with zero.

| Opcodes | Inputs | Result |
| --- | --- | --- |
| add, sub, mul | a b | Wrapping sum, difference or product |
| div, mod | a b | Unsigned quotient or remainder. Both return zero for a zero divisor. |
| and, or, xor | a b | Bitwise operations |
| shl, shr, sar | a count | Left shift, logical right shift, arithmetic right shift. Counts use five low bits. |
| eq, ne, lt, ult | a b | Equal, different, signed less than, unsigned less than |
| min, max | a b | Signed minimum or maximum |
| select | test yes no | Choose an already computed value |

## Memory and assets

| Region | Read | Write | Address space |
| --- | --- | --- | --- |
| Embedded payload | data8, data32 | — | 4 MiB |
| Persistent scratch | load8, load32 | store8, store32 | 1 MiB |
| Tool input file | in8, in32 | — | 8 MiB |
| Tool output file | — | out8, out32 | 8 MiB |

Reads take a byte address. Writes take an address and value. The 8-bit operations zero-extend reads and store the low byte. Unaligned words are legal. The starting address is masked modulo the region size. A word crossing the final byte continues into private padding, never another region. The rest of each region starts zero-filled. Track valid lengths explicitly.

Listing directives append bytes in order to a single payload. They are processed at pack time, regardless of surrounding control flow.

* `asset hero` defines a const result equal to the current payload offset.
* `string message HELLO WORLD` defines the same kind of result, then appends the rest of the line and a zero byte. Trailing spaces and semicolons are part of the string.
* `bytes 17 14` appends unsigned bytes. `words 0x123456 0` appends little-endian 32-bit values.
* `pixels ..1fa..` appends one byte per hex digit with a dot for zero.

## Game profile

Games run at a target of 60 ticks per second, on a 480 × 270 framebuffer. Each graph invocation updates the game and draws a frame. The window displays the latest frame. The `sys` fields are tick modulo 2³² (0), held mask (1), newly pressed mask (2), newly released mask (3) and measured frames per second (4). Taps are sampled at tick boundaries.

`sys fps 4` returns the rounded rate of successful foreground `StretchDIBits` calls in the last sample, updated roughly every half second using the Windows performance counter. Several simulation ticks can precede one presentation. This measures application submissions. Windows and the monitor can display fewer distinct frames. The value is zero during warm-up, after losing focus until a fresh sample is ready, and in offline replays. Show a placeholder such as `--` while the meter is zero.

| Mask | Keys |
| ---: | --- |
| 1 | Left or A |
| 2 | Right or D |
| 4 | Up or W |
| 8 | Down or S |
| 16 | Space, Enter or Z |
| 32 | P |
| 64 | Shift or X |
| 128 | M |

Escape exits the native player. The game decides what the other keys do.

| Effect | Inputs | Behavior |
| --- | --- | --- |
| clear | rgb | Fill framebuffer |
| rect | x y width height rgb | Signed coordinates and dimensions, clipped to the framebuffer |
| sprite | x y scale offset | Palette sprite from the payload, scale 1–8 |
| text | x y scale rgb offset | Zero-terminated string, ASCII space through Z, up to 80 bytes |
| number | x y scale rgb value | Unsigned decimal |
| sfx | startHz endHz ms volume | One asynchronous triangle sweep, 0–6000 Hz, 1–500 ms, volume 0–100 |
| camera | x y z focal horizon | Start a 3D pass and reset its depth, rotation and fog |
| rotate | yaw pitch roll | Set absolute model orientation in degrees |
| fog | rgb start end | Fade distant meshes toward a colour |
| mesh | offset x y z scale | Draw an indexed triangle mesh at a world position with scale in percent |

Colours are `0xRRGGBB`. Coordinates start at the top left. Text and numbers use a 5 × 7 font with six-pixel advance and scale 1–16. Sprites start with width and height as bytes, then 15 packed RGB words and width × height index bytes in row order. The low nibble of each index selects the palette, 1 through 15. Index 0 is transparent. Invalid scales and out-of-region sprite or text pointers draw nothing. Sound at zero volume or outside supported ranges does nothing. A new sound replaces the previous one.

### 3D drawing

Call `camera` at the start of each 3D pass. It clears the depth buffer and leaves existing colour pixels intact. This allows a sky or background to be drawn first. The camera looks down positive Z. Positive X points right and positive Y points up. Positions are signed integers. The focal length in pixels is clamped to 1–4,096. Given camera-relative coordinates, projection gives `screenX = 240 + focal * X / Z` and `screenY = horizon - focal * Y / Z`. The renderer clips triangles at Z = 8, draws both windings and compares interpolated reciprocal depth per pixel. The nearest surface wins. A later 2D effect draws over the scene independently of depth.

`rotate` replaces the current transform for subsequent meshes. The renderer applies roll first (positive lifts the right wing), then pitch (positive raises the nose), then yaw (positive turns the nose right). Rotation is about the local origin before world translation. `fog` mixes each face colour linearly with the fog colour according to the model origin's camera-relative Z. Models at or beyond the end distance are skipped. A non-increasing range turns fog off.

The mesh offset points into the payload. Supply a vertex count (3–4,096) and triangle count (1–8,192), followed by one signed XYZ triple per vertex and one record of four words per triangle. Each triangle uses three zero-based vertex indices and a flat RGB colour. Every word occupies four bytes. The renderer skips invalid counts, out-of-region tables and scales outside 1–4,096 percent. An invalid index skips that face. The region limit is the entire zero-filled 4 MiB payload address space.

This complete example draws a spinning octahedron and a live frame meter.

```text
game
asset gem
words 6 8
words 0 55 0   -40 0 0   0 0 -40   40 0 0   0 0 40   0 -55 0
words 0 1 2 0x7afad4   0 2 3 0x49aacb   0 3 4 0xffc450   0 4 1 0xff7351
words 5 1 2 0x36a790   5 2 3 0x295aa9   5 3 4 0xed7831   5 4 1 0xcc443e
sys tick 0
sys fps 4
mod yaw tick 360
clear 0x102943
camera 0 0 0 240 135
rotate yaw 15 0
mesh gem 0 0 180 100
string label FPS
string blank --
text 402 12 2 0xfff8e4 label
if fps
    number 442 12 2 0x60ffcb fps
end
eq sampling fps 0
if sampling
    text 442 12 2 0x60ffcb blank
end
```

See [Skytrail](../examples/skytrail.ax) for a moving camera, a procedural course display and independently rotating aircraft parts. The graph uses 32-bit integers. Its renderer uses floating-point math internally, so pixels near triangle edges can vary slightly across processors.

## Tool profile

Field 0 gives the input byte count. The tool reads one input snapshot and writes one optional output through the memory regions above. `finish length` returns the first length bytes. Falling through returns zero bytes. `error code position` with a nonzero code exits unsuccessfully and reports the position to stderr. Use a nonzero error code. The host opens the output only after successful graph execution. It holds the input against overwrite, including a same-path output. A successful run can replace another existing output. A disk write failure can leave partial output.

## Replay

`replay.exe game.axg runner.exe` compiles the same graph with an offline host. Run `runner.exe inputs.keys output`. The input starts with a mode byte followed by 1–16,384 bytes, each a complete held-key mask for one tick. The previous mask starts at zero. The host calculates the pressed and released masks. Graphics are executed, sound is suppressed and the program runs without display pacing.

| Mode | Output |
| --- | --- |
| 0 | Final top-down BMP, 480 × 270, 32 bits per pixel |
| 1 | One record per tick, each containing slots 0–63 as 64 little-endian u32 values after the update |
| 2 | CSV with tick index and elapsed nanoseconds around the native graph call, capped at 4,294,967,295 ns |

## Limits and diagnostics

Graphs have 1–65,535 nodes, at most 64 open regions and at most 4 MiB of payload. The listing tools currently support 32,768 symbols and 524,256 payload bytes. Input to pack is capped at 8 MiB minus four bytes. Use the binary format for larger payloads. Validate before unpacking. The compiler performs structural checks and does not prove termination, gameplay correctness or safety of arbitrary native executables.

Diagnostics are JSON on stderr, such as `{"error":18,"at":42}`. For compiler errors the location is a node ID, or 0 for the header. For packer errors it is normally a one-based line. Success returns 0, failure returns 1.

| Code | Meaning |
| --- | --- |
| 1 / 2 / 3 | Wrong argument count / input I/O or size / output I/O or size |
| 4 / 5 | Unsupported seed instruction / invalid replay |
| 10 / 11 / 12 / 13 | Header or magic / profile / count or capacity / length mismatch |
| 14 / 15 / 16 / 17 | Opcode / profile mismatch / invalid immediate / nonzero unused edge |
| 18 / 19 | Forward or self edge / effect used as value or out-of-scope value |
| 20 / 21 / 22 | Nesting too deep / malformed or unclosed region / code capacity |
| 30 / 31 / 32 | Missing or repeated profile or empty listing / unknown instruction / wrong fields |
| 33 / 34 / 35 / 36 | Duplicate name / undefined name / invalid number or digit / listing capacity |
| 50 | Box example expects three digits from 1 to 9 |

## WebAssembly host

[compiler/wasm.asm](../compiler/wasm.asm) declares a second AXIOM compiler graph. Run `wasm.exe program.axg program.wasm`. The graph directly emits a WebAssembly 1.0 binary with a single defined function, AXG1 control regions, 32-bit locals and an active data segment when assets are present. Its target limit is 49,999 nodes plus the implicit zero local. A larger graph gives error 12. Other structure checks and integer semantics follow the Windows target. This backend emits all nodes, including unused values.

Each instance exports `memory` (341 pages of 64 KiB) and `run() → i32`. The host uses little-endian words. Instantiate a fresh module instance for each independent tool execution. For game ticks and explicitly stateful tools the host can retain the instance. Locals reset on function entry. Memory persists across invocations.

| Base | Size | Meaning |
| --- | --- | --- |
| `0x000000` | 16 KiB | 4,096 state slots |
| `0x004000` | 7 words | System fields 0–4 followed by error code and position |
| `0x010000` | 1 MiB | Scratch arena |
| `0x120000` | 4 MiB | AXG1 payload |
| `0x530000` | 8 MiB | Input bytes |
| `0xd40000` | 8 MiB | Output bytes |

**Tools** have no imports. Set system field 0 to the input byte count and copy the input into its region. On success, `run` returns the output byte count. Bounds-check it before copying. On `error` it returns -1 with diagnostics in system words 5 and 6. The [shared JavaScript host](../web/src/axiom.js) provides `newTool`, `execute` and `compile` for this interface.

**Games** import `env.draw(op, a, b, c, d, e)` with six i32 parameters and no return value. The host sets the same five system fields as the Windows game profile, calls `run` for a tick and receives one draw callback for each graphics or sound operation in program order. Unused arguments are zero. The host supplies rendering, asset access via linear memory and audio. The backend itself supplies no Windows window, renderer or timing loop. Dustwake uses a tool graph for its state transaction and a separate WebGL renderer, as explained in [its simulation format](dustwake.md#simulation-and-network-format).

The binary format and the system ABI are distinct. Never accept a WebAssembly module from another player as part of a match. The browser runs only its own copy of the game.
