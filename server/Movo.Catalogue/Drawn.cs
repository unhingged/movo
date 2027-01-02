using System.Buffers.Binary;
using System.IO.Compression;

namespace Movo.Catalogue;

/// <summary>A colour as the eye sees it (OKLab): lightness, and how far it goes to red and to yellow.</summary>
readonly record struct Lab(float L, float A, float B)
{
    static double Open(double x) => x <= .04045 ? x / 12.92 : Sums.Power24((x + .055) / 1.055);

    public static Lab Of(double r, double g, double b)
    {
        (r, g, b) = (Open(r), Open(g), Open(b));
        var (l, m, s) = (Sums.Cube(.4122214708 * r + .5363325363 * g + .0514459929 * b), Sums.Cube(.2119034982 * r + .6806995451 * g + .1073969566 * b), Sums.Cube(.0883024619 * r + .2817188376 * g + .6299787005 * b));
        return new((float)(.2104542553 * l + .7936177850 * m - .0040720468 * s), (float)(1.9779984951 * l - 2.4285922050 * m + .4505937099 * s), (float)(.0259040371 * l + .7827717662 * m - .8086757660 * s));
    }
}

/// <summary>What Math has too, but not with the same last digit on every processor.</summary>
static class Sums
{
    /// <summary>The cube root.</summary>
    public static double Cube(double x)
    {
        if (x <= 0) return 0;
        var r = BitConverter.Int64BitsToDouble(BitConverter.DoubleToInt64Bits(x) / 3 + 0x2A9F_7893_0000_0000);
        for (var i = 0; i < 4; i++) r = (2 * r + x / (r * r)) / 3;
        return r;
    }

    /// <summary>x to the power of 2.4, for x up to about 1: the square of x and of its fifth root.</summary>
    public static double Power24(double x)
    {
        var r = .45 + .55 * x;
        for (var i = 0; i < 7; i++) { var q = r * r; r = (4 * r + x / (q * q)) / 5; }
        return x * x * r * r;
    }

    public static double Log(double x)
    {
        if (x <= 0) return -40;
        var twos = 0;
        while (x > 1.5) { x /= 2; twos++; }
        while (x < .75) { x *= 2; twos--; }
        var (t, sum) = ((x - 1) / (x + 1), 0.0);
        var (power, by) = (t, t * t);
        for (var i = 1; i < 31; i += 2) { sum += power / i; power *= by; }
        return 2 * sum + twos * .693147180559945309;
    }
}

/// <summary>Maps to use again. A name takes thousands of them, and as garbage they came to half a gigabyte. Whoever calls <see cref="Mark"/> gives back everything that was taken since. Every step takes one, so here it also ends when somebody presses Watch.</summary>
sealed class Pool(CancellationToken stop = default)
{
    public CancellationToken Stop => stop;
    readonly Dictionary<(Type, int), Stack<Array>> free = [];
    readonly Stack<Array> taken = new();

    public T[] Take<T>(int n)
    {
        stop.ThrowIfCancellationRequested();
        T[] o;
        if (free.TryGetValue((typeof(T), n), out var some) && some.Count > 0) Array.Clear(o = (T[])some.Pop());
        else o = new T[n];
        taken.Push(o);
        return o;
    }

    public Marked Mark() => new(this, taken.Count);

    /// <summary>The next step needs other sizes, so what is free now goes at once. Left to .NET it would still lie there while the next step takes its own.</summary>
    public void Drop()
    {
        free.Clear();
        GC.Collect(2, GCCollectionMode.Forced, blocking: true, compacting: false);
    }

    public readonly struct Marked(Pool pool, int at) : IDisposable
    {
        public void Dispose()
        {
            while (pool.taken.Count > at)
            {
                var a = pool.taken.Pop();
                var key = (a.GetType().GetElementType()!, a.Length);
                if (!pool.free.TryGetValue(key, out var some)) pool.free[key] = some = new();
                some.Push(a);
            }
        }
    }
}

/// <summary>Points in rows, and what movo asks about them. Every map it gives comes from the pool.</summary>
sealed class Grid(int w, int h, Pool pool)
{
    public int W => w;
    public int H => h;
    public int Size => w * h;
    public Pool Pool => pool;
    public bool[] Marks() => pool.Take<bool>(Size);
    public float[] Map() => pool.Take<float>(Size);
    public bool[] Over(float[] m, float than) { var o = pool.Take<bool>(m.Length); for (var i = 0; i < o.Length; i++) o[i] = m[i] > than; return o; }
    public float[] Full(bool[] m) { var o = pool.Take<float>(m.Length); for (var i = 0; i < o.Length; i++) if (m[i]) o[i] = 1; return o; }
    public bool[] Not(bool[] m) { var o = pool.Take<bool>(m.Length); for (var i = 0; i < o.Length; i++) o[i] = !m[i]; return o; }
    public int At(int y, int x) => y * W + x;
    /// <summary>The same with a border around it.</summary>
    public Grid Out(int by) => new(W + 2 * by, H + 2 * by, pool);

    public void Each(Action<int, int, int> what) { for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) what(y * W + x, y, x); }

    /// <summary>A smaller map inside this one, with a border.</summary>
    public bool[] Pad(bool[] inner, int by, bool around = false)
    {
        var o = Marks();
        if (around) Array.Fill(o, true);
        for (var y = by; y < H - by; y++) Array.Copy(inner, (y - by) * (W - 2 * by), o, y * W + by, W - 2 * by);
        return o;
    }

    /// <summary>This one out of a larger map with a border.</summary>
    public bool[] Crop(bool[] outer, int by)
    {
        var o = Marks();
        for (var y = 0; y < H; y++) Array.Copy(outer, (y + by) * (W + 2 * by) + by, o, y * W, W);
        return o;
    }

    /// <summary>Everything up to r points away, straight and across.</summary>
    public bool[] Grow(bool[] m, int r)
    {
        var p = Marks();
        using var _ = pool.Mark();
        var (o, last) = (Marks(), new int[W]);
        Array.Fill(last, int.MinValue / 2);
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var i = y * W + x; if (m[i]) last[x] = y; if (y - last[x] <= r) o[i] = true; }
        Array.Fill(last, int.MaxValue / 2);
        for (var y = H - 1; y >= 0; y--) for (var x = 0; x < W; x++) { var i = y * W + x; if (m[i]) last[x] = y; if (last[x] - y <= r) o[i] = true; }
        for (var y = 0; y < H; y++)
        {
            var (row, seen) = (y * W, int.MinValue / 2);
            for (var x = 0; x < W; x++) { if (o[row + x]) seen = x; if (x - seen <= r) p[row + x] = true; }
            seen = int.MaxValue / 2;
            for (var x = W - 1; x >= 0; x--) { if (o[row + x]) seen = x; if (seen - x <= r) p[row + x] = true; }
        }

        return p;
    }

    /// <summary>What lies up to r points from the outside. Beyond the map is outside.</summary>
    public bool[] Ring(bool[] m, int r)
    {
        var o = Marks();
        using var _ = pool.Mark();
        var around = Out(r);
        var near = around.Grow(around.Pad(Not(m), r, true), r);
        Each((i, y, x) => o[i] = m[i] && near[around.At(y + r, x + r)]);
        return o;
    }

    /// <summary>What has only its own around it.</summary>
    public bool[] Core(bool[] m)
    {
        var near = Grow(Not(m), 1);
        for (var i = 0; i < near.Length; i++) near[i] = !near[i];
        return near;
    }

    /// <summary>The opposite: what touches something else.</summary>
    public bool[] Edge(bool[] m)
    {
        var near = Grow(Not(m), 1);
        for (var i = 0; i < near.Length; i++) near[i] &= m[i];
        return near;
    }

    /// <summary>Numbers what hangs together, corners too, from 1. 0 is the rest.</summary>
    public (int[] Map, int Count) Parts(bool[] m)
    {
        var (o, over) = (pool.Take<int>(Size), new List<int> { 0 });
        int Root(int i) { while (over[i] != i) i = over[i] = over[over[i]]; return i; }
        for (var y = 0; y < H; y++)
            for (var x = 0; x < W; x++)
            {
                var i = y * W + x;
                if (!m[i]) continue;
                var id = x > 0 ? o[i - 1] : 0;
                if (y > 0)
                    for (var k = Math.Max(0, x - 1); k <= Math.Min(W - 1, x + 1); k++)
                    {
                        var up = o[i - x - W + k];
                        if (up == 0 || up == id) continue;
                        if (id == 0) { id = up; continue; }
                        var (a, b) = (Root(id), Root(up));
                        if (a != b) over[Math.Max(a, b)] = Math.Min(a, b);
                    }

                if (id == 0) { id = over.Count; over.Add(id); }
                o[i] = id;
            }

        var (name, n) = (new int[over.Count], 1);
        for (var i = 1; i < name.Length; i++) name[i] = Root(i) == i ? n++ : name[Root(i)];
        for (var i = 0; i < o.Length; i++) o[i] = name[o[i]];
        return (o, n);
    }

    public (int Top, int Bottom, int Left, int Right)[] Boxes(int[] p, int n)
    {
        var o = new (int Top, int Bottom, int Left, int Right)[n];
        Array.Fill(o, (int.MaxValue, -1, int.MaxValue, -1));
        Each((i, y, x) => { var b = o[p[i]]; o[p[i]] = (Math.Min(b.Top, y), Math.Max(b.Bottom, y), Math.Min(b.Left, x), Math.Max(b.Right, x)); });
        return o;
    }

    /// <summary>Where one part lies. The ends are one further.</summary>
    public (int, int, int, int) Box(int[] p, int id)
    {
        var (t, b, l, r) = (H, 0, W, 0);
        Each((i, y, x) => { if (p[i] == id) (t, b, l, r) = (Math.Min(t, y), Math.Max(b, y + 1), Math.Min(l, x), Math.Max(r, x + 1)); });
        return (t, b, l, r);
    }

    /// <summary>The mean of the square around every point, r to each side. The border goes on as it ends.</summary>
    public float[] Mean(float[] m, int r)
    {
        var (o, by) = (Map(), 2 * r + 1);
        var sum = new double[W];
        for (var x = 0; x < W; x++) for (var k = -r; k <= r; k++) sum[x] += m[Math.Clamp(k, 0, H - 1) * W + x];
        for (var y = 0; y < H; y++)
            for (var x = 0; x < W; x++)
            {
                o[y * W + x] = (float)(sum[x] / by);
                sum[x] += (double)m[Math.Min(y + r + 1, H - 1) * W + x] - m[Math.Max(y - r, 0) * W + x];
            }

        var line = new float[W];
        for (var y = 0; y < H; y++)
        {
            Array.Copy(o, y * W, line, 0, W);
            var s = 0.0;
            for (var k = -r; k <= r; k++) s += line[Math.Clamp(k, 0, W - 1)];
            for (var x = 0; x < W; x++) { o[y * W + x] = (float)(s / by); s += (double)line[Math.Min(x + r + 1, W - 1)] - line[Math.Max(x - r, 0)]; }
        }

        return o;
    }

    /// <summary>The highest of the square around every point. Left goes on at the right, and top at the bottom.</summary>
    public float[] Most(float[] m, int r)
    {
        var (o, line) = (Map(), new float[W]);
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var top = 0f; for (var d = -r; d <= r; d++) top = Math.Max(top, m[((y + d) % H + H) % H * W + x]); o[y * W + x] = top; }
        for (var y = 0; y < H; y++)
        {
            Array.Copy(o, y * W, line, 0, W);
            for (var x = 0; x < W; x++) { var top = 0f; for (var d = -r; d <= r; d++) top = Math.Max(top, line[((x + d) % W + W) % W]); o[y * W + x] = top; }
        }

        return o;
    }

    public float[] Lines(float[] l, float[] r, float[] y)
    {
        var o = Map();
        for (var v = 1; v < H - 1; v++)
            for (var x = 1; x < W - 1; x++)
            {
                var i = v * W + x;
                float Step(int d) { var (a, b, c) = (l[i + d] - l[i - d], r[i + d] - r[i - d], y[i + d] - y[i - d]); return a * a + b * b + c * c; }
                o[i] = MathF.Sqrt(Math.Max(Step(1), Step(W)));
            }

        return o;
    }

    public (Grid On, float[] Map) Shrink(float[] m, int longest)
    {
        if (Math.Max(W, H) <= longest) return (this, m);
        var k = longest / (double)Math.Max(W, H);
        var to = new Grid((int)Math.Round(W * k), (int)Math.Round(H * k), pool);
        var o = Less(i => m[i], to);
        for (var i = 0; i < o.Length; i++) o[i] = Math.Clamp(o[i], 0, 1);
        return (to, o);
    }

    /// <summary>Every new point is the mean of what it covers.</summary>
    public float[] Less(Func<int, float> m, Grid to)
    {
        var less = new Less(W, H, to, pool.Take<float>(to.Size));
        for (var y = 0; y < H; y++) { var row = y * W; less.Row(x => m(row + x)); }
        return less.Map;
    }

    /// <summary>A small map at this size, with hard edges.</summary>
    public bool[] Up(Grid from, bool[] m)
    {
        var o = Marks();
        int Near(int i, int n, int small) => Math.Clamp((int)Math.Round((i + .5) * small / n - .5), 0, small - 1);
        int[] xs = [.. Enumerable.Range(0, W).Select(x => Near(x, W, from.W))];
        for (var y = 0; y < H; y++) { var row = Near(y, H, from.H) * from.W; for (var x = 0; x < W; x++) o[y * W + x] = m[row + xs[x]]; }
        return o;
    }

    /// <summary>The same with soft ones.</summary>
    public float[] Up(Grid from, float[] m)
    {
        var o = Map();
        (int, int, double) Two(int i, int n, int small) { var at = (i + .5) * small / n - .5; var a = Math.Clamp((int)Math.Floor(at), 0, small - 1); return (a, Math.Min(a + 1, small - 1), Math.Clamp(at - a, 0, 1)); }
        var xs = Enumerable.Range(0, W).Select(x => Two(x, W, from.W)).ToArray();
        for (var y = 0; y < H; y++)
        {
            var (a, b, t) = Two(y, H, from.H);
            for (var x = 0; x < W; x++) { var (l, r, s) = xs[x]; o[y * W + x] = (float)((m[a * from.W + l] * (1 - s) + m[a * from.W + r] * s) * (1 - t) + (m[b * from.W + l] * (1 - s) + m[b * from.W + r] * s) * t); }
        }

        return o;
    }
}

/// <summary>Makes a map smaller while it comes in, one row after the other. Every new point is the mean of what it covers.</summary>
sealed class Less(int w, int h, Grid to, float[] map)
{
    readonly (int At, double Part)[] across = Ends(w, to.W), down = Ends(h, to.H);
    readonly double[] line = new double[w + 1], from = new double[to.W];
    /// <summary>The sums of everything above a row, and with it.</summary>
    double[] above = new double[to.W], sums = new double[to.W];
    int row, end;

    public float[] Map => map;

    static (int At, double Part)[] Ends(int from, int n)
    {
        var step = from / (double)n;
        return [.. Enumerable.Range(0, n + 1).Select(i => i == n ? from : i * step).Select(e => { var at = Math.Min((int)e, from - 1); return (at, e - at); })];
    }

    public void Row(Func<int, float> m)
    {
        for (var x = 0; x < w; x++) line[x + 1] = line[x] + m(x);
        double Until(int i) => line[across[i].At] * (1 - across[i].Part) + line[across[i].At + 1] * across[i].Part;
        (above, sums) = (sums, above);
        for (var x = 0; x < to.W; x++) sums[x] = above[x] + (float)((Until(x + 1) - Until(x)) * to.W / w);
        for (; end <= to.H && down[end].At == row; end++)
            for (var x = 0; x < to.W; x++)
            {
                var until = above[x] * (1 - down[end].Part) + sums[x] * down[end].Part;
                if (end > 0) map[(end - 1) * to.W + x] = (float)((until - from[x]) * to.H / h);
                from[x] = until;
            }

        row++;
    }
}

/// <summary>A drawing that comes in row by row. It gets smaller through what one sees of each colour, so that edges keep their own.</summary>
sealed class Coming
{
    readonly CancellationToken stop;
    readonly Grid to;
    readonly float[][] maps;
    readonly Less[] less = [];
    int at;

    public Coming(int w, int h, int longest, CancellationToken stop)
    {
        this.stop = stop;
        var k = Math.Min(1, longest / (double)Math.Max(w, h));
        to = new((int)Math.Round(w * k), (int)Math.Round(h * k), new(stop));
        maps = [.. Enumerable.Range(0, 4).Select(_ => new float[to.Size])];
        if (k < 1) less = [.. maps.Select(m => new Less(w, h, to, m))];
    }

    public void Row(Func<int, int, float> point)
    {
        stop.ThrowIfCancellationRequested();
        if (less.Length == 0) { for (var x = 0; x < to.W; x++, at++) for (var c = 0; c < 4; c++) maps[c][at] = point(x, c); return; }
        less[3].Row(x => point(x, 3));
        for (var i = 0; i < 3; i++) { var c = i; less[c].Row(x => point(x, c) * point(x, 3)); }
    }

    public Drawn Done()
    {
        for (var i = 0; less.Length > 0 && i < to.Size; i++)
        {
            var solid = maps[3][i];
            for (var c = 0; c < 3; c++) maps[c][i] = solid > 1e-4f ? Math.Clamp(maps[c][i] / solid, 0, 1) : 0;
            maps[3][i] = Math.Clamp(solid, 0, 1);
        }

        return new(to, maps[0], maps[1], maps[2], maps[3]);
    }
}

/// <summary>A drawing one can see through, with what movo asks of it again and again. A: how solid it is.</summary>
sealed class Drawn(Grid on, float[] r, float[] g, float[] b, float[] a)
{
    float[][]? lab;
    float[]? lines, edges;
    bool[]? solid, there, rim, outline;
    (int[], int)? pieces, words;
    (float[], double)? clean;
    Drawn? card;

    public Grid On => on;
    /// <summary>With a border, where lines are looked for.</summary>
    public Grid Wide { get; } = on.Out(White.Edge);
    public float[] A => a;
    public int Longest => Math.Max(on.W, on.H);
    public float[] L => Labs[0];
    public float[] Red => Labs[1];
    public float[] Yellow => Labs[2];
    public bool[] Solid => solid ??= Keep(() => on.Over(a, .85f));
    /// <summary>What hangs together, without the thinnest gaps.</summary>
    public (int[] Map, int Count) Pieces => pieces ??= Keep(() => on.Parts(on.Grow(Solid, 1)));

    /// <summary>A glow or a soft shadow is half see-through far from anything solid. Then only what is solid, or stands out from what is around it (thin letters), stays. Otherwise the edge is as it was.</summary>
    public (float[] Map, double Glow) Clean
    {
        get
        {
            if (clean is not null) return clean.Value;
            using var _ = on.Pool.Mark();
            var (by, far, o) = (on.Grow(Solid, 3), 0, a);
            for (var i = 0; i < a.Length; i++) if (a[i] > .04f && !by[i]) far++;
            var glow = far / (double)Math.Max(1, Solid.Count(x => x));
            if (glow > .06)
            {
                var round = on.Mean(a, Math.Max(5, (int)Math.Round(on.W / 70.0)));
                o = new float[a.Length];
                for (var i = 0; i < o.Length; i++) o[i] = Math.Max(White.Ramp(a[i], .7f, .97f), White.Ramp(a[i] - round[i], .16f, .34f) * White.Ramp(a[i], .2f, .6f));
            }

            return (clean = (o, glow)).Value;
        }
    }

    /// <summary>What it remembers doesn't go back to the pool.</summary>
    T[] Keep<T>(Func<T[]> make) { using var _ = on.Pool.Mark(); return [.. make()]; }
    (int[], int) Keep(Func<(int[] Map, int Count)> make) { using var _ = on.Pool.Mark(); var (map, n) = make(); return ([.. map], n); }

    float[][] Labs
    {
        get
        {
            if (lab is not null) return lab;
            var (l, x, y) = (new float[on.Size], new float[on.Size], new float[on.Size]);
            for (var i = 0; i < l.Length; i++) (l[i], x[i], y[i]) = i > 0 && r[i] == r[i - 1] && g[i] == g[i - 1] && b[i] == b[i - 1] ? new(l[i - 1], x[i - 1], y[i - 1]) : Lab.Of(r[i], g[i], b[i]);
            return lab = [l, x, y];
        }
    }

    /// <summary>From here on only its lightness and colour are asked, so what they came from can go.</summary>
    public Drawn Settle()
    {
        _ = Labs;
        (r, g, b) = ([], [], []);
        return this;
    }

    /// <summary>How strong the line is at every point, on movo's dark. With the border.</summary>
    public float[] Lines
    {
        get
        {
            if (lines is not null) return lines;
            var (none, l, x, y) = (Lab.Of(White.Dark[0], White.Dark[1], White.Dark[2]), new float[Wide.Size], new float[Wide.Size], new float[Wide.Size]);
            Array.Fill(l, none.L);
            Array.Fill(x, none.A);
            Array.Fill(y, none.B);
            on.Each((i, v, h) =>
            {
                if (a[i] <= 0) return;
                var (at, k) = (Wide.At(v + White.Edge, h + White.Edge), 1 - a[i]);
                (l[at], x[at], y[at]) = Lab.Of(r[i] * a[i] + White.Dark[0] * k, g[i] * a[i] + White.Dark[1] * k, b[i] * a[i] + White.Dark[2] * k);
            });
            return lines = Keep(() => Wide.Lines(l, x, y));
        }
    }

    /// <summary>The same without the border.</summary>
    public float[] Edges
    {
        get
        {
            if (edges is not null) return edges;
            var o = new float[on.Size];
            for (var y = 0; y < on.H; y++) Array.Copy(Lines, Wide.At(y + White.Edge, White.Edge), o, y * on.W, on.W);
            return edges = o;
        }
    }

    /// <summary>More there than not. With the border, and so are the next three.</summary>
    public bool[] There => there ??= Keep(() => Wide.Pad(on.Over(a, .5f), White.Edge));
    public bool[] Rim => rim ??= Keep(() => Wide.Ring(There, 2));
    /// <summary>The line around the whole name, which is there in every try.</summary>
    public bool[] Outline
    {
        get
        {
            if (outline is not null) return outline;
            return outline = Keep(() =>
            {
                var near = Wide.Grow(There, 2);
                for (var i = 0; i < near.Length; i++) near[i] = Rim[i] || near[i] && !There[i];
                return Wide.Grow(near, 1);
            });
        }
    }

    public (int[] Map, int Count) Words => words ??= Keep(() => Wide.Parts(Wide.Grow(There, 1)));

    /// <summary>As large as on a card.</summary>
    public Drawn Card => card ??= Fit((int)Math.Round(Longest / Math.Max(on.W / 190.0, on.H / 110.0)));

    public Drawn Fit(int longest) => Longest <= longest ? this : Of(on, longest, (i, c) => c switch { 0 => r[i], 1 => g[i], 2 => b[i], _ => a[i] });

    public static Drawn Of(Grid from, int longest, Func<int, int, float> point)
    {
        var coming = new Coming(from.W, from.H, longest, from.Pool.Stop);
        for (var y = 0; y < from.H; y++) { var row = y * from.W; coming.Row((x, c) => point(row + x, c)); }
        return coming.Done();
    }

    /// <summary>Straight from the file, so that a large one never lies in memory in its full size.</summary>
    public static Drawn? Read(ReadOnlySpan<byte> png, long most, int longest, CancellationToken cancel)
    {
        Coming? coming = null;
        return Png.Rows(png, most, (w, h) => coming = new(w, h, longest, cancel), row => coming!.Row((x, c) => row[x * 4 + c] / 255f)) ? coming!.Done() : null;
    }

    /// <summary>One part of it alone.</summary>
    public Drawn Cut(int y0, int y1, int x0, int x1, int[] parts, int id)
    {
        var to = new Grid(x1 - x0, y1 - y0, new(on.Pool.Stop));
        float[] Of(float[] c, bool only) { var o = new float[to.Size]; to.Each((i, y, x) => { var at = on.At(y + y0, x + x0); if (!only || parts[at] == id) o[i] = c[at]; }); return o; }
        return new(to, Of(r, false), Of(g, false), Of(b, false), Of(a, true));
    }
}

/// <summary>Reads and writes PNG, so that every server sees the same points and needs no other program for it. What comes from outside and doesn't add up is null.</summary>
public static class Png
{
    public static (int Wide, int High, byte[] Points)? Read(ReadOnlySpan<byte> b, long most)
    {
        var (wide, high, at, all) = (0, 0, 0, Array.Empty<byte>());
        return Rows(b, most, (w, h) => (wide, high, all) = (w, h, new byte[w * h * 4]), row => { row.CopyTo(all, at); at += row.Length; }) ? (wide, high, all) : null;
    }

    /// <summary>Tells how large it is and then gives every row, four bytes for each point. False when it isn't a drawing movo can take apart: that can also turn out after the last row.</summary>
    public static bool Rows(ReadOnlySpan<byte> b, long most, Action<int, int> size, Action<byte[]> row)
    {
        try { return Points(b, most, size, row); }
        catch (Exception e) when (e is ArgumentException or IndexOutOfRangeException or InvalidDataException or IOException or OverflowException) { return false; }
    }

    static bool Points(ReadOnlySpan<byte> b, long most, Action<int, int> size, Action<byte[]> give)
    {
        if (!b[..8].SequenceEqual<byte>([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) || !b[12..16].SequenceEqual("IHDR"u8)) return false;
        var (w, h, bits, kind, woven) = (BinaryPrimitives.ReadInt32BigEndian(b[16..]), BinaryPrimitives.ReadInt32BigEndian(b[20..]), b[24], b[25], b[28]);
        var each = kind switch { 0 or 3 => 1, 2 => 3, 4 => 2, 6 => 4, _ => 0 };
        if (w < 1 || h < 1 || (long)w * h > most || each == 0 || bits is not (1 or 2 or 4 or 8 or 16) || bits < 8 && each > 1 || woven > 1) return false;
        size(w, h);
        byte[] colours = [], clear = [];
        using var packed = new MemoryStream();
        for (var i = 8; i + 12 <= b.Length;)
        {
            var name = b.Slice(i + 4, 4);
            var part = b.Slice(i + 8, BinaryPrimitives.ReadInt32BigEndian(b[i..]));
            if (name.SequenceEqual("PLTE"u8)) colours = part.ToArray();
            if (name.SequenceEqual("tRNS"u8)) clear = part.ToArray();
            if (name.SequenceEqual("IDAT"u8)) packed.Write(part);
            if (name.SequenceEqual("IEND"u8)) break;
            i += part.Length + 12;
        }

        packed.Position = 0;
        using var open = new ZLibStream(packed, CompressionMode.Decompress);
        // A woven one comes in seven coarse layers, so only that has to lie here whole
        var (o, step, clearest) = (new byte[(woven == 0 ? 1 : h) * w * 4], Math.Max(1, each * bits / 8), 255);
        foreach (var (x0, y0, dx, dy) in woven == 0 ? [(0, 0, 1, 1)] : new[] { (0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2) })
        {
            var (wide, high) = ((w - x0 + dx - 1) / dx, (h - y0 + dy - 1) / dy);
            if (wide <= 0 || high <= 0) continue;
            var (line, before) = (new byte[(wide * each * bits + 7) / 8], new byte[(wide * each * bits + 7) / 8]);
            for (var y = 0; y < high; y++)
            {
                var how = open.ReadByte();
                open.ReadExactly(line);
                for (var i = 0; i < line.Length; i++)
                {
                    int left = i >= step ? line[i - step] : 0, up = before[i], corner = i >= step ? before[i - step] : 0;
                    line[i] += (byte)(how switch { 0 => 0, 1 => left, 2 => up, 3 => (left + up) / 2, 4 => Paeth(left, up, corner), _ => throw new InvalidDataException() });
                }

                for (var x = 0; x < wide; x++)
                {
                    // Of two bytes the first is enough
                    int Byte(int n) => bits == 16 ? line[(x * each + n) * 2] : bits == 8 ? line[x * each + n] : line[x * bits / 8] >> (8 - bits - x * bits % 8) & ((1 << bits) - 1);
                    // The one colour that is see-through, in a file without a see-through part
                    bool Is(int n) => clear.Length >= 2 * n + 2 && BinaryPrimitives.ReadUInt16BigEndian(clear.AsSpan(2 * n)) == (bits == 16 ? line[(x * each + n) * 2] << 8 | line[(x * each + n) * 2 + 1] : Byte(n));
                    var at = ((woven == 0 ? 0 : y0 + y * dy) * w + x0 + x * dx) * 4;
                    var grey = kind is 0 or 4 ? Byte(0) * (bits < 8 ? 255 / ((1 << bits) - 1) : 1) : 0;
                    var (r, g, l, a) = kind switch
                    {
                        0 => (grey, grey, grey, Is(0) ? 0 : 255),
                        2 => (Byte(0), Byte(1), Byte(2), Is(0) && Is(1) && Is(2) ? 0 : 255),
                        3 => (colours[Byte(0) * 3], colours[Byte(0) * 3 + 1], colours[Byte(0) * 3 + 2], Byte(0) < clear.Length ? clear[Byte(0)] : 255),
                        4 => (grey, grey, grey, Byte(1)),
                        _ => (Byte(0), Byte(1), Byte(2), Byte(3)),
                    };
                    (o[at], o[at + 1], o[at + 2], o[at + 3], clearest) = ((byte)r, (byte)g, (byte)l, (byte)a, Math.Min(clearest, a));
                }

                (line, before) = (before, line);
                if (woven == 0) give(o);
            }
        }

        // Nothing of it lets through what is behind it: that is a picture and no name
        if (clearest > 242) return false;
        if (woven > 0) foreach (var row in o.Chunk(w * 4)) give(row);
        return true;
    }

    static int Paeth(int left, int up, int corner)
    {
        var (a, b, c) = (Math.Abs(up - corner), Math.Abs(left - corner), Math.Abs(left + up - 2 * corner));
        return a <= b && a <= c ? left : b <= c ? up : corner;
    }

    /// <summary>White everywhere, and so solid as the map says.</summary>
    public static byte[] Write(float[] map, int w, int h)
    {
        using var packed = new MemoryStream();
        using (var zip = new ZLibStream(packed, CompressionLevel.SmallestSize, true))
        {
            var (line, before) = (new byte[w], new byte[w]);
            for (var y = 0; y < h; y++)
            {
                for (var x = 0; x < w; x++) line[x] = (byte)(Math.Clamp(map[y * w + x], 0, 1) * 255 + .5f);
                // Each line is written as what changed against the one above or beside it, whichever is less
                var (beside, above) = (0, 0);
                for (var x = 0; x < w; x++) { beside += Math.Abs((int)(sbyte)(line[x] - (x > 0 ? line[x - 1] : 0))); above += Math.Abs((int)(sbyte)(line[x] - before[x])); }
                var up = above <= beside;
                zip.WriteByte((byte)(up ? 2 : 1));
                for (var x = 0; x < w; x++)
                {
                    // The same white everywhere: said once, and then nothing changes
                    zip.WriteByte((byte)((up ? y : x) > 0 ? 0 : 255));
                    zip.WriteByte((byte)(line[x] - (up ? before[x] : x > 0 ? line[x - 1] : 0)));
                }

                (line, before) = (before, line);
            }
        }

        using var file = new MemoryStream();
        file.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var head = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(head, w);
        BinaryPrimitives.WriteInt32BigEndian(head.AsSpan(4), h);
        (head[8], head[9]) = (8, 4);
        Chunk(file, "IHDR"u8, head);
        Chunk(file, "IDAT"u8, packed.ToArray());
        Chunk(file, "IEND"u8, []);
        return file.ToArray();
    }

    static void Chunk(MemoryStream file, ReadOnlySpan<byte> name, ReadOnlySpan<byte> bytes)
    {
        Span<byte> four = stackalloc byte[4];
        BinaryPrimitives.WriteInt32BigEndian(four, bytes.Length);
        file.Write(four);
        file.Write(name);
        file.Write(bytes);
        var crc = 0xFFFFFFFFu;
        foreach (var x in name) crc = Turn(crc ^ x);
        foreach (var x in bytes) crc = Turn(crc ^ x);
        BinaryPrimitives.WriteUInt32BigEndian(four, ~crc);
        file.Write(four);
    }

    static uint Turn(uint c) { for (var i = 0; i < 8; i++) c = (c & 1) != 0 ? 0xEDB88320u ^ c >> 1 : c >> 1; return c; }
}
