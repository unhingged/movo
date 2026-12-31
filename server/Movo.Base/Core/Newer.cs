namespace Movo;

/// <summary>For a field that an older movo doesn't send. An app also talks to those, because not everybody updates at once, so in web/src/api/types.ts it is written with a "?".</summary>
[AttributeUsage(AttributeTargets.Property)]
public sealed class NewerAttribute : Attribute;
