using System.Globalization;
using System.Text;
using Movo.Fakes;

namespace Movo.Tests;

public class AccentTests
{
    [Theory]
    [InlineData("Shōgun", "Shogun")]
    [InlineData("Amélie", "Amelie")]
    [InlineData("Őrült, dilis, szerelem", "Orult, dilis, szerelem")]
    [InlineData("Árvíztűrő", "Arvizturo")]
    public void Accents_come_off_and_go_back(string name, string plain)
    {
        var apart = name.Normalize(NormalizationForm.FormD);
        Assert.Equal(plain, string.Concat(apart.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) is not UnicodeCategory.NonSpacingMark)));
        Assert.Equal(name, apart.Normalize(NormalizationForm.FormC));
    }

    [Fact]
    public async Task Numbers_and_dates_are_the_same_everywhere()
    {
        await using var app = await TestApp.Start([]);
        Assert.Equal("1234.5 12/27/2026", await Task.Run(() => $"{1234.5} {new DateOnly(2026, 12, 27)}"));
        Assert.Equal(CultureInfo.InvariantCulture, CultureInfo.CurrentCulture);
    }
}
