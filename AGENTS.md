# Working on AXIOM

The purpose of this project is to let an agent make, compile and test Windows games using a small binary graph language.

* Read [the graph reference](docs/axg1.md) and [the operation directory](docs/axg1.json) before writing binary records. Prefer a small edit to an example listing when experimenting with gameplay. Preserve the names and comments in that listing.
* Keep game rules in AXIOM. Put new runtime capabilities in the shared hosts and document their behavior in the graph reference.
* Rebuild using [the build guide](docs/build.md). Run the independent tests after changing the compiler or runtime. Use replays to compare behavior after gameplay changes. Be explicit about differences between headless timing and displayed frame rate.
* Keep outputs under `build/`. Avoid committing generated executables, Wine prefixes, scratch frames or test logs. Only version deliberate documentation media.
* The Python and Studio project is preserved on [archive/pre-game](https://github.com/ollie7671/Axiom/tree/archive/pre-game). Its tools and tests do not apply to AXG1.
