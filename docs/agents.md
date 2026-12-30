# Connecting an agent

The simplest integration is a local process. Start `python3 -m axiom --root /absolute/project` from this checkout and exchange JSON Lines over stdin and stdout. A persistent process amortizes startup across requests. For source-heavy context, the one-shot `--blocks` mode can save tokens. See the [language](language.md).

## Optional Model Context Protocol server

Install the extra in a dedicated environment. From the Axiom checkout run

```sh
python3 -m venv .venv
.venv/bin/python -m pip install '.[mcp]'
.venv/bin/python integration/mcp_smoke.py
```

An MCP host that accepts a JSON server list can use the following entry. Substitute the absolute paths on the machine running the agent.

```json
{
  "mcpServers": {
    "axiom": {
      "command": "/absolute/Axiom/.venv/bin/axiom-mcp",
      "args": ["--root", "/absolute/project"]
    }
  }
}
```

The process communicates through local standard input and output. It does not open a port, call a model or require an API key. Your host determines what data goes to a model.

The default tool, `axiom`, takes one structured input. A useful first request is

```json
{"request":["focus","Graph.edges",1500]}
```

On Axiom itself this retrieves the implementation together with a bounded selection of its users and dependencies. Use `["find","edges"]` to discover names, `["impact","Graph.edges",5]` to follow possible consequences and `["status"]` to check for missing or ambiguous evidence.

To enable changes in a trusted workspace, add `--write` to the server arguments. This exposes a separate `axiom_write` tool. The original tool still rejects changes. Test execution can run arbitrary project code with the server account's permissions. Use a disposable or otherwise isolated environment and keep the host's approvals in place. Read access exposes included Python sources and saved notes to the client. Both modes maintain a local index.

Restart the server after updating the installed package. A local installation from this repository is a snapshot. For active development install with `pip install -e '.[mcp]'` and restart after editing the engine. Keep editable checkouts trusted.

## Verification

The smoke test starts two real clients and child processes against a temporary project. It checks tool discovery, retrieval and denial of writes through the read tool in both modes. It then submits an incorrect edit, a correct edit and an undo. The standard-library suite remains independent of MCP. The historical token benchmark uses CLI messages. MCP host envelopes and tool schemas can change the actual counts.
