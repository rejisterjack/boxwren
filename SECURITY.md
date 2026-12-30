# Boxwren security policy

[Submit a private vulnerability report](https://github.com/rejisterjack/boxwren/security/advisories/new) to the maintainers. Keep the details out of public issues and pull requests while the problem is under review.

## When to report privately

A run can read a file outside its permitted directory, or one user can see another user’s runs. These are examples of potential security issues. If you are uncertain about the impact, use the private channel.

## What to include

- The affected version or commit, operating environment and relevant settings.
- What access you already had, what you expected and what happened.
- Minimal steps using synthetic data on a system you control, plus any known mitigation.

Exclude guest binaries from private workloads, account keys, host paths and unredacted execution reports. If a real credential was exposed, revoke or rotate it and remove the sensitive material from any shared logs.

## Safe operation

Use a disposable working directory, explicit resource limits and synthetic guest inputs. Read the [threat model](docs/THREAT_MODEL.md) before granting capabilities.

For ordinary defects, use the [support guide](SUPPORT.md). Include the affected release even when you tested the latest commit, so maintainers can assess which versions need attention.
