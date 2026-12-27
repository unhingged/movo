using System.Net;
using System.Text;

namespace Movo.Fakes;

/// <summary>Answers in place of a server on the network, and remembers what it was asked.</summary>
public sealed class Fake(Func<HttpRequestMessage, string, HttpResponseMessage> answer) : HttpMessageHandler
{
    public List<(string Method, Uri At, string Body)> Asked { get; } = [];

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
    {
        var body = request.Content is null ? "" : Encoding.Latin1.GetString(await request.Content.ReadAsByteArrayAsync(cancel));
        lock (Asked) Asked.Add((request.Method.Method, request.RequestUri!, body));
        return answer(request, body);
    }

    public static HttpResponseMessage Say(string text, HttpStatusCode status = HttpStatusCode.OK, string type = "text/html") => new(status) { Content = new StringContent(text, Encoding.UTF8, type) };

    public static HttpResponseMessage Go(string to) => new(HttpStatusCode.Found) { Headers = { Location = new Uri(to, UriKind.RelativeOrAbsolute) } };
}
