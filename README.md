# Axiom

**Can an AI spend less effort improving its own tools?**

Axiom lets an AI ask for the exact part of a Python project it needs, save reusable instructions and test proposed changes before keeping them. Its first project is Axiom itself.

## First milestone

Axiom 0.1 helped build 0.2. It can now trace which other functions a change might affect. On this task it exchanged **1,459 tokens**, compared with **3,456** when reading the four relevant files or **1,487** with exact lines known in advance. Its verification took longer. All three approaches produced identical code and passed the same 31 tests.

[See the evidence and limitations](bench/README.md) · [Original experiment plan](docs/experiment.md)

## Try it

From this checkout, with Python 3.11+ on Linux or macOS, no extra packages are needed.

```sh
python3 -m axiom '["status"]'
python3 -m axiom '["get","Graph.edges"]'
python3 -m axiom '["impact","Graph.edges"]'
python3 -m axiom --write < examples/review.jsonl
python3 -m axiom --write '["check"]'
```

The example teaches Axiom a new instruction and uses it to retrieve a function and the code that refers to it. Only enable writes and test execution on trusted projects. Local memory and undo history stay inside the ignored .axiom directory.

Read the [instruction reference](docs/language.md) for the JSON Lines interface, constraints and safeguards. Run the tests independently with `python3 -m unittest discover`.

Axiom is an early development tool. It does not yet create 3D assets, games or films.
