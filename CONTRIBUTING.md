# Contributing to Hidework

Bug reports, ideas, patterns and code are all welcome.

## Report a problem

[Open an issue](https://github.com/jacobbarglof/hidework/issues/new/choose) and say what you did, what happened and what you expected. If the problem is in a project, attach the `.hidework` file (it is plain JSON). Strengths and load estimates are for planning, so please also report any that look wrong against real leather.

## Set up

You need Rust (stable) and Node.js 20 or newer, and on Windows the MSVC Build Tools and WebView2.

```bash
npm install
npm run tauri dev
```

To work on the interface in a browser, run these in two terminals and open <http://localhost:1420>:

```bash
cargo run --release --manifest-path tools/devbridge/Cargo.toml
npm run dev
```

`ui/src/chromedemo.ts` lists URL settings that open a given panel, theme or size. <http://localhost:1420/icons.html> shows every icon. To add or change one, edit the list in `tools/assets.mjs` and run `npm run assets`.

## Before you open a pull request

```bash
npm run build
npm test
cargo test -p hidework-core
```

- Keep each pull request to one change, and say how you tested it.
- Add a test for geometry, simulation, import or export changes.
- For interface changes, include a picture, and check a narrow window (640 × 480) and all three themes.
- For simulation changes, include speeds from before and after: `cargo run --release -p hidework-core --example simbench`.
- Update the guide in `docs/` when you change something it describes.

[docs/architecture.md](docs/architecture.md) explains how the code is laid out.

## Licence

Contributions are accepted under the project's own terms, MIT or Apache 2.0.
