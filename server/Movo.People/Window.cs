namespace Movo.People;

/// <summary>What only the person at the computer can see: the window movo runs in, or `docker logs`.</summary>
public class Window
{
    public virtual void Say(string text) => Console.WriteLine(text);
}
