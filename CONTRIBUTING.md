# Contributing to Boxwren

Start with a [bug](https://github.com/rejisterjack/boxwren/issues/new?template=bug_report.yml), [feature proposal](https://github.com/rejisterjack/boxwren/issues/new?template=feature_request.yml) or [documentation correction](https://github.com/rejisterjack/boxwren/issues/new?template=documentation.yml). Small fixes can go straight to a pull request. For a public interface or storage change, discuss the compatibility plan first.

Read the [code of conduct](CODE_OF_CONDUCT.md). Send suspected vulnerabilities through the [private channel](https://github.com/rejisterjack/boxwren/security/advisories/new).

## Find the right code

| Path | Responsibility |
| --- | --- |
| [`crates/boxwren`](crates/boxwren) | Execution and limits |
| [`crates/boxwren-cli`](crates/boxwren-cli) | CLI and guest selection |
| [`bindings/go`](bindings/go) | Go consumer |
| [`web`](web) | Dashboard and HTTP routes |
| [`tests`](tests) | Package and integration checks |

[Operations](docs/OPERATIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [API contract](docs/openapi.yaml)

## Work locally

Fork the repository, clone your fork and create a topic branch from the current `dev` branch. Use `git fetch upstream dev` after adding `https://github.com/rejisterjack/boxwren.git` as the upstream remote. Keep generated builds, real data and credentials out of the diff.

Rust stable with the WASI targets, Python development headers and a C toolchain. Use Node 24 for the web app.

```sh
rustup target add wasm32-wasip1 wasm32-wasip2
cargo fmt --all --check
cargo test --locked --workspace --no-default-features
```

See the [verification guide](docs/status/RELEASE_VERIFICATION.md) for integration prerequisites and additional checks. For documentation changes, run the edited examples with synthetic inputs and follow the changed links.

## Test the change

For a limit change, show the same small guest succeeding within budget and terminating at the boundary. Check that the CLI and bindings agree on the reported outcome.

## Submit for review

1. Run `git diff --check` and inspect the staged files with `git diff --cached`.
2. Open a focused pull request against `dev`. Include the previous behavior, the new result and the commands you ran. State which checks still need another environment.
3. Explain how existing users can upgrade and roll back changes to configuration, data or public interfaces. Update the [changelog](CHANGELOG.md) for user-visible behavior.

Keep changes under the existing project license, [Apache-2.0](LICENSE-APACHE) or [MIT](LICENSE-MIT). Maintainers handle promotion to `main` and publication.
