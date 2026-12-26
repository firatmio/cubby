# Contributing

**Thanks for helping Cubby!** A bug report, an idea or a clearer sentence helps just as much as code.

## Ways to help

- **Found a bug or have an idea?** [Open an issue](https://github.com/firatmio/cubby/issues/new/choose) or tell us on [Discord](https://discord.gg/ghRw8YHwfH).
- **Fixing something small, or a translation?** Send a pull request.
- **Planning something bigger?** Open an issue first, so we can agree on it before you spend your time.

## Sending a change

Run Cubby with `bun install` and `bun run tauri dev`. Before you open the pull request, run the
checks, each line from the project's root:

```bash
cd src-tauri && cargo fmt --check && cargo clippy --all-targets && cargo test
bun run build
cd web && bun test && bun run typecheck   # only if you changed web/
```

A few things to keep in mind:

- Text in the app is always in both Turkish and English: `src/i18n/tr.ts` and `src/i18n/en.ts`. If you only speak one of them, write that one and we'll help with the other.
- Write it the way you'd talk to a friend: short and plain.
- Never commit invite codes, real player names or anything from your own `.minecraft`.

Cubby is licensed under [GPL-3.0](../LICENSE), and so is everything you contribute to it.

## Contributors

Thank you to everyone who has helped build Cubby. 💚

<a href="https://github.com/firatmio/cubby/graphs/contributors"><img src="https://contrib.rocks/image?repo=firatmio/cubby&max=16&columns=16" height="48" alt="Everyone who has contributed to Cubby"></a>
