{
  lib,
  stdenvNoCC,
  node-bin,
  nodejs-slim,
  pnpm-bin,
  fetchPnpmDeps,
  pnpmConfigHook,
}: let
  # fetchPnpmDeps reads pnpm.nodejs-slim, which pnpm-bin lacks
  pnpm = (pnpm-bin.fromProject ./server/web) // {inherit nodejs-slim;};
in
  stdenvNoCC.mkDerivation (finalAttrs: {
    pname = "alpha-persei-cluster-web";
    version = (builtins.fromJSON (builtins.readFile ./server/web/package.json)).version;
    # The panel imports server data from outside server/web
    src = lib.fileset.toSource {
      root = ./server;
      fileset = lib.fileset.unions [
        (lib.fileset.difference ./server/web (lib.fileset.unions [(lib.fileset.maybeMissing ./server/web/node_modules) (lib.fileset.maybeMissing ./server/web/dist)]))
        ./server/domains/mail/data/panel_historical_items.json
      ];
    };
    sourceRoot = "${finalAttrs.src.name}/web";
    pnpmDeps = fetchPnpmDeps {
      inherit (finalAttrs) pname version src sourceRoot;
      inherit pnpm;
      fetcherVersion = 5;
      hash = "sha256-ASNpKTb8Pb4sloP5dm2Ufw7dMCYkr7d7DZHHoabJxHs=";
    };
    nativeBuildInputs = [node-bin.lts pnpm pnpmConfigHook];
    buildPhase = ''
      runHook preBuild
      pnpm build
      runHook postBuild
    '';
    installPhase = ''
      runHook preInstall
      cp -r dist "$out"
      runHook postInstall
    '';
  })
