using System.Globalization;
using System.Runtime.CompilerServices;

namespace Movo;

/// <summary>movo writes numbers and dates the same way on every computer, whatever language that computer speaks. The pages turn them into what people read.</summary>
static class Culture
{
    // It has to come before the first thread, in the server and in every test
#pragma warning disable CA2255
    [ModuleInitializer]
    internal static void Same() =>
        CultureInfo.CurrentCulture = CultureInfo.CurrentUICulture = CultureInfo.DefaultThreadCurrentCulture = CultureInfo.DefaultThreadCurrentUICulture = CultureInfo.InvariantCulture;
#pragma warning restore CA2255
}
