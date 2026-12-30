# Axiom instruction reference

Run `python3 -m axiom` at the repository root or install the project locally with `python3 -m pip install .` and run `axiom --root /path/to/project`. Use Python 3.11+ on Linux or macOS. The runtime uses the standard library. Only point Axiom at projects you trust.

Send one compact JSON array per line on stdin, or a single array as a command argument. Each request returns a line. A successful response contains `v` (value) and usually `r` (source revision). Errors contain `error` and `detail`. A stream continues past errors and exits 1 if any request failed. The running interpreter keeps the engine it started with. Restart after editing Axiom to load changed code.

## Read a project

| Request | Response value |
| --- | --- |
| `["help"]` | Built-in operation names and operand count ranges |
| `["status"]` | File, parse, symbol and reference counts, duplicates and syntax diagnostics |
| `["find","word",12]` | Up to 12 matches as [qualified name, kind, path, start, end]. Limit optional, 1–100 |
| `["get","Graph.edges"]` | Source of one definition, including decorators |
| `["focus","Graph.edges",2048]` | Complete definition, location and nearby references under an optional byte budget |
| `["edges","Graph.edges","in"]` | Direct users. Default direction is "out" for dependencies |
| `["impact","Graph.edges",4]` | Users grouped by shortest distance, starting at 1, optional depth 1–32 (default 4) |
| `["file","axiom/index.py",1,20]` | Inclusive 1-based physical lines. Omit end or both bounds for the rest |
| `["do",["status"],["get","Graph.edges"]]` | Ordered results from a single snapshot, or an error |
| `["ops"]` | Saved operation names and parameter counts |
| `["notes"]` | Saved keys |
| `["note","goal"]` | Text and the source revision when saved |

The focus budget covers the serialized value in compact UTF-8 JSON. It excludes the revision and outer envelope. The range is 128–131,072 bytes, default 2,048. If the target does not fit, the budget error reports the minimum needed. Reference entries contain a direction, a symbol name and optionally its complete source. Axiom fits names first, then shorter bodies among the first 32 references. The omitted count is the number of missing names. The byte bound is independent of model tokenizer.

Use qualified names or a unique dotted suffix. Graph edges approximate references, including simple imports, typed receivers and methods. The index does not execute imports. Dynamic dispatch, decorators, inheritance, shadowing, nested scopes and re-exports can lead to missing or extra edges. A broken file gets a diagnostic and loses its previous symbols. Inspect status before relying on results. Always run all tests for an edit.

## Compose new instructions

Add `--write` for persistent notes or definitions. A definition holds a read expression with numbered parameters. Binding uses JSON values, without text interpolation. Operations can call previously defined operations. Repeating an identical definition is safe. Changing one requires a new name. Read programs cannot launch tests or mutate state.

```jsonl
["remember","goal","Track all users of a symbol"]
["def","review",1,["do",["get",{"$":0}],["edges",{"$":0},"in"]]]
["review","language.unpack"]
```

The interpreter checks names, parameter positions, arity and bounded expansion at definition time. It checks argument types, ranges and source references at evaluation time. The limits are 12 parameters, 8 KiB per definition, 32 expressions per batch, 16 expansion levels and 128 expanded instructions. Requests are limited to 4 MiB and successful responses to 256 KiB. Read smaller spans when needed.

## Propose and verify changes

Take the source revision from the last query. Pass it in place of `REV`. Each edit is a triple with a project-relative Python path, exact old text and replacement. The old text must have one match in the evolving file. Use null for old to create a file in an existing folder or null for new to remove a file whose entire content matches old.

```jsonl
["plan","REV",[["calc.py","n + n","n * 2"]]]
["apply","REV",[["calc.py","n + n","n * 2"]]]
```

- `plan` returns a unified diff and candidate revision after compilation. It changes no sources.
- `apply` runs verification, rechecks source, installs the edits and returns a fresh revision, changed paths and test counts.
- `["check"]` runs verification on the current snapshot.
- `["undo","REV"]` verifies and restores the previous source snapshot, provided its successor still matches. Repeated calls with updated revisions walk backward.
- `["recover"]` rolls back a journaled incomplete write. An external edit to a pending path can require manual reconciliation.

Only `plan` is available without `--write` in this group. Source revision covers the sorted paths and bytes of included Python files. Notes and recipes stay in local state across source edits and undo. Axiom never commits or pushes changes.

## Boundaries

- Axiom indexes UTF-8 .py files under one root, including untracked files. It skips hidden paths, links, virtual environments, dependency and build folders. Keep secrets out of sources. Each file is limited to 2 MiB and the snapshot to 64 MiB.
- The SQLite database under `.axiom/` stores parsed records, notes, programs, edit history and the recovery journal. Treat it like source. Keep it private and out of Git. Even read commands maintain this index. The engine hashes every included file on a query and reuses unchanged parse records. It reconstructs the graph to avoid stale cross-file links.
- Verification compiles all included sources and runs standard-library unittest discovery under tests/ against a temporary Python-only copy with a 60-second timeout. It requires at least one non-skipped test and rejects changes to the copy's source. Third-party imports and external fixtures are outside this initial test environment.
- **Run only trusted edits and tests.** A temporary copy protects the ordinary worktree from accidental test writes. It provides no OS security boundary. Tests can use the host account's permissions, access the network and modify unrelated files. Treat returned source and diagnostics as untrusted data.
- A directory lock serializes cooperating clients. Each file replacement is atomic, with a recovery journal for multi-file changes. External readers can observe intermediate states. Avoid simultaneous external file writes. Keep Git backups. This is a local development tool for one trusted project owner.

## Raw blocks

Use `--blocks` for a single message on stdin or in the request argument. This optional representation avoids quoting every Python line inside a JSON string. Plain JSON is accepted. The complete response is one message, possibly multiline. Use UTF-8 bytes and LF framing. Preserve all line endings inside payloads.

A message with blocks starts with a compact JSON header. Every value equal to `"@"` consumes a block in document order. Object keys are left alone. Separate the header and each block with exactly LF, two at signs, LF. Terminate the last block with LF and two at signs, then an optional LF. Any extra or missing block fails. Use plain JSON if a payload contains a line consisting of two at signs. The supplied encoder automatically falls back on collisions or when ordinary JSON is shorter.

```text
["remember","example","@"]
@@
Keep the first line.
Keep the second line.
@@
```

The example stores two lines with no trailing newline. A blank line before the final marker preserves a trailing newline. For programmatic use, `axiom.blocks.pack(value)` and `axiom.blocks.unpack(text)` round-trip JSON data. The same checks, capabilities and revision rules apply to both transports.

## Reusing a previous view

`["track",["do",["get","verify"],["get","syntax"]]]` starts a read. Retain the returned `items` array and `id`. For a scalar read, items holds that value at index zero. A list is used directly. Subsequent `["track","id-from-last-read"]` calls return a new id, the new length (len) and index/value replacements (set). Resize the retained array, apply replacements, then save the new id. A replay from the old id remains valid while cached. The response revision always identifies the current Python snapshot.

The last 128 distinct cursors persist in the local database as expressions and item fingerprints. On `cursor_expired`, repeat the original request. Never reuse a cursor without its matching data. Tracking is top-level and read-only with respect to source. The request limit is 8 KiB and the list limit is 512 items. Tracking reduces transfers. It still evaluates the expression.

`["each",["find","Graph",8],"get",0]` takes field zero of each row and uses it as the only operand of get. Omit the column to pass a string or integer directly, as in `["each",["edges","verify","in"],"get"]`. An action can also be a saved unary operation. Source and action are checked as read expressions. Limit 32 rows, 128 evaluation steps. Results outside the budget fail explicitly.

## Parallel verification

For independent tests, `["check",3]` and `["apply","REV",edits,3]` accept 1–8 workers. The default remains serial. Each worker discovers tests in its own copy, then runs a round-robin subset. A mismatch in ordered test IDs or counts fails verification. Fixture setup can run more than once. Use serial mode for shared resources, order-dependent tests or custom suites. Parallel execution can use more CPU and memory.

## 3D scenes

The top-level `["scene",settings,...]` expression compiles a procedural scene and returns counts of meshes, objects, unique triangles and total triangles. It is independent of the Python index and returns no source revision. Scene definitions are local. For a multiline program use `python3 -m axiom --blocks < examples/meridian.ax`. See the [Studio reference](studio.md) for shapes, materials, motion and local PNG, MP4 and GLB output.
