# Maintainer HQ

Maintainer HQ helps you see which projects need attention. Track repositories, inspect CI failures and monitoring incidents, and review changes to hooks and provider configuration from one workspace.

## Availability

HQ is self-hosted. The maintainer's installation is private. To run your own, start with [secure hosting](docs/hosting.md) and check the [Cloudflare Free-plan limits](docs/cloudflare-capacity.md#cloudflare-free-plan-compatibility) before deployment.

## Documentation

- [Import GitHub repositories or create your first project](docs/getting-started.md)
- [See what needs attention](docs/overview.md)
- [Find a task in the documentation](https://docs.hq.lasers.app) or [browse the guides in this checkout](docs/index.md)

## Develop

Use the latest Node.js 22.x release.

```sh
npm ci
npm run dev:prepare
npm run dev
```

Open `http://127.0.0.1:5178/`. The development identity is for loopback use only. Your local data persists under `.wrangler/state`. See [local development and testing](docs/development.md) or [deploy an existing installation](docs/release.md#deploy-an-existing-installation).

## Maintain the docs

Edit the Markdown in [docs](docs/index.md). See [build and preview](docs/documentation.md#build-and-preview) for dependencies and checks.

## Design contract

Projects own repositories. Workspaces control access. The browser, CLI, and MCP enforce the same permission rules. HQ records expectations separately from observations and asks you to review consequential changes before they run. See [how HQ is organized](docs/concepts.md).

[Contributing](CONTRIBUTING.md) | [Report a vulnerability](SECURITY.md) | [AGPL-3.0-only license](LICENSE)
