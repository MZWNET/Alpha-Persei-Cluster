{
  lib,
  stdenvNoCC,
  makeWrapper,
  python3,
  callPackage,
  inputs,
  web,
}: let
  workspace = inputs.uv2nix.lib.workspace.loadWorkspace {workspaceRoot = ./.;};
  pythonSet = (callPackage inputs.pyproject-nix.build.packages {python = python3;}).overrideScope (lib.composeManyExtensions [
    inputs.pyproject-build-systems.overlays.wheel
    (workspace.mkPyprojectOverlay {sourcePreference = "wheel";})
  ]);
  pythonEnv = pythonSet.mkVirtualEnv "alpha-persei-cluster-env" workspace.deps.default;
in
  stdenvNoCC.mkDerivation {
    pname = "alpha-persei-cluster";
    version = (lib.importTOML ./pyproject.toml).project.version;
    src = lib.fileset.toSource {
      root = ./.;
      fileset = lib.fileset.unions [
        ./pyproject.toml
        ./uv.lock
        ./scripts
        ./docs/linux.md
        (lib.fileset.difference ./server (lib.fileset.unions [./server/web ./server/tests]))
      ];
    };
    nativeBuildInputs = [makeWrapper python3];
    installPhase = ''
      runHook preInstall
      runtimeDir=$out/share/alpha-persei-cluster
      mkdir -p server/web
      cp -r ${web} server/web/dist
      # Same file selection and checks as the release packages
      python3 -c 'import sys; from server.tools.release.package_contract import collect_runtime_assets, stage_runtime_assets; stage_runtime_assets(sys.argv[1], collect_runtime_assets())' "$runtimeDir"
      makeWrapper ${pythonEnv}/bin/python $out/bin/alpha-persei-cluster \
        --add-flags "-B -X utf8 -m server.admin.linux.manager" \
        --run 'export AG_STATE_DIR="''${AG_STATE_DIR:-''${XDG_DATA_HOME:-$HOME/.local/share}/alpha-persei-cluster}"' \
        --set PYTHONPATH $runtimeDir \
        --set PYTHONUTF8 1 \
        --set PYTHONIOENCODING utf-8 \
        --set PYTHONDONTWRITEBYTECODE 1
      runHook postInstall
    '';
    meta = {
      description = "《深空之眼》离线单机服务端";
      homepage = "https://github.com/Mint-ARK/Alpha-Persei-Cluster";
      license = lib.licenses.unfree;
      mainProgram = "alpha-persei-cluster";
      platforms = lib.platforms.linux ++ lib.platforms.darwin;
    };
  }
