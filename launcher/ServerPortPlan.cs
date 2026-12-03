using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;

namespace LocalServer;

internal sealed record ServerPortPlan(int Gateway, int Game, int Https, int Http, int Battle, IPAddress WebBind, bool Dns)
{
    private const int GatewaySlots = 32; // Matches server/storage/save_slot_manager.py TOTAL_SLOTS
    private static readonly ServerPortPlan Default = new(8102, 8105, 443, 80, 6105, IPAddress.Any, false);

    public static ServerPortPlan Read(string? serverDir)
    {
        string? stateDir = Environment.GetEnvironmentVariable("AG_STATE_DIR");
        string? root = string.IsNullOrWhiteSpace(stateDir) ? serverDir : Path.Combine(stateDir, "server");
        string? path = root == null ? null : Path.Combine(root, "data", "launch_overrides.json");
        if (path == null || !File.Exists(path)) return Default;
        using var document = JsonDocument.Parse(File.ReadAllText(path));
        if (!document.RootElement.TryGetProperty("overrides", out var values)) return Default;
        int ReadPort(string field, int fallback, int min = 1)
        {
            if (!values.TryGetProperty(field, out var value)) return fallback;
            if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out int port) && port >= min && port <= 65535) return port;
            throw new InvalidDataException($"启动配置里的 {field} 端口无效。");
        }
        var bind = Default.WebBind;
        if (values.TryGetProperty("web_bind", out var address) &&
            (!IPAddress.TryParse(address.GetString(), out bind) || bind.AddressFamily != AddressFamily.InterNetwork))
            throw new InvalidDataException("启动配置里的 Web 监听地址无效。");
        var plan = new ServerPortPlan(ReadPort("gw_port", Default.Gateway), ReadPort("game_port", Default.Game), ReadPort("https_port", Default.Https),
            ReadPort("http_port", Default.Http, 0), ReadPort("battle_port", Default.Battle, 0), bind,
            values.TryGetProperty("dns", out var dns) ? dns.GetBoolean() : Default.Dns);
        int lastGateway = plan.Gateway + GatewaySlots - 1;
        if (plan.Game >= plan.Gateway && plan.Game <= lastGateway) lastGateway++;
        if (lastGateway > 65535) throw new InvalidDataException("网关端口范围超出 65535。");
        return plan;
    }

    private IEnumerable<(string Protocol, IPAddress Address, int Port)> Endpoints()
    {
        yield return ("TCP", WebBind, Https);
        if (Http != 0) yield return ("TCP", WebBind, Http);
        yield return ("TCP", IPAddress.Any, Game);
        if (Battle != 0) yield return ("UDP", IPAddress.Any, Battle);
        int port = Gateway;
        for (int slot = 0; slot < GatewaySlots; slot++, port++)
        {
            if (port == Game) port++;
            yield return ("TCP", IPAddress.Any, port);
        }
        if (Dns)
        {
            yield return ("TCP", IPAddress.Any, 53);
            yield return ("UDP", IPAddress.Any, 53);
        }
    }

    public (int Pid, string Protocol, int Port)[] ParseListeners(string output)
    {
        var targets = Endpoints().ToLookup(endpoint => (endpoint.Protocol, endpoint.Port));
        var result = new HashSet<(int Pid, string Protocol, int Port)>();
        foreach (string line in output.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            string[] parts = line.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length < 4 || !int.TryParse(parts[^1], out int pid) || pid <= 0 || !IPEndPoint.TryParse(parts[1], out var local)) continue;
            string protocol = parts[0].ToUpperInvariant();
            if (protocol == "TCP" && (parts.Length < 5 || !IPEndPoint.TryParse(parts[2], out var remote) || remote.Port != 0)) continue;
            if (targets[(protocol, local.Port)].Any(endpoint => Overlaps(local.Address, endpoint.Address)))
                result.Add((pid, protocol, local.Port));
        }
        return result.OrderBy(binding => binding.Port).ThenBy(binding => binding.Protocol).ToArray();
    }

    internal static bool Overlaps(IPAddress binding, IPAddress configured)
    {
        if (binding.IsIPv4MappedToIPv6) binding = binding.MapToIPv4();
        return binding.Equals(IPAddress.IPv6Any) ||
            (binding.AddressFamily == AddressFamily.InterNetwork &&
             (binding.Equals(IPAddress.Any) || configured.Equals(IPAddress.Any) || binding.Equals(configured)));
    }
}
