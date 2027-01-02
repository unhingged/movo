# Release notes

What is new in each version of movo, the newest first. The same notes stand at https://github.com/unhingged/movo/releases.

To update, type this in the folder with your compose file. Your data stays, and movo makes a copy of it first.

```sh
docker compose pull && docker compose up -d
```

## 0.8.0

2 January 2027

### New
- On the TV, the large cards on Home can play a short scene now. Your server cuts it from your own films when nobody watches, so the cards come alive one after the other, a few minutes each.
- New films are ready in about half the time when movo has to copy them, and you can see how far it is. A small film no longer waits for a large one.
- If one line in your Compose file would make that copying unnecessary, movo tells you what to write and where, and how to choose the folders anew.
- The source code of movo's apps for iPhone, iPad, Apple TV and Android is in the repository now, in `apps/movo`, under the MIT licence.

### Fixed
- A title movo had only just heard of could be missing from search until the next day, for example when you looked for its Hungarian name. Now search finds it right away.
- A film that was just added could be missing from Home for a moment while movo was busy. Now it's there at once, or comes by itself a moment later.
- Some HDR films don't say in their file that they are HDR, and then Apple devices could refuse to play them. movo now looks at the picture itself.
- A film stays in its place under Downloads until it's in your library, and nothing jumps when it goes from downloading to copying.
- movo needs less memory for searching and for making the white names, and the names are ready sooner. They look exactly the same.

## 0.7.0

1 January 2027

### New
- The names of movies and series on their pictures are now white, so they're easier to read and fit together. movo draws them itself, in the background and never while somebody watches. The first time you open a title you may still see its name in colour, and the white one the next time. Names that would be hard to read in white keep their colours.
- Even sound is in the browser's player now: under Sound, choose Off, A little or A lot. Loud parts get quieter, voices get clearer. movo remembers it for you on this device.
- Small messages look the same everywhere: one glass pill at the bottom, and at the top only while a film plays. There are far fewer of them, because movo no longer tells you what the page already shows.
- When something goes wrong, movo says so right where you pressed. A button that copies says "Copied" itself.
- Undo stays for six seconds, waits while the mouse is on it, and tells you if it didn't work. Every change to subtitles can be taken back and done again for 30 days.
- Messages can be seen in full screen too.

### Fixed
- In Safari, a film could begin in its first language although you had chosen another one.

## 0.6.0

1 January 2027

### New
- The previews that play by themselves on a TV now have sound, a little quieter than the film. You can turn it off in the TV app's settings. movo also gives the ones it made before their sound, one after the other while nobody watches. That can take a few days in a large library.
- movo can make the sound of a film more even: voices come forward, and loud scenes and music go down. The server can do it from this version on. The button for it comes with the next version of the apps and the browser.
- Where movo turns surround sound into stereo, for example on a slow connection, voices are easier to understand. You don't have to turn anything on for that.

### Fixed
- While movo started after an update, nothing answered for about eight seconds. Now it says that it is starting until it is ready.
- The list of what you haven't seen yet came slowly the first time after a start.
- Films with MP3 or other sound of 44,100 samples a second could be silent on an Apple TV when you jumped far into them.

## 0.5.1

1 January 2027

### Fixed
- After an update, movo can be used right away. It no longer copies preview pictures, films it had prepared and other things it can make again, it answers from the first moment, and it says in its log what it is doing. Before, the first start could take many minutes, and nothing told you why.
- While movo was busy in the background, pages could fail after 15 seconds, and the apps then said that movo doesn't answer. Looking at something no longer waits for that.
- While movo wrote a large file, such as a backup or a film it filed, nothing else could be saved for up to 15 seconds. It writes them in small pieces now, and a backup that was missed waits until nobody uses movo.
- When something holds up the database, the log says what it was.
- On a slow or busy disk, movo now answers much faster when several people use it at once.
- A film starts sooner while movo is busy: everything in the background waits from the moment you press Watch.
- If your place in a film can't be saved at once, movo tries again.
- A short message at the edge of the screen no longer catches a press that was meant for the button below it.

### New
- The guide has steps for Windows that keep Docker from taking all of the computer's memory.

## 0.5.0

1 January 2027

### New
- A series with only a few of its episodes now counts as here, on its cover and in lists. Before, it took a whole season.
- movo reads more from each file: Dolby Atmos and the number of channels, subtitles for people who can't hear the sound, and a sound track that describes the picture.
- For movo's apps: trailers and extras, all similar titles, what a title warns about, a text about each person, a page for every row, and a row with what you have at home and haven't watched yet. The apps aren't out yet.

### Fixed
- A film no longer starts by itself with the sound track that describes the picture, unless you chose it last time or there is no other in that language.
- Pressing a title or the menu right after typing in the search or in the library could be taken back.
- Pressing "One more" or "One less" quickly, for how many films movo converts at once, could lose a press.
- A finished download that movo was just looking at could wait a few seconds longer than needed.
- The list of tags loads about a third faster in a library with ten thousand titles.

## 0.4.0

31 December 2026

### New
- Jumping in large films is much faster. movo reads MKV films itself now, and everything else that reads the disk waits while somebody waits for the film.
- The player in the browser has a new look.
- Episodes have sharper pictures.
- Pictures are smaller files that look the same, so pages load with less data. `Pictures__Smaller: "false"` turns it off.
- The cast has pictures.
- movo can make short silent clips of films, for the top of the home page in movo's apps. It makes them at a quiet hour and keeps at most 2 GB. `Play__GlimpseRoom: "0"` turns them off and deletes them.
- For movo's apps: an HDR film plays on an Apple TV whose television has no HDR, and movo doesn't convert it for that. The apps aren't out yet.

### Fixed
- "Small, 720p" sometimes still sent 1080p.
- Names of films as lettering are in English, like the rest of movo.
- After a jump, a tiny piece of the sound could be missing or come twice.

## 0.3.0

31 December 2026

### New
- Everybody can choose a picture for their profile, from twelve drawings. A picture belongs to one person at a time, and without one movo shows the letter of the name. Whoever joins gets one that is free, and can change it in their account.
- movo has a new icon.
- "Make room" shows every title on the full disk, the largest first, twelve at a time. Before, it stopped after the first twelve. It says what each one would free, or why it can't be deleted right now.
- Before "Make room" deletes something, it looks at the files again. When they have changed since the list was made, it deletes nothing of that title and says so.
- The server can say what takes the room on each disk, for movo's apps. The apps aren't out yet.

### Fixed
- With a large library, or on a disk that answers slowly, "Make room" took a long time to open.
- When the disk with the library is asleep or not connected, "Make room" says so.
- While you scrolled, parts of a page could glide away from where they belong.

## 0.2.1

30 December 2026

### Fixed
- Some films stayed on their first picture in the browser and didn't start, or only after half a minute and more. movo waited until it had found all of their subtitles, and in some files it has to read the whole film for that. Now the film starts, and the subtitles come while it plays.

Nothing else has changed since 0.2.0.

## 0.2.0

30 December 2026

### New
- movo plays films and series by itself, in the browser. Most go to the screen as they are. When a browser can't show one, movo converts it while you watch, with the processor or a graphics card.
- In the player: subtitles, sound, speed, picture quality, skipping the intro, the next episode. "Carry on watching" brings everybody back to where they stopped.
- The page of a film or a series has a wide picture, its trailer and scores. IMDb's scores need no key. Rotten Tomatoes and Metacritic need a free key from OMDb.
- movo gets subtitles from OpenSubtitles.com by itself and puts them next to the film. It needs a free account and a free key from there. The setup shows how, and it can be skipped.
- The first setup asks for every key, with numbered steps. Each one can be skipped and added later in Settings.
- Empty pages show what to do next, with the covers of the week.
- On a wide window, pages stand in the middle. Discover and Library use the full width.
- When a season is added to a request that still waits, whoever runs movo gets one new message in place of the old one.
- The server is ready for movo's apps for phones and TVs. The apps aren't out yet. For them, movo already makes small pictures of your films in the background, one film after the other, and uses at most 5 GB in its own folder. `Play__StripRoom: 0` in the compose file turns that off.

### Fixed
- Setting a new password for the owner with "movo new-password owner" while movo runs could lose what was saved at that moment. It happened in folders that Docker lends from a Mac. Update before you use that command.
- A damaged video file could make movo hang.
- The tags of a film disappeared from its page when movo may not write to its folder.
- A change could get lost when it happened right before a page was connected.
- Covers beside the sign-in could be missing for a moment once a day.

The image is larger than before, because ffmpeg and the drivers for graphics cards are in it now.

## 0.1.1

28 December 2026

### New
- Discover opens with a large featured section.
- The search finds a title in spite of typing mistakes, also by the people in it, and it works with the keyboard.
- "movo asks" puts everything movo isn't sure about on one page, one question at a time.
- Many more sites: movo reads the public site files of the Prowlarr project, at most once a day. They aren't part of movo. UNIT3D and Gazelle sites, BroadcasTheNet, Knaben, Torrents.csv, EZTV and SubsPlease are asked in movo's own way.
- An update carries your data over by itself, all of it or nothing, and makes a copy first.

### Fixed
- 0.1.0 skipped that copy because of a bug.
- The library no longer shows films whose files are gone.

## 0.1.0

27 December 2026

The first version of movo: the server, the web app and the Docker image.

### New
- People at home ask for a movie or a series.
- movo finds it, downloads it with qBittorrent or SABnzbd, and puts it in the right folder.
- It tells everybody when it can be watched in Jellyfin.
