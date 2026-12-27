namespace Movo;

/// <summary>
/// Something a person can act on. <c>Code</c> is for the screen, <c>Message</c> is what it says, <c>Field</c> is the field it belongs to.
/// Never put a password, a key, a cookie or a whole address with a key in any of them.
/// </summary>
public sealed class Problem(string code, string message, string? field = null, int status = 422) : Exception(message)
{
    public string Code { get; } = code;
    public string? Field { get; } = field;
    public int Status { get; } = status;

    public static Problem Missing(string message) => new("missing", message, status: 404);
    public static Problem NotAllowed(string message = "Your account can't do this.") => new("not-allowed", message, status: 403);
}
