{
  lib,
  cfg,
}: let
  inherit (lib) mkEnableOption mkOption types;
in {
  options = {
    enable = mkEnableOption "Alpha Persei Cluster server";
    package = mkOption {
      type = types.package;
      description = "Server package";
    };
    hostIp = mkOption {
      type = types.nullOr types.str;
      default = null;
      description = "IP address advertised to clients, or null to detect it";
    };
    webBind = mkOption {
      type = types.str;
      default = "0.0.0.0";
      description = "HTTP and HTTPS bind address";
    };
    httpsPort = mkOption {
      type = types.port;
      default = 443;
      description = "HTTPS port";
    };
    httpPort = mkOption {
      type = types.port;
      default = 80;
      description = "HTTP port, or zero to disable it";
    };
    gamePort = mkOption {
      type = types.port;
      default = 8105;
      description = "Game TCP port";
    };
    gatewayPort = mkOption {
      type = types.port;
      default = 8102;
      description = "First gateway TCP port";
    };
    battlePort = mkOption {
      type = types.port;
      default = 6105;
      description = "Battle UDP port, or zero to disable it";
    };
    cdnMode = mkOption {
      type = types.enum ["off" "relay" "cache"];
      default = "off";
      description = "CDN mode";
    };
    dns = mkOption {
      type = types.bool;
      default = false;
      description = "Enable the DNS server";
    };
    admin = {
      passwordFile = mkOption {
        type = types.nullOr types.path;
        default = null;
        description = "File containing the admin password";
      };
      origin = mkOption {
        type = types.str;
        default = "";
        example = "https://panel.example.com";
        description = "HTTPS origin of the admin panel";
      };
      trustedProxies = mkOption {
        type = types.listOf types.str;
        default = [];
        description = "Trusted proxy addresses and CIDR ranges";
      };
    };
    extraArgs = mkOption {
      type = types.listOf types.str;
      default = [];
      description = "Additional server arguments";
    };
  };
  args =
    lib.optionals (cfg.hostIp != null) ["--host-ip" cfg.hostIp]
    ++ [
      "--web-bind"
      cfg.webBind
      "--https-port"
      (toString cfg.httpsPort)
      "--http-port"
      (toString cfg.httpPort)
      "--gw-port"
      (toString cfg.gatewayPort)
      "--game-port"
      (toString cfg.gamePort)
      "--battle-port"
      (toString cfg.battlePort)
      "--cdn-mode"
      cfg.cdnMode
      (
        if cfg.dns
        then "--dns"
        else "--no-dns"
      )
    ]
    ++ cfg.extraArgs;
  gatewayPorts = map (n:
    cfg.gatewayPort
    + n
    + (
      if cfg.gatewayPort <= cfg.gamePort && cfg.gamePort <= cfg.gatewayPort + n
      then 1
      else 0
    )) (lib.range 0 31);
  adminArgs = ["admin-auth" "--origin" cfg.admin.origin] ++ lib.concatMap (proxy: ["--trusted-proxy" proxy]) cfg.admin.trustedProxies;
  assertions = [
    {
      assertion = cfg.admin.passwordFile == null || lib.hasPrefix "https://" cfg.admin.origin;
      message = "services.alpha-persei-cluster.admin.origin must be an https:// URL when admin.passwordFile is set";
    }
  ];
}
