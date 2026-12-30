# Axiom

**A development environment for AI agents that helps build its own next version.**

An agent can ask for a function and its users, work within a context budget, and try an edit on a temporary copy. Axiom runs the tests before it changes the working files. It records the previous state so the change can be undone.

## What has it achieved?

Axiom 0.1 helped build 0.2. An AI supplied the change and Axiom installed it after checking all 31 tests. The new feature traces how a change to one function could affect other parts of the project.

| Ways to make the same verified change | Tokens exchanged with tools |
| --- | ---: |
| Read the four relevant files | 3,456 |
| Read just the right lines, given their locations in advance | 1,487 |
| Use Axiom 0.1 | 1,459 |
| Replay with Axiom 0.3's compact format | **1,317** |

The first run saved **58%** against reading the four files. It was close to the exact-line approach and took longer to verify. The later format saved another **9.7%** on replay. All approaches produced the same Python files, byte for byte. These figures measure tool messages for one task. Overall AI costs and development speed remain open questions.

[Measurements and reproduction steps](bench/README.md) · [Original experiment plan](docs/experiment.md) · [The first self-edit](https://github.com/ollie7671/Axiom/commit/f905ef9cd8bf1144ba2a3c9e9064e9e1710fcc53)

## What works in 0.4

- **Project memory.** Reuse previous analysis, save notes and define new instructions. Source backups and local memory stay on the machine.
- **Focused context.** Fetch an exact definition with nearby code under a byte limit. Explore likely dependencies before editing.
- **Verified changes.** Check the project revision, preview edits, test them on a separate copy and recover from interrupted writes.
- **Agent access.** Use a command line or connect an AI client locally through the Model Context Protocol. Editing is off by default.

Axiom currently works with Python projects that use standard-library tests. The instruction language is designed for agents. The underlying interpreter is written in Python. Axiom does not train a model or run a background agent. Games, 3D assets and film production are longer-term goals.

## Try it

From this checkout, use Python 3.11+ on Linux or macOS. The core needs no installation.

```sh
python3 -m axiom '["status"]'
python3 -m axiom --blocks '["focus","Graph.edges",1200]'
python3 -m axiom '["impact","Graph.edges",5]'
python3 -m axiom --write < examples/review.jsonl
python3 -m axiom --write '["check"]'
```

The example teaches Axiom a reusable instruction to retrieve a function and its callers. Run the tests independently with `python3 -m unittest discover`.

**Use a trusted checkout.** Tests run with the permissions of your account. The temporary copy keeps ordinary test writes away from the working files, but cannot contain malicious code.

[Connect an AI client](docs/agents.md) · [Instruction reference](docs/language.md) · [Develop Axiom](AGENTS.md)
