{
  description = "《深空之眼》离线单机服务端";

  nixConfig = {
    extra-substituters = ["https://nix-cache.service.mzwing.eu.org"];
    extra-trusted-public-keys = ["nix-cache.service.mzwing.eu.org-1:ZI+74ziFu8O5j5jSAz45VTPo09uLYH7O8F2dBYBQYsk="];
  };

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    pyproject-nix = {
      url = "github:pyproject-nix/pyproject.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    uv2nix = {
      url = "github:pyproject-nix/uv2nix";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.pyproject-nix.follows = "pyproject-nix";
    };
    pyproject-build-systems = {
      url = "github:pyproject-nix/build-system-pkgs";
      inputs.nixpkgs.follows = "nixpkgs";
      inputs.pyproject-nix.follows = "pyproject-nix";
      inputs.uv2nix.follows = "uv2nix";
    };
    js-toolchain-overlay = {
      url = "github:so1ve/js-toolchain-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = inputs @ {
    self,
    nixpkgs,
    ...
  }: let
    forAllSystems = nixpkgs.lib.genAttrs [
      "x86_64-linux"
      "aarch64-linux"
      # x86_64-darwin: dropped by nixpkgs 26.11
      "aarch64-darwin"
    ];
    overlay = final: _prev: {
      alpha-persei-cluster = final.callPackage ./package.nix {
        inherit inputs;
        web = final.callPackage ./web.nix {};
      };
    };
  in {
    packages = forAllSystems (system: let
      pkgs = import nixpkgs {
        inherit system;
        config.allowUnfreePredicate = pkg: nixpkgs.lib.getName pkg == "alpha-persei-cluster";
        overlays = [inputs.js-toolchain-overlay.overlays.default overlay];
      };
    in {
      default = pkgs.alpha-persei-cluster;
      web = pkgs.callPackage ./web.nix {};
    });

    overlays.default = nixpkgs.lib.composeExtensions inputs.js-toolchain-overlay.overlays.default overlay;

    nixosModules.default = {
      pkgs,
      lib,
      ...
    }: {
      imports = [./modules/nixos.nix];
      services.alpha-persei-cluster.package = lib.mkDefault self.packages.${pkgs.stdenv.hostPlatform.system}.default;
    };

    darwinModules.default = {
      pkgs,
      lib,
      ...
    }: {
      imports = [./modules/darwin.nix];
      services.alpha-persei-cluster.package = lib.mkDefault self.packages.${pkgs.stdenv.hostPlatform.system}.default;
    };
  };
}
