# Site files

movo knows a few sites by itself: nCore, Internet Archive, Torrents.csv, Knaben, BroadcasTheNet, and the feeds of EZTV and SubsPlease. It also speaks the two open standards, Newznab and Torznab. For any other site you can write a small text file that says how that site works: where it is, how it lets you in, and how to read its list of results. Then choose the file under **Indexers, Add, It isn't in the list, A site file**.

There are two kinds of site files, and you rarely need either. Most sites are already in the list you see when you add an indexer. That list comes from the public site files of the [Prowlarr project](https://github.com/Prowlarr/Indexers). movo downloads them from GitHub when it starts for the first time, looks for newer ones once a day, and reads them with its own code. It isn't connected to Prowlarr, and none of those files are part of movo. They have a format of their own, which isn't the one on this page. To go without that list, give movo's container the setting `SiteList=off`. An https address there takes the list from somewhere else, as an archive of the same shape. The files on this page are movo's own kind. You write one when a site isn't in the list.

A site file is only text. It can't run anything, and it may only talk to the one site it names. movo refuses a file that would send your password anywhere else.

Try the two shorter ways first. Both are under **It isn't in the list**:

- **By its address**: for Newznab and Torznab, and for torrent sites that say UNIT3D at the bottom of their pages. Those have a key for apps, under your profile, Settings, API keys.
- **With your account there**: for torrent sites that run NexusPHP, TBDev, XBTIT or Gazelle. movo sees by itself which one it is.

Only describe sites you may use this way, and share a file only when it holds nothing of your own. Your name, password, key or cookie never go into the file. movo asks for them when you add the site.

## An example

Tidepool doesn't exist. This is what its file would look like:

```yaml
site: Tidepool                       # what the site is called
address: https://tidepool.example
other-addresses: https://tidepool.test
kind: torrents
has: movies, series
language: English
joining: members only
lets-in: name and password

sign-in: enter                       # the page with the form
  form: form#enter
  name: who                          # the names of the fields in that form
  password: password
  code: digits                       # only if the site asks for six digits
  code-page: enter/code
  signed-in: a.leave                 # is on every page once you are in

search: browse?find={words}&shelf={kind}
  movies: films                      # what {kind} becomes
  series: shows

each-result: table.finds tbody tr
  name: td.name a
  link: td.dl a
  size: td.size
  sharing: td.people
  added: td.when

nothing-found: p.none
keep-sharing: ratio 1 or 5 days
searches-a-day: 400
wait: 1 second
```

## When the site runs a known program

Many torrent sites run the same few programs, and movo knows how some of those work. Then the file is three lines:

```yaml
site: Quay
address: https://quay.example
program: NexusPHP
```

`program` can be `NexusPHP`, `TBDev`, `XBTIT` or `Gazelle`. TBDev also stands for TBSource, U-232 and others that grew out of it. The name is usually at the bottom of the site's pages.

Everything else in this guide can stand in the same file, and what the file says counts more than what movo knows. So a site that only moved its search needs one more line, `search`. Write `lets-in: cookie` when the site shows letters in a picture where you sign in.

movo's own descriptions are in the folder `server/Movo.Indexers/Programs`, in the same format as this one. They have one more line, `known-by`: what a page of such a site always has. The one for Gazelle has `answers: gazelle` in place of `each-result`, because those sites answer a search in JSON of one fixed form. They go by where links lead and not by how a page looks, because most sites change the look. When a site changed more than that, movo says that it can't read the results.

## How it is written

One thing per line: a word, a colon, and what it is. Two spaces at the beginning mean that a line belongs to the one above it. A `#` begins a remark, at the start of a line or after two spaces. When movo can't use a file, it says which line and why.

## The site

| Line | What it is |
|---|---|
| `site` | Its name |
| `about` | What it is known for, in a few words. The list of sites shows them |
| `address` | Where it is, with https. Every other address in the file is on this one |
| `other-addresses` | Others of the same site, with commas between them. movo offers them when the first one is gone |
| `kind` | `torrents` or `usenet` |
| `has` | `movies`, `series`, or both |
| `language` | The English name of its main language |
| `joining` | `open to everyone`, `free account` or `members only` |
| `answers` | `gazelle` when the search gives back the JSON of that program. Leave the line out for pages |
| `browser-check` | `yes` when the site looks for a real browser before it lets anybody in. movo then asks for the cookie of somebody's own visit, or for a helper program |
| `keep-sharing` | What the site asks for: `ratio 1`, `5 days`, `72 hours`, or `ratio 1 or 5 days` |
| `searches-a-day` | How many it allows |
| `wait` | The pause between two visits, such as `2 seconds`. One second when you leave it out |

## Signing in

`lets-in` is one of these:

- `nothing`: everybody may search.
- `key`: put `{key}` where the site wants it, as in `search: find?q={words}&key={key}`.
- `cookie`: the person signs in with a browser and gives movo the cookie.
- `name and password`: movo fills in the site's own form. `sign-in` is the page it is on. `form` finds it when there are several. `name` and `password` are the names of the fields. Hidden fields go back the way they came.

If the site also wants six digits, `code` is the name of that field and `code-page` the page that asks, when it is a page of its own. movo asks for the digits when somebody signs in and never keeps them.

`signed-in` is something that is only there for people who are in. movo looks for it to know that a session is over. When you leave it out, movo takes a page with a password field as the sign that it is.

Many sites have a box that keeps you signed in. `stay` is its name, and movo ticks it.

`lasts` says how long a sign-in with a cookie usually holds, such as `30 days`. movo only shows it.

If the page wants to see a person, movo stops and says so. It never answers such a test. It knows the common ones. For one of the site's own, `person` finds it, such as `person: [name=letters]`.

Some sites don't want the password itself. Their page asks a question to which only somebody with the password knows the answer. `proof` is the address that gives the question, the way NexusPHP has it.

## Searching

`search` is the page with the results. movo fills in:

| Word | What it becomes |
|---|---|
| `{words}` | The title, and for series also the season or episode, as in `Slow Horses S02E03`. This or `{title}` has to be there |
| `{title}` `{part}` | The same in two pieces: `Slow Horses` and `S02E03` |
| `{kind}` | What stands under `movies` or `series` |
| `{season}` `{episode}` `{year}` | Numbers, or nothing |
| `{imdb}` | The number at IMDb, such as `tt5875444`, or nothing |
| `{key}` | The person's key |

If the site can also search by the number at IMDb, write that page under it: `by-imdb: find?number={imdb}`. movo asks there first.

If the site wants a form sent, write the fields under it: `send: find={words}&shelf={kind}`.

A site that speaks one of the open standards needs none of this. Write `speaks: newznab` or `speaks: torznab`, give it the address for apps, and leave out `search` and everything that follows.

## Reading the results

`each-result` finds one line of the list. The lines under it look inside that line. They are CSS selectors. An `@` at the end takes an attribute in place of the words: `td.when time@datetime`. For `link` and `page` that is `href` when you leave it out.

Two words help where a page has no good names for its parts:

- `under`: the column of a table whose heading holds something. `size: under a[href*="sort=5"]` is the cell below the heading with that link. `then` looks inside that cell: `added: under a[href*="sort=4"] then span@title`.
- `or`: another place to look when the first one is empty. `sharing: td.people or td.up`.

When a selector fits several places, `size` takes the first that reads like a size, and `added` the first that reads like a date.

| Line | What it is |
|---|---|
| `name` | The name of the release. It has to be there |
| `link` | The .torrent or .nzb, or a magnet link |
| `page` | The release's own page, when only that one has the file. Then `download-link:`, on a line of its own, finds the file there |
| `size` | `7.2 GiB`, `7,2 GB` or `734 003 200 bytes` |
| `sharing` | How many people share it |
| `added` | `3 days ago`, `yesterday`, or a date. For an unusual date add `date-format: dd.MM.yyyy HH:mm` |

`nothing-found` is what the site shows when it has nothing. With it, movo can tell "nothing there" from "the site has changed".
