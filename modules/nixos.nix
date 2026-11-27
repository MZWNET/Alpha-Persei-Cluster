{
  config,
  lib,
  pkgs,
  ...
}: let
  cfg = config.services.alpha-persei-cluster;
  common = import ./common.nix {inherit lib cfg;};
  adminSetup = pkgs.writeShellScript "alpha-persei-cluster-admin-auth" ''
    exec ${lib.escapeShellArgs ([(lib.getExe cfg.package)] ++ common.adminArgs)} --output "$RUNTIME_DIRECTORY/admin_auth.json" < "$CREDENTIALS_DIRECTORY/admin-password"
  '';
in {
  options.services.alpha-persei-cluster =
    common.options
    // {
      openFirewall = lib.mkOption {
        type = lib.types.bool;
        default = false;
        description = "Open the server ports in the firewall";
      };
    };

  config = lib.mkIf cfg.enable {
    inherit (common) assertions;
    networking.firewall = lib.mkIf cfg.openFirewall {
      allowedTCPPorts = lib.filter (port: port != 0) ([cfg.httpsPort cfg.httpPort cfg.gamePort] ++ common.gatewayPorts ++ lib.optional cfg.dns 53);
      allowedUDPPorts = lib.optional (cfg.battlePort != 0) cfg.battlePort ++ lib.optional cfg.dns 53;
    };
    systemd.services.alpha-persei-cluster = {
      description = "Alpha Persei Cluster server";
      wantedBy = ["multi-user.target"];
      after = ["network-online.target"];
      wants = ["network-online.target"];
      environment = {AG_STATE_DIR = "/var/lib/alpha-persei-cluster";} // lib.optionalAttrs (cfg.admin.passwordFile != null) {AG_ADMIN_PASSWORD_FILE = "/run/alpha-persei-cluster/admin_auth.json";};
      serviceConfig =
        {
          DynamicUser = true;
          StateDirectory = "alpha-persei-cluster";
          RuntimeDirectory = "alpha-persei-cluster";
          AmbientCapabilities = ["CAP_NET_BIND_SERVICE"];
          CapabilityBoundingSet = ["CAP_NET_BIND_SERVICE"];
          Restart = "on-failure";
          NoNewPrivileges = true;
          PrivateTmp = true;
          ProtectSystem = "strict";
          ProtectHome = true;
          ExecStart = lib.escapeShellArgs ([(lib.getExe cfg.package) "run"] ++ common.args);
        }
        // lib.optionalAttrs (cfg.admin.passwordFile != null) {
          LoadCredential = "admin-password:${toString cfg.admin.passwordFile}";
          ExecStartPre = adminSetup;
        };
    };
  };
}
