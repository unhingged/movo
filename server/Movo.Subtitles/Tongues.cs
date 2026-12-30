using System.Text;
using Movo.Contracts;

namespace Movo.Subtitles;

/// <summary>
/// One language movo finds subtitles in. Code is what stands in the name of a file. Asks are the codes the service has for it, Words what else a file name may call it, Page the alphabet that
/// files had before UTF-8, Letters those beyond a to z, and Common a few short words that give it away.
/// </summary>
sealed record Tongue(string Code, string Name, string[] Asks, string[] Words, int Page, string Letters, string[] Common)
{
    public SubtitleLanguage View => new(Code, Name);
}

static class Tongues
{
    public static readonly IReadOnlyList<Tongue> All = Read("""
        ar|Arabic|ar|ara|1256||
        bg|Bulgarian|bg|bul|1251|абвгдежзийклмнопрстуфхцчшщъьюя|
        zh|Chinese|zh-cn zh-tw|chi zho cmn yue cn|936||
        hr|Croatian|hr|hrv|1250|čćđšž|je i da se na ne što sam nije za ali kako ovo bio smo
        cs|Czech|cs|cze ces|1250|áčďéěíňóřšťúůýž|je to se na že co jsem ne tak ale jak jsi když nebo jsme
        da|Danish|da|dan|1252|æøåéö|det er jeg du ikke en at og har vi ham hvad mig kan skal
        nl|Dutch|nl|dut nld|1252|éëïóöüèáíúê|het een ik je niet dat en wat van zijn ben maar voor naar hebben
        en|English|en|eng|1252|éèêëïöüáíóúñçàâôûî|the you and that what is it this not are for have your was with
        fi|Finnish|fi|fin|1252|äöåšž|se on ei ja minä että mitä sinä hän ole olen niin mutta kun nyt
        fr|French|fr|fre fra|1252|àâæçéèêëîïôœùûüÿ|je vous que pas est et les une pour dans qui des nous avec mais
        de|German|de|ger deu|1252|äöüßéèàáêñ|ich nicht das ist und sie du wir der ein was mit haben auf aber
        el|Greek|el|gre ell|1253|αβγδεζηθικλμνξοπρστυφχψωςάέήίόύώϊϋΐΰ|
        he|Hebrew|he|heb|1255||
        hi|Hindi|hi|hin|0||
        hu|Hungarian|hu|hun magyar|1250|áéíóöőúüű|hogy nem egy az és meg mit vagy de csak már ezt van volt itt
        it|Italian|it|ita|1252|àèéìíîòóùú|che non di il un per sono cosa con mi ho questo della ma come
        ja|Japanese|ja|jpn|932||
        ko|Korean|ko|kor|949||
        no|Norwegian|no|nor nob nno nb nn|1252|æøåéòóôäö|det er jeg du ikke og har vi hva meg kan skal til deg noe
        pl|Polish|pl|pol|1250|ąćęłńóśźż|nie to się jest na co że tak jak mnie ale jestem czy ma już
        pt|Portuguese|pt-br pt-pt|por pb pob|1252|áâãàçéêíóôõúü|não que você um uma para isso está com ele mas por eu muito bem
        ro|Romanian|ro|rum ron|1250|ăâîșțşţ|nu este sunt am ce și că la pe mai cu asta dar bine pentru
        ru|Russian|ru|rus|1251|абвгдеёжзийклмнопрстуфхцчшщъыьэюя|
        sr|Serbian|sr|srp|1250|čćđšžабвгдђежзијклљмнњопрстћуфхцчџш|je da se na ne sam šta nije za ali kako ovo bio smo treba
        sk|Slovak|sk|slo slk|1250|áäčďéíĺľňóôŕšťúýž|je to sa na že čo som nie tak ale ako si keď alebo sme
        sl|Slovenian|sl|slv|1250|čšžćđ|je in da se na ne kaj sem ni za pa kako bi smo tega
        es|Spanish|es|spa|1252|áéíñóúü¿¡|que no de el la un es por qué los una con para está pero
        sv|Swedish|sv|swe|1252|åäöéü|det är jag du inte och har vi vad mig kan ska till dig den
        ta|Tamil|ta|tam|0||
        te|Telugu|te|tel|0||
        th|Thai|th|tha|874||
        tr|Turkish|tr|tur|1254|çğıöşüâîûİ|bir bu ne ben ve için sen değil var evet hayır çok daha gibi o
        uk|Ukrainian|uk|ukr|1251|абвгґдеєжзиіїйклмнопрстуфхцчшщьюя|
        vi|Vietnamese|vi|vie|1258||
        """);

    static readonly Dictionary<string, Tongue> ByWord = All.SelectMany(t => t.Words.Append(t.Code).Append(t.Name).Concat(t.Asks).Select(w => (w, t))).DistinctBy(x => x.w, StringComparer.OrdinalIgnoreCase).ToDictionary(x => x.w, x => x.t, StringComparer.OrdinalIgnoreCase);

    static Tongue[] Read(string rows) => [.. rows.Split('\n').Select(r => r.Split('|')).Select(r => new Tongue(r[0], r[1], r[2].Split(' '), r[3].Split(' '), int.Parse(r[4]), r[5], r[6].Split(' ', StringSplitOptions.RemoveEmptyEntries)))];

    /// <summary>A code, a name, or a word in the name of a file. "pt-BR" gives Portuguese.</summary>
    public static Tongue? Of(string? word) => word is null ? null : ByWord.GetValueOrDefault(word) ?? ByWord.GetValueOrDefault(word.Split('-')[0]);

    public static Tongue Need(string code) => All.FirstOrDefault(t => t.Code == code) ?? throw Problem.Missing("movo doesn't know this language.");

    /// <summary>What a text is written in. Null when it says too little.</summary>
    public static Tongue? Guess(IEnumerable<string> lines)
    {
        var text = string.Join('\n', lines.Take(400));
        int Count(char from, char to) => text.Count(c => c >= from && c <= to);
        var letters = Math.Max(1, text.Count(char.IsLetter));
        bool Mostly(char from, char to) => Count(from, to) * 3 > letters;
        bool Has(string any) => text.IndexOfAny(any.ToCharArray()) >= 0;
        if (Mostly('\u3040', '\u30ff')) return Need("ja");
        if (Mostly('\uac00', '\ud7af')) return Need("ko");
        if (Mostly('\u4e00', '\u9fff')) return Need(Count('\u3040', '\u30ff') * 20 > letters ? "ja" : "zh");
        if (Mostly('\u0400', '\u04ff')) return Need(Has("ієї") ? "uk" : Has("јљњћ") ? "sr" : Has("ыэ") ? "ru" : "bg");
        foreach (var (from, to, code) in new[] { ('\u0370', '\u03ff', "el"), ('\u0590', '\u05ff', "he"), ('\u0600', '\u06ff', "ar"), ('\u0900', '\u097f', "hi"), ('\u0b80', '\u0bff', "ta"), ('\u0c00', '\u0c7f', "te"), ('\u0e00', '\u0e7f', "th") })
            if (Mostly(from, to)) return Need(code);

        var words = text.ToLowerInvariant().Split([.. " \n\r\t.,!?-:;\"'()[]…"], StringSplitOptions.RemoveEmptyEntries).CountBy(w => w).ToDictionary();
        var best = All.Where(t => t.Common.Length > 0).Select(t => (Tongue: t, Points: t.Common.Sum(w => words.GetValueOrDefault(w)) + t.Letters.Count(l => words.Count > 0 && text.Contains(l)) / 2.0)).OrderByDescending(x => x.Points).ToList();
        return best[0].Points >= 4 && best[0].Points > best[1].Points ? best[0].Tongue : null;
    }
}

/// <summary>
/// Letters. The service says its files are UTF-8, and still many were read with the wrong alphabet by somebody before: Hungarian ő and ű then stand there as õ and û. In a language that doesn't
/// have those letters it is safe to put them right.
/// </summary>
static class Alphabet
{
    static readonly UTF8Encoding Strict = new(false, true);
    static readonly Encoding Western;

    static Alphabet()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Western = Page(1252)!;
    }

    static Encoding? Page(int page) => page == 0 ? null : Encoding.GetEncoding(page, new EncoderExceptionFallback(), new DecoderReplacementFallback("\ufffd"));

    /// <summary>Bytes as text. Tongue is null when nobody said which language it is: then the alphabet is taken with which it reads like one.</summary>
    public static string Read(byte[] bytes, Tongue? tongue)
    {
        if (bytes is [0xEF, 0xBB, 0xBF, ..]) return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        if (bytes is [0xFF, 0xFE, ..]) return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
        if (bytes is [0xFE, 0xFF, ..]) return Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2);
        try { return Strict.GetString(bytes); }
        catch (DecoderFallbackException) { }

        if (tongue is not null && Page(tongue.Page) is { } own) return own.GetString(bytes);
        foreach (var page in new[] { 1250, 1252, 1251, 1253, 1254 })
            if (Page(page)!.GetString(bytes) is var text && Tongues.Guess(text.Split('\n')) is { } guess && guess.Page == page && Wrong(text, guess) * 200 <= text.Length) return text;
        return Page(1250)!.GetString(bytes);
    }

    /// <summary>How many letters don't exist in this language. A foreign name brings one or two.</summary>
    static int Wrong(string text, Tongue tongue) => tongue.Letters.Length == 0 ? text.Count(c => c == '\ufffd') : text.Count(c => c == '\ufffd' || IsWrong(c, tongue));

    static bool IsWrong(char c, Tongue tongue) => c > 0x7f && (char.IsLetter(c) || c is '¿' or '¡') && !tongue.Letters.Contains(char.ToLowerInvariant(c)) && !tongue.Letters.Contains(c);

    /// <summary>The text with the letters put right, how many that were, and how many can't be read any more.</summary>
    public static (string Text, int Fixed, int Lost) Repair(string text, Tongue? tongue)
    {
        var (put, done) = (new StringBuilder(text.Length), 0);
        for (var i = 0; i < text.Length;)
        {
            if (text[i] <= 0x7f) { put.Append(text[i++]); continue; }
            var end = i;
            while (end < text.Length && text[end] > 0x7f) end++;
            var run = text[i..end];
            // UTF-8 that somebody took for the western or the central alphabet: Ã¡ for á
            if (run.Length > 1 && Twice(run) is { } once) { put.Append(once); done += once.Length; }
            else foreach (var c in run)
                if (tongue is { Letters.Length: > 0, Page: not (0 or 1252) } && IsWrong(c, tongue) && Other(c, tongue) is { } right) { put.Append(right); done++; }
                else put.Append(c);
            i = end;
        }

        return (put.ToString(), done, text.Count(c => c == '\ufffd'));
    }

    static string? Twice(string run)
    {
        foreach (var page in new[] { Western, Page(1250)! })
            try { return Strict.GetString([.. run.Select(c => c < 0x100 && c >= 0x80 && c < 0xa0 ? (byte)c : page.GetBytes([c])[0])]) is var once && once.Length < run.Length ? once : null; }
            catch (Exception e) when (e is EncoderFallbackException or DecoderFallbackException) { }
        return null;
    }

    /// <summary>The letter that the same byte is in the language's own alphabet.</summary>
    static char? Other(char c, Tongue tongue)
    {
        try { return Page(tongue.Page)!.GetString(Western.GetBytes([c]))[0] is var own && own != c && tongue.Letters.Contains(char.ToLowerInvariant(own)) ? own : null; }
        catch (EncoderFallbackException) { return null; }
    }
}
