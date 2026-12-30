# Getting help with Boxwren

Start with the [setup guide](README.md#install). [Operations](docs/OPERATIONS.md) · [Architecture](docs/ARCHITECTURE.md) · [API contract](docs/openapi.yaml)

## Choose a channel

| Situation | Where to go |
| --- | --- |
| Setup question | Search [open and closed issues](https://github.com/rejisterjack/boxwren/issues?q=is%3Aissue) or [ask a question](https://github.com/rejisterjack/boxwren/issues/new?template=question.yml). |
| Missing instructions | [Report a documentation issue](https://github.com/rejisterjack/boxwren/issues/new?template=documentation.yml) with the affected page and step. |
| Reproducible failure | [File a bug report](https://github.com/rejisterjack/boxwren/issues/new?template=bug_report.yml) with a version and a small example. |
| Missing behavior | [Request a feature](https://github.com/rejisterjack/boxwren/issues/new?template=feature_request.yml) and explain how to test it. |
| Possible security issue | [Report it privately](https://github.com/rejisterjack/boxwren/security/advisories/new). See the [security policy](SECURITY.md). |

## Prepare an example

Which WASI target, host OS and runtime version did you use? Include the resource policy and terminal status from a harmless example.

Use separate test data. Remove guest binaries from private workloads, account keys, host paths and unredacted execution reports. Review screenshots, terminal history and file names before posting.

The [verification record](docs/status/RELEASE_VERIFICATION.md) distinguishes local checks from hosted services. For a self-hosted outage, check the installed revision and deployment logs with your operator before sharing a sanitized reproduction.
