# Working on Axiom

The first client of this project is the AI maintaining it. Aim to reduce the total cost of a **verified** change. The project owner wants plain-language outcomes and can leave implementation details to the agent.

## Fast orientation

From this checkout on Linux or macOS, use Python 3.11 or newer. The core has no external dependencies.

```sh
python3 -m axiom '["status"]'
python3 -m axiom --blocks '["focus","Graph.edges",1200]'
python3 -m axiom '["impact","Graph.edges",5]'
```

Replace the example symbol with the one being changed. Use `["find","word"]` to locate it. `focus` limits the value to a UTF-8 byte budget. Read errors and omissions explicitly. The reference graph is approximate. Use normal search and inspection wherever necessary.

## Making changes

- Inspect Git state first. Preserve existing work. For Python edits, try Axiom's own `plan` and `apply` operations using the revision returned from a fresh read. Each edit is a path, one unique old substring and replacement text. See [the protocol](docs/language.md). Use other editing tools for unsupported tasks.
- Run `python3 -m unittest discover` to test independently. The `--write` flag enables test execution and edits. Only run trusted code. The verification copy includes Python files only. Use [the separate integration test](docs/agents.md) after changes to MCP. Restart any long-running interpreter after editing it.
- Local state in `.axiom/` includes source backups. Keep it out of commits. Version useful reusable recipes as JSON Lines, as in [the example](examples/review.jsonl).
- For performance claims, compare equivalent outputs. Read [the experimental limits](bench/README.md). Preserve pinned historical measurements and publish new runs separately. Report regressions and costs outside the measurement.

## Studio

- Read [the Studio reference](docs/studio.md) before authoring a scene. Inspect with `python3 -m axiom --blocks < examples/meridian.ax`. Scene programs and the C++ renderer are outside the Python snapshot.
- After changes to Studio, run `python3 integration/studio_smoke.py` and inspect relevant frames. Keep scratch renders outside version control. Only publish deliberate gallery outputs.
