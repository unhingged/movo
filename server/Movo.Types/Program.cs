using System.Reflection;
using System.Text;
using System.Text.Json;
using Movo;
using Movo.Contracts;

// Writes web/src/api/types.ts from the records and enums in Movo.Contracts, so the web can't drift away from the server.
var nullability = new NullabilityInfoContext();
var text = new StringBuilder("// Made by server/Movo.Types from the C# contracts. Don't edit it: change the record and run `npm run types`.\n");
foreach (var type in typeof(Me).Assembly.GetTypes().Where(t => t.Namespace == typeof(Me).Namespace && t.IsPublic).OrderBy(t => t.Name, StringComparer.Ordinal))
{
    if (type.IsEnum) text.Append($"\nexport type {type.Name} = {string.Join(" | ", type.GetEnumNames().Select(n => $"'{Camel(n)}'"))};\n");
    else if (!type.IsAbstract || !type.IsSealed)
    {
        text.Append($"\nexport interface {type.Name} {{\n");
        foreach (var p in type.GetProperties(BindingFlags.Public | BindingFlags.Instance)) text.Append($"  {Camel(p.Name)}{(p.IsDefined(typeof(NewerAttribute)) ? "?" : "")}: {Name(nullability.Create(p))};\n");
        text.Append("}\n");
    }
}

var path = Path.GetFullPath(args.Length > 0 ? args[0] : "web/src/api/types.ts");
Directory.CreateDirectory(Path.GetDirectoryName(path)!);
if (!File.Exists(path) || File.ReadAllText(path) != text.ToString()) File.WriteAllText(path, text.ToString());
Console.WriteLine(path);

static string Camel(string name) => JsonNamingPolicy.CamelCase.ConvertName(name);

static string Name(NullabilityInfo info)
{
    var type = Nullable.GetUnderlyingType(info.Type) ?? info.Type;
    var name = type switch
    {
        _ when type == typeof(string) || type == typeof(DateTimeOffset) || type == typeof(DateOnly) || type == typeof(TimeOnly) => "string",
        _ when type == typeof(bool) => "boolean",
        _ when type == typeof(int) || type == typeof(long) || type == typeof(double) => "number",
        _ when type.IsArray => List(Name(info.ElementType!)),
        { IsGenericType: true } when type.GetGenericTypeDefinition() == typeof(IReadOnlyList<>) => List(Name(info.GenericTypeArguments[0])),
        { IsGenericType: true } when type.GetGenericTypeDefinition() == typeof(IReadOnlyDictionary<,>) => $"Record<string, {Name(info.GenericTypeArguments[1])}>",
        _ when type.Namespace == typeof(Me).Namespace => type.Name,
        _ => throw new NotSupportedException($"{type} has no TypeScript name. Use a simpler type in the contract."),
    };
    return info.ReadState is NullabilityState.Nullable ? $"{name} | null" : name;
}

static string List(string of) => of.Contains(' ') ? $"({of})[]" : $"{of}[]";
