# Alpha Persei Cluster

[简体中文](README_CN.md) | **English**

A local simulation server for Aether Gazer, with a Python game server, a Windows desktop launcher, and a web administration panel for non-commercial research, protocol study, and local play.

## Download and run

Download a package from [GitHub Releases](https://github.com/Mint-ARK/Alpha-Persei-Cluster/releases).

- **Windows**: Extract the portable archive and run `LocalServer.exe`. The launcher provides server controls, certificate and HOSTS configuration, logs, and access to the administration panel.
- **Linux**: Extract the Linux Core archive, run `sh scripts/server.sh setup` from the extracted package root, then run `sh scripts/server.sh run`. See the [Linux deployment guide](docs/linux.md) for dependencies, certificates, Nginx, and systemd.
- **NixOS / nix-darwin**: Enable `services.alpha-persei-cluster` from the flake's `nixosModules.default` or `darwinModules.default`, or run directly with `nix run`; see the [NixOS and nix-darwin section](docs/linux.md#nixos-与-nix-darwin) in the Linux deployment guide.

## Develop from source

The development environment uses devenv and uv (`devenv allow` with shell integration, or `devenv shell`):

```sh
devenv shell -- uv sync
```

See the [development guide](docs/development.md) for the directory layout, formatting, static checks, and test commands.

## Guides

- [Windows launcher](docs/launcher.md)
- [Web administration panel](docs/web.md)
- [Resource distribution and downloads](docs/resources.md)
- [Saves and AI](docs/saves-and-ai.md)
- [Administration panel authentication](docs/admin-auth.md)

Protocol references are in `docs/protocol/`.

## Contributors and license

See [CONTRIBUTORS.md](CONTRIBUTORS.md) for contributors and their roles. See [CHANGELOG.md](CHANGELOG.md) for release notes.

The project uses a non-commercial research license. See [LICENSE](LICENSE) for the full terms.
