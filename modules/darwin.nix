{
  config,
  lib,
  pkgs,
  ...
}: let
  cfg = config.services.alpha-persei-cluster;
  common = import ./common.nix {inherit lib cfg;};
  stateDir = "/var/lib/alpha-persei-cluster";
  user = "_alpha-persei-cluster";
  launcher = pkgs.writeShellScript "alpha-persei-cluster-launch" ''
    set -e
    ${lib.optionalString (cfg.admin.passwordFile != null) ''
      ${lib.escapeShellArgs ([(lib.getExe cfg.package)] ++ common.adminArgs ++ ["--output" "${stateDir}/admin_auth.json"])} < ${lib.escapeShellArg (toString cfg.admin.passwordFile)}
    ''}
    exec ${lib.escapeShellArgs ([(lib.getExe cfg.package) "run" "--supervised"] ++ common.args)}
  '';
in {
  options.services.alpha-persei-cluster = common.options;

  config = lib.mkIf cfg.enable {
    inherit (common) assertions;
    users.knownUsers = [user];
    users.knownGroups = [user];
    users.users.${user} = {
      uid = lib.mkDefault 550;
      gid = config.users.groups.${user}.gid;
      home = stateDir;
      createHome = true;
      shell = "/usr/bin/false";
      description = "Alpha Persei Cluster server";
    };
    users.groups.${user} = {
      gid = lib.mkDefault 550;
      description = "Alpha Persei Cluster server";
    };
    system.activationScripts.launchd.text = lib.mkBefore ''
      mkdir -p ${stateDir}
      chown ${user}:${user} ${stateDir}
      chmod 700 ${stateDir}
    '';
    launchd.daemons.alpha-persei-cluster.serviceConfig = {
      ProgramArguments = [(toString launcher)];
      RunAtLoad = true;
      KeepAlive = true;
      UserName = user;
      GroupName = user;
      StandardOutPath = "${stateDir}/launchd.log";
      StandardErrorPath = "${stateDir}/launchd.log";
      EnvironmentVariables = {AG_STATE_DIR = stateDir;} // lib.optionalAttrs (cfg.admin.passwordFile != null) {AG_ADMIN_PASSWORD_FILE = "${stateDir}/admin_auth.json";};
    };
  };
}
