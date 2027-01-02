namespace Movo.Catalogue;

/// <summary>Why: what the last look saw, for the tests and the log. White is null when the name keeps its colours.</summary>
public sealed record WhiteName(byte[]? White, WhiteLook Look);

/// <summary>How a name came out. Peel: some of its colours went. Otherwise it was filled whole. The rest says how much of its lines is still there and how much came that wasn't there before. <see cref="White"/> says what each of them is.</summary>
public sealed record WhiteLook(bool Peel, bool Glow, int Own, double Kept, double Worst, double Gone, double Missing, double Speck, double Busy, double Torn, double Cut, double Island, double Apart, double Card, double CardWorst, double Patchy, double Broken)
{
    /// <summary>In doubt a name keeps its colours. A coloured name is never a fault, one without a word or a letter is.</summary>
    public bool Good => CardWorst >= .78 && Card >= .85 && Missing <= .002 && Speck <= .12 && Torn <= .05 && Cut <= .2 && Island <= .018 && Apart <= .15 && Patchy <= .04 && Broken <= .15 && !(Speck > .05 && Busy > 3);
}

/// <summary>
/// Makes the name of a title white without blots. All of a drawing in white is one blot as soon as its letters have an edge, a side or a plate. So movo looks for its few colours, lets some of them go in
/// every possible way, measures what each way keeps of the lines one sees in colour, and takes the best. Nothing here is left to chance, and only what every processor works out the same way is used
/// (+, -, *, / and the square root), so a drawing gives the same name on every server.
/// </summary>
public static class White
{
    /// <summary>It decides on a small copy and asks the same colours again on a larger one, so that the edges stay as they were drawn.</summary>
    const int Small = 560, Large = 1000;
    /// <summary>The largest drawing movo takes apart. A small file can say it is huge.</summary>
    const long MostPoints = 10_000_000;

    /// <summary>Null when it isn't a PNG movo can read, or nothing of it is see-through.</summary>
    public static WhiteName? Of(ReadOnlySpan<byte> png, CancellationToken cancel = default)
    {
        if (Drawn.Read(png, MostPoints, Large, cancel) is not { } large) return null;
        var (wide, high) = (large.On.W, large.On.H);
        var (white, look) = Name(large, cancel);
        return new(look.Good ? Png.Write(white, wide, high) : null, look);
    }

    internal static (float[] White, WhiteLook Look) Name(Drawn large, CancellationToken cancel = default)
    {
        var a = large.Fit(Small);
        var s = Solve(a, cancel);
        a.On.Pool.Drop();
        var (c, w) = ReferenceEquals(a, large) ? (s.White, s.White) : Both(large, a, s);
        var (m, on) = (Look(a, w), a.On);
        var (filled, _) = a.Clean;
        var (card, cardWorst) = Seen(a, w);
        var (p, count, top) = Alone(a, w);
        long missing = 0;
        for (var i = 1; i < count.Length; i++) if (count[i] >= 10 && top[i] < .35f) missing += count[i];
        var lost = 0.0;
        for (var i = 0; i < w.Length; i++) lost += Math.Max(0, s.White[i] - w[i]);
        static double R(double x, int to = 3) => Math.Round(x, to);
        return (c, new(s.How.Peel, s.How.Raw, s.Own.Count, R(m.Kept), R(m.Worst), R(m.Gone), R(missing / (double)Math.Max(1, a.Solid.Count(x => x)), 4),
            R(m.Speck - Grade(a, Near(on, filled, .5f, 2)).Speck), R(Rough(on, w) / Math.Max(1, Rough(on, filled)), 2), R(card < 1 || m.Card > .5 ? m.Torn : 0), R(m.Cut),
            R(s.How.Gone.Length > 0 ? Islands(a, s.How, w) : 0, 4), R(lost / Math.Max(1, Sum(s.White))), R(card), R(cardWorst), R(s.How.Peel && !s.How.Raw && m.Rim >= .3 ? Away(a, w) : 0), R(s.How.Peel && !s.How.Raw ? Broken(a, w) : 0)));
    }

    /// <summary>In both sizes. What the large one needed is free again when the last look begins.</summary>
    static (float[] Large, float[] Small) Both(Drawn large, Drawn small, Solved s)
    {
        using var _ = large.On.Pool.Mark();
        var c = Sharp(large.Settle(), small, s);
        return ([.. c], [.. large.On.Shrink(c, Small).Map]);
    }

    // ── What goes ─────────────────────────────────────────────────────────────────────────────

    /// <summary>The colours of a drawing, which of them stay and which go. Raw: what glows around something black is the drawing itself, so the glow stays as it is.</summary>
    sealed record How(bool Peel, Lab[] Colours, int[] Left, int[] Gone, bool Raw);
    sealed record Part(int Id, int Top, int Left, int High, int Wide, How How);
    sealed record Solved(How How, int[] Parts, HashSet<int> Back, List<Part> Own, float[] White);

    static Solved Solve(Drawn a, CancellationToken cancel)
    {
        var (how, white) = Shape(a, false, cancel);
        white = [.. white];
        var (on, filled, all) = (a.On, a.Clean.Map, a.Solid.Count(x => x));
        // Asked of the colours alone, because the large drawing has to bring back the same words
        var (p, count, top) = Alone(a, Paint(a, how, null, false));
        var back = Enumerable.Range(1, count.Length - 1).Where(i => count[i] >= 10 && top[i] < .35f).ToHashSet();
        if (back.Count > 0) for (var i = 0; i < p.Length; i++) if (back.Contains(p[i])) white[i] = filled[i];
        var own = new List<Part>();
        for (var id = 1; id < count.Length; id++)
        {
            if (count[id] == 0 || count[id] < .004 * all || count[id] > .6 * all) continue;
            var (y0, y1, x0, x1) = on.Box(p, id);
            if (Math.Min(y1 - y0, x1 - x0) < 8) continue;
            using var _ = on.Pool.Mark();
            var b = a.Cut(y0, y1, x0, x1, p, id);
            var now = b.On.Map();
            b.On.Each((i, y, x) => { if (p[(y + y0) * on.W + x + x0] == id) now[i] = white[(y + y0) * on.W + x + x0]; });
            // A word on a small plate of its own, or a small drawing with lines in it, is looked at again by itself
            if (Grade(b, now) is var q && (q.Worst >= .2 || q.Kept >= .77)) continue;
            if (Shape(b, true, cancel).How is not { Peel: true } again) continue;
            own.Add(new(id, y0, x0, y1 - y0, x1 - x0, again));
            var better = Paint(b, again, b.Edges, true);
            b.On.Each((i, y, x) => { if (p[(y + y0) * on.W + x + x0] == id) white[(y + y0) * on.W + x + x0] = better[i]; });
        }

        return new(how, p, back, own, white);
    }

    /// <summary>Tries every way to let some of the colours go. Part: only a part of a name, which needs a better reason.</summary>
    static (How How, float[] White) Shape(Drawn a, bool part, CancellationToken cancel)
    {
        var (on, s, n) = (a.On, a.Solid, a.Solid.Count(x => x));
        var (soft, glow) = a.Clean;
        var flat = Near(on, soft, .5f, 2);
        var colours = n > 0 ? Groups(a, s, .09) : [new(1, 0, 0)];
        var whole = new How(false, colours, [.. Enumerable.Range(0, colours.Length)], [], false);
        if (n < 200) return (whole, flat);
        var (p, count, _) = Alone(a, flat);
        var size = Sum(flat);
        var first = Look(a, flat);
        var tried = new List<Tried> { new(flat, flat, size) };
        var calm = on.Marks();
        for (var i = 0; i < calm.Length; i++) calm[i] = s[i] && a.Edges[i] < .1f;
        (double Cost, How How, float[] White, Looks Looks)? best = null;
        (double Sum, How How)? halo = null;
        foreach (var (mask, near) in new[] { (s, .13), (calm, .13), (s, .09), (s, .18) })
        {
            if (mask.Count(x => x) < 200) continue;
            var c = Groups(a, mask, near);
            foreach (var left in Some(c.Length))
            {
                cancel.ThrowIfCancellationRequested();
                using var _ = on.Pool.Mark();
                var how = new How(true, c, left, [.. Enumerable.Range(0, c.Length).Except(left)], false);
                var w = Paint(a, how, a.Edges, false);
                if (Islands(a, how, w) > .018) continue;
                // A word or a letter that stands alone never goes
                var top = Tops(p, count.Length, w);
                for (var i = 0; i < w.Length; i++) if (p[i] > 0 && count[p[i]] >= 10 && top[p[i]] < .35f) w[i] = flat[i];
                var sum = Sum(w);
                if (sum < .025 * size || tried.Any(t => t.Same(w, .03 * Math.Min(sum, t.Sum)))) continue;
                tried.Add(new(w, flat, sum));
                var m = Look(a, w, first);
                if (m.Gone >= .03 || m.Kept <= .55 || m.Cut > .2 || m.Light < -.25 && m.Inner > .25 && m.Area < .6) continue;
                m = m with { Black = (1 - m.Wrap) * Math.Max(0, 1 - left.Min(j => (double)c[j].L) / .25) };
                var open = 0;
                for (var i = 0; i < w.Length; i++) if (s[i] && w[i] < .5f) open++;
                if (glow > .06 && how.Gone.All(j => c[j].L < .14f) && m.Kept >= .8 && open > .15 * n && (halo is null || sum > halo.Value.Sum)) halo = (sum, how with { Raw = true });
                if (part && (m.Kept < .9 || m.Worst < .5 || m.Speck >= .03 || m.Area < .5)) continue;
                if (Cost(m) is var cost && (best is null || cost < best.Value.Cost)) best = (cost, how, [.. w], m);
            }
        }

        if (best is not { } b) return (whole, flat);
        if (part) return (b.How, b.White);
        if (Gain(first, b.Looks, Grade(a.Card, on.Shrink(a.A, a.Card.Longest).Map), Even(a, b.White)) <= 0) return (whole, flat);
        return halo is { } h ? (h.How, Paint(a, h.How, a.Edges, false)) : (b.How, b.White);
    }

    /// <summary>Every choice of some of them, the small ones first.</summary>
    static IEnumerable<int[]> Some(int n)
    {
        for (var r = 1; r < n; r++)
        {
            var at = Enumerable.Range(0, r).ToArray();
            while (true)
            {
                yield return [.. at];
                var i = r - 1;
                while (i >= 0 && at[i] == n - r + i) i--;
                if (i < 0) break;
                at[i]++;
                for (var j = i + 1; j < r; j++) at[j] = at[j - 1] + 1;
            }
        }
    }

    /// <summary>What is wrong with a try. The numbers were found with about a hundred names of which somebody had said how they should look.</summary>
    static double Cost(Looks m) => 1.2 * m.Inner - .25 * m.Area - .4 * m.Light + 1.5 * Math.Min(m.Speck, .3) - .2 * m.Kept - .7 * Math.Min(m.Worst, .8) + .05 * m.Dots - Math.Min(m.CardWorst, .9) + m.Black + .5 * m.Cut
        + .2 * (m.Rough > 1 ? Sums.Log(m.Rough) : 0);

    /// <summary>Is it worth it to let colours go? Above 0 it is. Otherwise the name is filled whole.</summary>
    static double Gain(Looks whole, Looks best, (double Kept, double Worst, double Speck) card, double even)
    {
        var (log, speck) = (Sums.Log(Math.Max(best.Rough, .3)), Math.Min(best.Speck, .25));
        return 2.1 * (1 - card.Kept) + 2.1 * (1 - card.Worst) - 8.3 * Math.Max(-log, 0) + 1.5 * (1 - best.Area) + 1.7 * best.Wrap - 8.6 * speck * Math.Min(1, Math.Max(0, best.Rough - 1) / .3) + .5 * best.Light
            - 1.6 * best.Rim + 3 * best.Inner - 2 * (1 - best.Worst) - 22 * best.Cut - 14 * speck - 7.1 * (1 - even) * best.Rim + 2.6;
    }

    // ── Colours ───────────────────────────────────────────────────────────────────────────────

    /// <summary>The few colours of a drawing. They are counted in small boxes first, so the same picture gives the same list whatever its size.</summary>
    static Lab[] Groups(Drawn a, bool[] mask, double near)
    {
        const double box = .035;
        var boxes = new SortedDictionary<int, (long N, double L, double A, double B)>();
        for (var i = 0; i < mask.Length; i++)
        {
            if (!mask[i]) continue;
            var (l, r, y) = (a.L[i], a.Red[i], a.Yellow[i]);
            static int At(float x) => (int)Math.Round(x / (float)box) + 64;
            var key = At(l) * 16384 + At(r) * 128 + At(y);
            var b = boxes.GetValueOrDefault(key);
            boxes[key] = (b.N + 1, b.L + l, b.A + r, b.B + y);
        }

        var all = boxes.Values.Select(b => (N: (double)b.N, P: new Point(b.L / b.N, b.A / b.N, b.B / b.N))).ToArray();
        var c = new List<Point> { all.MaxBy(b => b.N).P };
        while (c.Count < 7) c.Add(all.MaxBy(b => c.Min(x => x.Far(b.P)) * Math.Sqrt(b.N)).P);
        int Nearest(Point p) { var k = 0; for (var i = 1; i < c.Count; i++) if (c[i].Far(p) < c[k].Far(p)) k = i; return k; }
        double[] Share(out Point[] middle)
        {
            var (n, sum) = (new double[c.Count], new Point[c.Count]);
            foreach (var b in all) { var k = Nearest(b.P); n[k] += b.N; sum[k] = sum[k].Plus(b.P, b.N); }
            middle = [.. sum.Select((p, k) => n[k] > 0 ? p.By(1 / n[k]) : c[k])];
            return n;
        }

        for (var turn = 0; turn < 40; turn++)
        {
            Share(out var next);
            if (next.Select((p, i) => Math.Max(Math.Abs(p.L - c[i].L), Math.Max(Math.Abs(p.A - c[i].A), Math.Abs(p.B - c[i].B)))).Max() < 1e-5) break;
            c = [.. next];
        }

        var share = Share(out _);
        var total = share.Sum();
        var kept = c.Zip(share, (p, n) => (P: p, N: n / total)).Where(x => x.N > 0).ToList();
        while (kept.Count > 1)
        {
            var (d, i, j) = (double.MaxValue, 0, 0);
            for (var x = 0; x < kept.Count; x++) for (var y = 0; y < x; y++) if (Math.Sqrt(kept[x].P.Far(kept[y].P)) is var far && far < d) (d, i, j) = (far, x, y);
            var least = kept.Min(k => k.N);
            if (d > near && kept.Count <= 4)
            {
                if (least > .025) break;
                i = kept.FindIndex(k => k.N == least);
                j = Enumerable.Range(0, kept.Count).Where(x => x != i).MinBy(x => kept[i].P.Far(kept[x].P));
            }

            var n = kept[i].N + kept[j].N;
            var one = (kept[i].P.By(kept[i].N).Plus(kept[j].P, kept[j].N).By(1 / n), n);
            kept.RemoveAt(Math.Max(i, j));
            kept.RemoveAt(Math.Min(i, j));
            kept.Add(one);
        }

        return [.. kept.Select(k => new Lab((float)k.P.L, (float)k.P.A, (float)k.P.B))];
    }

    readonly record struct Point(double L, double A, double B)
    {
        public double Far(Point o) => (L - o.L) * (L - o.L) + (A - o.A) * (A - o.A) + (B - o.B) * (B - o.B);
        public Point Plus(Point o, double by) => new(L + o.L * by, A + o.A * by, B + o.B * by);
        public Point By(double k) => new(L * k, A * k, B * k);
    }

    /// <summary>How far this colour is from the nearest of these.</summary>
    static float Far(float light, float red, float yellow, Lab[] colours)
    {
        var d = float.MaxValue;
        foreach (var c in colours)
        {
            var (l, r, y) = (light - c.L, red - c.A, yellow - c.B);
            d = Math.Min(d, l * l + r * r + y * y);
        }

        return MathF.Sqrt(d);
    }

    internal static float Ramp(float x, float from, float to) => Math.Clamp((x - from) / (to - from), 0, 1);

    /// <summary>The name in white with these colours gone. Hair: where two of its colours touch, a thin line stays open.</summary>
    static float[] Paint(Drawn a, How how, float[]? edges, bool hair)
    {
        // Only what comes out stays taken
        var (on, A, o) = (a.On, a.A, a.On.Map());
        using var _ = on.Pool.Mark();
        (how.Raw ? A : a.Clean.Map).CopyTo(o, 0);
        if (how.Gone.Length > 0)
        {
            var (stays, left, gone, light, red, yellow) = (on.Map(), how.Left.Select(j => how.Colours[j]).ToArray(), how.Gone.Select(j => how.Colours[j]).ToArray(), a.L, a.Red, a.Yellow);
            for (var i = 0; i < o.Length; i++)
            {
                var (stay, go) = (Far(light[i], red[i], yellow[i], left), Far(light[i], red[i], yellow[i], gone));
                stays[i] = Ramp(go / (stay + go + 1e-6f), .3f, .7f);
            }

            if (!how.Raw)
            {
                // The half see-through rim of a drawing belongs to what lies next to it, whatever its own colour says
                var m = on.Map();
                for (var i = 0; i < m.Length; i++) if (A[i] > .95f) m[i] = stays[i];
                m = on.Most(m, 2);
                for (var i = 0; i < m.Length; i++) if (A[i] <= .95f) stays[i] = Math.Min(stays[i], m[i]);
            }

            for (var i = 0; i < o.Length; i++) o[i] *= stays[i];
        }

        if (hair && edges is not null && how.Left.Length > 1 && Hue(how) > .12) Hairs(a, edges, o);
        if (how.Raw) return o;
        Lonely(on, o, 2);
        return o;
    }

    /// <summary>Takes away what has nothing nearly white beside it, in the map itself.</summary>
    static void Lonely(Grid on, float[] map, int by)
    {
        var near = on.Grow(on.Over(map, .5f), by);
        for (var i = 0; i < map.Length; i++) if (!near[i]) map[i] = 0;
    }

    static double Hue(How how) => (from i in how.Left from j in how.Left let x = (double)how.Colours[i].A - how.Colours[j].A let y = (double)how.Colours[i].B - how.Colours[j].B select Math.Sqrt(x * x + y * y)).Max();

    /// <summary>Only when it is a few clean lines and no grain.</summary>
    static void Hairs(Drawn a, float[] edges, float[] o)
    {
        var on = a.On;
        var (full, drawn) = (on.Marks(), on.Marks());
        var lines = Lines(on, o);
        for (var y = 0; y < on.H; y++) for (var x = 0; x < on.W; x++) { var i = y * on.W + x; full[i] = a.A[i] > .9f; drawn[i] = lines[a.Wide.At(y + Edge, x + Edge)] > .12f; }
        var (rim, by, lost) = (on.Ring(full, 2), on.Grow(drawn, 3), on.Marks());
        for (var i = 0; i < lost.Length; i++) lost[i] = edges[i] > .24f && full[i] && !rim[i] && o[i] > .6f && !by[i];
        var (p, n) = on.Parts(lost);
        var (count, boxes) = (new int[n], on.Boxes(p, n));
        foreach (var i in p) count[i]++;
        var (left, white) = (0, 0);
        for (var i = 0; i < lost.Length; i++)
        {
            var b = boxes[p[i]];
            lost[i] = lost[i] && count[p[i]] >= 16 && Math.Max(b.Bottom - b.Top, b.Right - b.Left) >= .05 * on.W;
            if (lost[i]) left++;
            if (o[i] > .5f) white++;
        }

        if (left == 0 || left / (double)Math.Max(1, white) >= .0065) return;
        var open = on.Mean(on.Full(on.Grow(lost, 1)), 1);
        for (var i = 0; i < o.Length; i++) o[i] *= 1 - open[i];
    }

    /// <summary>Only what has something nearly white beside it.</summary>
    static float[] Near(Grid on, float[] map, float over, int by)
    {
        var (near, o) = (on.Grow(on.Over(map, over), by), on.Map());
        for (var i = 0; i < o.Length; i++) if (near[i]) o[i] = map[i];
        return o;
    }

    // ── How it looks ──────────────────────────────────────────────────────────────────────────

    /// <summary>
    /// Kept: how much of the coloured name's lines is there in white, and in its worst spot. Gone: lines far from everything white. Rim: how much of the outside stays. Inner: what went and lies inside the letters.
    /// Wrap: how much of the white has something around it that went. Light: how much lighter than what went. Card: the same at the size of a card, where a bevel melts into its letter and a lost letter stays lost.
    /// Torn: lines the coloured one never had. Cut: edges where the coloured one has no line. Speck: how much of it is only dots and hairs.
    /// </summary>
    sealed record Looks(double Kept, double Worst, double Gone, double Rim, double Inner, double Wrap, double Light, double Card, double CardWorst, double Torn, double Speck, double Cut, double Rough, double Area, double Dots, double Black)
    {
        public double RoughOf { get; init; }
        public double AreaOf { get; init; }
        public double DotsOf { get; init; }
    }

    static Looks Look(Drawn a, float[] w, Looks? first = null)
    {
        using var _ = a.On.Pool.Mark();
        var (on, wide, E, s) = (a.On, a.Wide, a.Lines, a.There);
        var F = Lines(on, w);
        var white = wide.Pad(on.Over(w, .3f), Edge);
        var (near, distant, f) = (wide.Grow(white, 3), wide.Grow(white, 12), wide.Grow(on.Over(F, .1f), 2));
        var (W, G) = (wide.Map(), wide.Map());
        var (all, kept, gone, rims, rim) = (0.0, 0.0, 0.0, 0, 0);
        for (var i = 0; i < W.Length; i++)
        {
            if (a.Rim[i]) { rims++; if (near[i]) rim++; }
            if (E[i] <= .1f || a.Outline[i] || !near[i] && distant[i]) continue;
            W[i] = Math.Min(E[i], .45f);
            if (f[i]) { G[i] = W[i]; kept += W[i]; }
            all += W[i];
            if (!distant[i]) gone += W[i];
        }

        var (solid, hole) = (on.Marks(), on.Marks());
        for (var i = 0; i < w.Length; i++) { solid[i] = w[i] > .5f; hole[i] = w[i] < .5f; }
        var around = on.Out(1);
        var (q, _) = around.Parts(around.Pad(hole, 1, true));
        var (off, offs, inner, whites, lightOn, lightOff) = (on.Marks(), 0, 0, 0, 0.0, 0.0);
        on.Each((i, y, x) =>
        {
            var there = s[wide.At(y + Edge, x + Edge)];
            if (there && solid[i]) { whites++; lightOn += a.L[i]; }
            if (!there || !hole[i]) return;
            off[i] = true;
            offs++;
            lightOff += a.L[i];
            if (q[around.At(y + 1, x + 1)] != q[0]) inner++;
        });
        var (parts, n) = on.Parts(solid);
        var count = new int[n];
        foreach (var i in parts) count[i]++;
        var (edge, gaps, border, wrap) = (on.Edge(solid), on.Grow(off, 2), 0, 0);
        for (var i = 0; i < edge.Length; i++) if (edge[i]) { border++; if (gaps[i]) wrap++; }
        var (rough, area, dots) = (Rough(on, w), Sum(w), count.Count(c => c > 6) - 1.0);
        var card = on.Shrink(w, a.Card.Longest).Map;
        var (cardKept, cardWorst, _) = Grade(a.Card, card);
        return new((kept + 20) / (all + 20), Spot(a, W, G, .012), gone / (all + 20), rim / (double)Math.Max(1, rims), inner / (double)Math.Max(1, offs), wrap / (double)Math.Max(1, border),
            whites > 0 && offs > 20 ? lightOn / whites - lightOff / offs : 0, cardKept, cardWorst, Torn(a.Card, card), Grade(a, w, F).Speck, Cuts(a, solid), rough / Math.Max(1, first?.RoughOf ?? rough), area / Math.Max(1, first?.AreaOf ?? area),
            Sums.Log((dots + 1) / ((first?.DotsOf ?? dots) + 1)), 0) { RoughOf = rough, AreaOf = area, DotsOf = dots };
    }

    /// <summary>How much of the lines of the coloured name is there, and in its worst spot: a window about as large as a small word. A word that is gone counts, an edge that is gone doesn't.</summary>
    static (double Kept, double Worst, double Speck) Grade(Drawn a, float[] w, float[]? lines = null, float[]? coloured = null)
    {
        using var _ = a.On.Pool.Mark();
        var (on, wide, E) = (a.On, a.Wide, coloured ?? a.Lines);
        var F = lines ?? Lines(on, w);
        var white = wide.Pad(on.Over(w, .3f), Edge);
        var (p, n) = a.Words;
        var (here, missing) = (new bool[n], wide.Marks());
        for (var i = 0; i < p.Length; i++) if (white[i]) here[p[i]] = true;
        for (var i = 0; i < p.Length; i++) missing[i] = p[i] > 0 && !here[p[i]];
        var (near, far, f) = (wide.Grow(white, 3), wide.Grow(missing, 2), wide.Grow(on.Over(F, .1f), 2));
        var (W, G, all, kept) = (wide.Map(), wide.Map(), 0.0, 0.0);
        for (var i = 0; i < W.Length; i++)
        {
            if (E[i] <= .1f || !near[i] && !far[i]) continue;
            W[i] = Math.Min(E[i], .45f);
            all += W[i];
            if (f[i]) { G[i] = W[i]; kept += W[i]; }
        }

        // What is left when everything thinner than three points goes
        var around = on.Out(2);
        var solid = on.Marks();
        for (var i = 0; i < solid.Length; i++) solid[i] = w[i] > .5f;
        var thick = around.Grow(around.Core(around.Pad(solid, 2)), 1);
        var (whites, open) = (0, 0);
        on.Each((i, y, x) => { if (solid[i]) { whites++; if (thick[around.At(y + 2, x + 2)]) open++; } });
        return (kept / Math.Max(1e-6, all), Spot(a, W, G, 0), 1 - open / (double)Math.Max(1, whites));
    }

    static double Spot(Drawn a, float[] W, float[] G, double least)
    {
        using var _ = a.On.Pool.Mark();
        var wide = a.Wide;
        var r = Math.Max(14, (int)Math.Round(Math.Min(wide.H, wide.W) * .22)) / 2;
        var (all, kept) = (wide.Mean(W, r), wide.Mean(G, r));
        var some = new List<float>();
        for (var i = 0; i < all.Length; i++) if (a.There[i]) some.Add(all[i]);
        if (some.Count == 0) return 1;
        some.Sort();
        var at = .6 * (some.Count - 1);
        var (low, high) = (some[(int)at], some[Math.Min((int)at + 1, some.Count - 1)]);
        var (over, worst) = (Math.Max(.6 * (low + (high - low) * (at - (int)at)), least), 1.0);
        for (var i = 0; i < all.Length; i++) if (all[i] > over) worst = Math.Min(worst, kept[i] / (double)all[i]);
        return worst;
    }

    static double Torn(Drawn card, float[] w)
    {
        using var _ = card.On.Pool.Mark();
        var (F, by, all, torn) = (Lines(card.On, w), card.Wide.Grow(card.On.Over(card.Lines, .05f), 1), 0.0, 0.0);
        for (var i = 0; i < F.Length; i++) if (F[i] > .12f) { all += F[i]; if (!by[i]) torn += F[i]; }
        return torn / Math.Max(1e-6, all);
    }

    /// <summary>How much of the new edges runs where the coloured one has no line: then a letter was cut through the middle of a run of colour.</summary>
    static double Cuts(Drawn a, bool[] solid)
    {
        using var _ = a.On.Pool.Mark();
        var (on, s, E) = (a.On, a.Solid, a.Edges);
        var (went, outside, line) = (on.Marks(), on.Marks(), on.Marks());
        for (var i = 0; i < went.Length; i++) { went[i] = s[i] && !solid[i]; outside[i] = !s[i]; line[i] = E[i] > .07f; }
        (went, outside, line) = (on.Grow(went, 1), on.Grow(outside, 2), on.Grow(line, 1));
        var (all, cut) = (0, 0);
        for (var i = 0; i < went.Length; i++) if (solid[i] && went[i] && !outside[i]) { all++; if (!line[i]) cut++; }
        return cut / (double)Math.Max(40, all);
    }

    /// <summary>Words that would vanish: what goes, but lies inside something else that goes, and touches neither the white nor the outside. An edge always touches one of them.</summary>
    static double Islands(Drawn a, How how, float[] w)
    {
        using var _ = a.On.Pool.Mark();
        var (on, s, c) = (a.On, a.Solid, how.Colours);
        var (near, white) = (on.Pool.Take<int>(on.Size), on.Marks());
        var least = on.Map();
        Array.Fill(least, float.MaxValue);
        var (light, red, yellow) = (a.L, a.Red, a.Yellow);
        for (var j = 0; j < c.Length; j++) { Lab[] one = [c[j]]; for (var i = 0; i < least.Length; i++) if (Far(light[i], red[i], yellow[i], one) is var d && d < least[i]) { least[i] = d; near[i] = j; } }
        for (var i = 0; i < white.Length; i++) white[i] = w[i] > .5f;
        var (q, n) = on.Parts(white);
        var (count, core, inside, whites) = (new int[n], new int[n], on.Core(white), white.Count(x => x));
        for (var i = 0; i < q.Length; i++) { count[q[i]]++; if (inside[i]) core[q[i]]++; }
        var real = on.Marks();
        var held = on.Marks();
        for (var i = 0; i < q.Length; i++) { real[i] = q[i] > 0 && (core[q[i]] > 0 || count[q[i]] >= .01 * whites); held[i] = real[i] || !s[i]; }
        var around = on.Out(2);
        var by = on.Crop(around.Grow(around.Pad(held, 2, true), 2), 2);
        long lost = 0;
        foreach (var j in how.Gone)
        {
            var m = on.Marks();
            for (var i = 0; i < m.Length; i++) m[i] = s[i] && near[i] == j && !real[i];
            // Between two other colours lies only the soft edge where they meet
            if (Between(c, j)) { var k = on.Grow(on.Core(m), 1); for (var i = 0; i < m.Length; i++) m[i] &= k[i]; }
            var (edge, (p, parts)) = (on.Edge(m), on.Parts(m));
            var (size, rim, touch) = (new int[parts], new int[parts], new int[parts]);
            for (var i = 0; i < p.Length; i++) { size[p[i]]++; if (edge[i]) { rim[p[i]]++; if (by[i]) touch[p[i]]++; } }
            for (var i = 1; i < parts; i++) if (size[i] >= 12 && touch[i] < .25 * Math.Max(rim[i], 1)) lost += size[i];
        }

        return lost / (double)Math.Max(1, s.Count(x => x));
    }

    static bool Between(Lab[] c, int j)
    {
        for (var x = 0; x < c.Length; x++)
            for (var y = 0; y < x; y++)
            {
                if (j == x || j == y) continue;
                var (d, e) = (new Point(c[x].L - c[y].L, c[x].A - c[y].A, c[x].B - c[y].B), new Point(c[j].L - c[y].L, c[j].A - c[y].A, c[j].B - c[y].B));
                var t = (e.L * d.L + e.A * d.A + e.B * d.B) / Math.Max(1e-9, d.Far(default));
                if (t is > .1 and < .9 && Math.Sqrt(e.Far(d.By(t))) < .05) return true;
            }

        return false;
    }

    /// <summary>
    /// How much of the line around the whole name has nothing white near it. Where an edge went, white is close everywhere, and where a plate went, nowhere. Letters with a picture in them can lose whole pieces:
    /// then it is close here and far there.
    /// </summary>
    static double Away(Drawn a, float[] w)
    {
        using var _ = a.On.Pool.Mark();
        var near = a.Wide.Grow(a.Wide.Pad(a.On.Over(w, .3f), Edge), 12);
        var (all, far) = (0, 0);
        for (var i = 0; i < near.Length; i++) if (a.Rim[i]) { all++; if (!near[i]) far++; }
        return far / (double)Math.Max(1, all);
    }

    /// <summary>
    /// How much of the middle line of the strokes has nothing white on it. Only asked when the white reaches most of the outside: then no edge and no plate went, and a stroke without white in its middle is a piece of a letter that is gone.
    /// </summary>
    static double Broken(Drawn a, float[] w)
    {
        using var _ = a.On.Pool.Mark();
        var (g, near) = (a.Wide, a.Wide.Grow(a.Wide.Pad(a.On.Over(w, .3f), Edge), 1));
        var (rim, white) = (0, 0);
        for (var i = 0; i < near.Length; i++) if (a.Rim[i]) { rim++; if (near[i]) white++; }
        if (white < .55 * Math.Max(1, rim)) return 0;

        // How far each point is from the outside: there and back once
        var (deep, there) = (g.Pool.Take<int>(g.Size), a.There);
        int At(int y, int x) => y < 0 || x < 0 || y >= g.H || x >= g.W ? 0 : deep[y * g.W + x];
        for (var y = 0; y < g.H; y++)
            for (var x = 0; x < g.W; x++)
                if (there[y * g.W + x]) deep[y * g.W + x] = 1 + Math.Min(Math.Min(At(y, x - 1), At(y - 1, x - 1)), Math.Min(At(y - 1, x), At(y - 1, x + 1)));
        for (var y = g.H - 1; y >= 0; y--)
            for (var x = g.W - 1; x >= 0; x--)
                if (there[y * g.W + x]) deep[y * g.W + x] = Math.Min(deep[y * g.W + x], 1 + Math.Min(Math.Min(At(y, x + 1), At(y + 1, x + 1)), Math.Min(At(y + 1, x), At(y + 1, x - 1))));

        var (line, gone) = (0, 0);
        for (var y = 1; y < g.H - 1; y++)
            for (var x = 1; x < g.W - 1; x++)
            {
                var d = deep[y * g.W + x];
                if (d < 3) continue;
                var top = true;
                for (var v = y - 1; v <= y + 1 && top; v++) for (var u = x - 1; u <= x + 1; u++) if (deep[v * g.W + u] > d) top = false;
                if (!top) continue;
                line++;
                if (!near[y * g.W + x]) gone++;
            }

        return gone / (double)Math.Max(1, line);
    }

    /// <summary>Is what stays the filled name made thinner all around? Then an edge went. A picture or grain goes in patches.</summary>
    static double Even(Drawn a, float[] w)
    {
        using var _ = a.On.Pool.Mark();
        var (on, n, best) = (a.On, w.Count(x => x > .5f), 0.0);
        var outside = on.Marks();
        for (var i = 0; i < outside.Length; i++) outside[i] = a.A[i] <= .5f;
        for (var r = 0; r < 13; r++)
        {
            var (left, both) = (0, 0);
            for (var i = 0; i < outside.Length; i++) if (!outside[i]) { left++; if (w[i] > .5f) both++; }
            best = Math.Max(best, both / (double)Math.Max(1, left + n - both));
            if (left < .3 * n) break;
            outside = on.Grow(outside, 1);
        }

        return best;
    }

    /// <summary>At the size of a card, only lines that were solid: a glow may go, a letter may not.</summary>
    static (double Kept, double Worst) Seen(Drawn a, float[] w)
    {
        var b = a.Card;
        using var _ = a.On.Pool.Mark();
        using var too = b.On.Pool.Mark();
        var solid = a.On.Shrink(a.On.Full(a.On.Grow(a.Solid, 1)), b.Longest).Map;
        var by = b.Wide.Pad(b.On.Grow(b.On.Over(solid, .15f), 1), Edge);
        var lines = b.Lines.Select((x, i) => by[i] ? x : 0).ToArray();
        return lines.Max() > .1f ? Grade(b, a.On.Shrink(w, b.Longest).Map, coloured: lines) is var g ? (g.Kept, g.Worst) : default : (1, 1);
    }

    /// <summary>The parts of a drawing that stand alone, how many solid points each has, and how white each gets.</summary>
    static (int[] Parts, int[] Count, float[] Top) Alone(Drawn a, float[] w)
    {
        var (p, n) = a.Pieces;
        var count = new int[n];
        for (var i = 0; i < p.Length; i++) if (a.Solid[i]) count[p[i]]++;
        return (p, count, Tops(p, n, w));
    }

    static float[] Tops(int[] p, int n, float[] w) { var top = new float[n]; for (var i = 0; i < p.Length; i++) top[p[i]] = Math.Max(top[p[i]], w[i]); return top; }

    static double Sum(float[] map) { var s = 0.0; foreach (var x in map) s += x; return s; }

    /// <summary>A try that was looked at. There can be dozens, so it is kept small: most points are clear, or as they were in the whole name.</summary>
    sealed class Tried
    {
        const byte Clear = 0, Whole = 1, Own = 2;
        readonly byte[] how;
        readonly float[] whole, own;

        public Tried(float[] map, float[] whole, double sum)
        {
            (this.whole, Sum, how) = (whole, sum, new byte[map.Length]);
            var n = 0;
            for (var i = 0; i < map.Length; i++) if ((how[i] = map[i] == 0 ? Clear : map[i] == whole[i] ? Whole : Own) == Own) n++;
            own = new float[n];
            for (int i = 0, k = 0; i < map.Length; i++) if (how[i] == Own) own[k++] = map[i];
        }

        public double Sum { get; }

        /// <summary>Whether another one is the same, as soon as that is known.</summary>
        public bool Same(float[] map, double less)
        {
            var (d, k) = (0.0, 0);
            for (var i = 0; i < map.Length; i++) { d += Math.Abs(map[i] - (how[i] == Clear ? 0 : how[i] == Whole ? whole[i] : own[k++])); if (d >= less) return false; }
            return d < less;
        }
    }

    /// <summary>How much edge it has.</summary>
    static double Rough(Grid on, float[] w)
    {
        var d = 0.0;
        for (var y = 0; y < on.H; y++) for (var x = 0; x < on.W; x++) { var i = y * on.W + x; if (x > 0) d += Math.Abs(w[i] - w[i - 1]); if (y > 0) d += Math.Abs(w[i] - w[i - on.W]); }
        return d;
    }

    // ── The large one ─────────────────────────────────────────────────────────────────────────

    /// <summary>The same decision on the full drawing: only the colours are asked again.</summary>
    static float[] Sharp(Drawn large, Drawn small, Solved s)
    {
        var (on, little) = (large.On, small.On);
        var g = Paint(large, s.How, null, false);
        if (s.How.Peel) g = Tidy(large, g, s.How.Raw);
        bool[] Here(Func<int, bool> which) => on.Up(little, little.Grow([.. s.Parts.Select(which)], 1));
        if (s.Back.Count > 0) { var (here, filled) = (Here(s.Back.Contains), large.Clean.Map); for (var i = 0; i < g.Length; i++) if (here[i]) g[i] = filled[i]; }
        foreach (var part in s.Own) { using var _ = on.Pool.Mark(); var (here, own) = (Here(p => p == part.Id), Paint(large, part.How, null, false)); for (var i = 0; i < g.Length; i++) if (here[i]) g[i] = own[i]; }

        // The thin open lines were found on the small copy
        var open = Open(small, s.How);
        foreach (var part in s.Own)
        {
            var b = small.Cut(part.Top, part.Top + part.High, part.Left, part.Left + part.Wide, s.Parts, part.Id);
            var own = Open(b, part.How);
            b.On.Each((i, y, x) => { var at = little.At(y + part.Top, x + part.Left); if (s.Parts[at] == part.Id) open[at] = own[i]; });
        }

        if (open.Max() <= .05f) return g;
        var soft = on.Up(little, open);
        for (var i = 0; i < g.Length; i++) g[i] *= 1 - soft[i];
        return g;
    }

    static float[] Open(Drawn a, How how)
    {
        var (without, with) = (Paint(a, how, a.Edges, false), Paint(a, how, a.Edges, true));
        for (var i = 0; i < with.Length; i++) with[i] = Math.Clamp(without[i] - with[i], 0, 1);
        return with;
    }

    /// <summary>Grain that came from the colours goes: holes and dots smaller than the dot of an i in the smallest line. What was drawn as a dot stays.</summary>
    static float[] Tidy(Drawn a, float[] g, bool raw)
    {
        var (on, k) = (a.On, Math.Max(6, (int)Math.Round(70 * (a.On.W / 1000.0) * (a.On.W / 1000.0))));
        var full = raw ? a.A : a.Clean.Map;
        int[] Count(int[] p, int n) { var c = new int[n]; foreach (var i in p) c[i]++; return c; }

        // Each step gives back what it took before the next one begins: these maps are the largest there are
        using (on.Pool.Mark())
        {
            bool[] white = on.Over(g, .5f);
            var ((q, n), (r, drawn)) = (on.Parts(white), on.Parts(on.Over(full, .5f)));
            var (size, was, core, thick) = (Count(q, n), Count(r, drawn), on.Core(white), new bool[n]);
            for (var i = 0; i < q.Length; i++) if (core[i]) thick[q[i]] = true;
            var (dot, rest) = (on.Marks(), on.Marks());
            for (var i = 0; i < q.Length; i++) { dot[i] = q[i] > 0 && (size[q[i]] < k || !thick[q[i]]) && was[r[i]] >= k * 3; rest[i] = white[i] && !dot[i]; }
            (dot, rest) = (on.Grow(dot, 1), on.Grow(rest, 1));
            for (var i = 0; i < g.Length; i++) if (dot[i] && !rest[i]) g[i] = 0;
        }

        using (on.Pool.Mark())
        {
            var (q, n) = on.Parts(on.Over(g, .22f));
            var top = Tops(q, n, g);
            for (var i = 0; i < g.Length; i++) if (q[i] > 0 && top[q[i]] < .75f) g[i] = 0;
        }

        if (!raw) using (on.Pool.Mark()) Lonely(on, g, 1);
        using (on.Pool.Mark()) Holes();
        return g;

        void Holes()
        {
            var hole = on.Marks();
            for (var i = 0; i < g.Length; i++) hole[i] = full[i] > .9f && g[i] <= .5f;
            var (q, n) = on.Parts(hole);
            var size = Count(q, n);
            var (small, large) = (on.Marks(), on.Marks());
            for (var i = 0; i < q.Length; i++) if (hole[i]) (size[q[i]] < k ? small : large)[i] = true;
            (small, large) = (on.Grow(small, 1), on.Grow(large, 1));
            for (var i = 0; i < g.Length; i++) if (small[i] && full[i] > .5f && !large[i]) g[i] = full[i];
        }
    }

    // ── Lines ─────────────────────────────────────────────────────────────────────────────────

    /// <summary>Lines are looked for a little beyond the drawing too.</summary>
    internal const int Edge = 6;
    /// <summary>movo's dark, behind every name.</summary>
    internal static readonly float[] Dark = [.09f, .09f, .11f];
    /// <summary>White that is so solid, on movo's dark.</summary>
    static readonly Lab[] Whites = [.. Enumerable.Range(0, 4097).Select(i => i / 4096.0).Select(a => Lab.Of(a + Dark[0] * (1 - a), a + Dark[1] * (1 - a), a + Dark[2] * (1 - a)))];

    /// <summary>How strong the line is at every point of a white name, in lightness and colour.</summary>
    static float[] Lines(Grid on, float[] w)
    {
        var wide = on.Out(Edge);
        var (l, r, y) = (wide.Map(), wide.Map(), wide.Map());
        Array.Fill(l, Whites[0].L);
        Array.Fill(r, Whites[0].A);
        Array.Fill(y, Whites[0].B);
        on.Each((i, h, x) =>
        {
            var at = Math.Clamp(w[i], 0, 1) * 4096;
            var (k, to) = ((int)at, wide.At(h + Edge, x + Edge));
            var (a, b, t) = (Whites[k], Whites[Math.Min(k + 1, 4096)], at - (int)at);
            (l[to], r[to], y[to]) = (a.L + (b.L - a.L) * t, a.A + (b.A - a.A) * t, a.B + (b.B - a.B) * t);
        });
        return wide.Lines(l, r, y);
    }
}
