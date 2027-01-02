# movo

People at home ask for a movie or a series. movo finds it, downloads it, puts it in the right folder and tells everybody when it can be watched. It is one program, it runs at home, and it is free and open source.

**This is an early version, for trying out.** Its web app and server are finished and tested. The apps for iPhone, iPad, Apple TV, Android and Android TV are in [apps/movo](apps/movo), but in no store yet. Nobody has run movo for a long time. An update keeps your data, and movo makes a copy of it first.

## Try it on Windows

This starts movo with qBittorrent, SABnzbd and Jellyfin, each as a program of its own. You need a free key from the movie database TMDB too. The setup shows you where to get it.

**1. Get Docker.** Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), open it and wait until it says that it runs.

**2. Make a folder for your films**, such as `D:\Films`, with two folders in it: `Movies` and `Series`.

**3. Make a folder for movo**, such as `movo-server`. Open it, type `cmd` in the address bar at the top and press Enter. In the window that opens, type this. It saves [this file](install/docker/windows.yaml) as `compose.yaml`.

```sh
curl -L -o compose.yaml https://raw.githubusercontent.com/unhingged/movo/main/install/docker/windows.yaml
```

**4. Put in your own folder.** Type `notepad compose.yaml`. Near the top is `"D:/Films:/media"`. Write your folder in place of `D:/Films`, with `/` and not `\`. `:/media` stays. Save it.

**5. Start it.** The first time takes a few minutes.

```sh
docker compose up -d
```

**6. Set up the other programs**, as in steps 3 to 5 of [Everything in one go](#everything-in-one-go). You can leave this out at first and only look around.

**7. Open movo** at `http://localhost:6686` and press **Get started**. It asks for a code from its window. This shows it, in the last line:

```sh
docker logs movo
```

To stop everything, type `docker compose down`. Your settings stay. `docker compose down -v` deletes them too, but never your films.

### Leave Windows enough memory

Do this once when movo stays on a Windows computer with 16 GB of memory. Docker runs inside WSL 2, a small Linux within Windows, and that keeps the files it has just read in memory, until little is left for Windows, for movo and for everything else. These steps set a limit. They are only for Docker with WSL 2: in Docker Desktop's settings, under General, **Use the WSL 2 based engine** is on.

**1. Open the file with the limit.** Open the Command Prompt and type this. If Notepad asks whether it should make a new file, say yes.

```sh
notepad "%UserProfile%\.wslconfig"
```

**2. Write these two lines into it and save it.** If the file has a line `[wsl2]` already, only write the second line below that one.

```ini
[wsl2]
memory=6GB
```

**3. Close Docker Desktop.** Click its whale next to the clock with the right button and choose **Quit Docker Desktop**. Everything that runs in Docker stops for a moment now, also what belongs to other programs.

**4. Stop WSL**, because it only reads the file when it starts. This also closes every other Linux window that you have open.

```sh
wsl --shutdown
```

**5. Wait ten seconds and open Docker Desktop again.** movo and the programs from its file start by themselves. If another one doesn't, start it as you did before.

**6. See that it worked.** This shows a little less than 6 GB. If it shows more, look whether the file is really called `.wslconfig`, without `.txt` at the end.

```sh
docker info | findstr Memory
```

Microsoft describes the file [on its own page](https://learn.microsoft.com/windows/wsl/wsl-config#wslconfig). On newer computers you also find **WSL Settings** in the Start menu, and Microsoft recommends to change the memory there.

## Put movo on a computer that stays on

One computer at home runs movo. Everyone else opens it in a browser or on the phone. It needs an Intel, AMD or ARM processor and Docker, a free program that runs other programs, each in its own box.

You also need a free key from the movie database TMDB. The setup shows you where to get it. A free key from OMDb is optional. It adds the scores from Rotten Tomatoes and Metacritic. For subtitles, movo asks for a free account and a free key from OpenSubtitles, and that is optional too.

**1. Get Docker.** On a Mac or on Windows, install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and open it. In its settings, under General, turn on **Start Docker Desktop when you sign in to your computer**. Otherwise movo is gone after a restart. On Linux, follow [Docker's own page](https://docs.docker.com/engine/install/) for your system.

**2. See that it is there.** Open a terminal: on a Mac the program Terminal, on Windows the Command Prompt. Type this. The answer starts with `Docker Compose version`.

```sh
docker compose version
```

**3. Make a folder** for movo, such as `movo-server`. Save this in it as `compose.yaml`.

```yaml
services:
  movo:
    image: ghcr.io/unhingged/movo:latest
    container_name: movo
    ports:
      - "6686:6686"
    volumes:
      - ./movo:/config
      - /mnt/storage:/media
    user: "1000:1000"
    restart: unless-stopped
    extra_hosts:
      - "host.docker.internal:host-gateway"
```

**4. Write your own folder in place of `/mnt/storage`**: the one with your movies, series and downloads. `:/media` stays. Nothing else has to change on a Mac or on Windows.

| Your computer | The line looks like this |
| --- | --- |
| Mac | `- /Volumes/Films:/media` |
| Windows | `- D:/Films:/media`, and better `- movo:/config` as in [the file for Windows](install/docker/windows.yaml) |
| Linux | `- /mnt/films:/media` |

On Linux, type `id -u` and `id -g` too. When they don't both say 1000, write your two numbers into the line `user`.

**5. Go to your new folder in the terminal.** Type `cd` and a space, drag the folder into the window and press Enter. On Windows it's easier: open the folder, type `cmd` in the address bar at the top and press Enter.

**6. Start it.** Type these two lines.

```sh
mkdir movo
docker compose up -d
```

**7. Open it.** On that computer go to `http://localhost:6686` and press **Get started**. On another one, use the computer's address in place of localhost.

**8. Type the code.** movo asks for the code from its window, so nobody else can take your new movo. This shows it, in the last line.

```sh
docker logs movo
```

**9. Follow the setup.** **Add a folder** opens your own folder. movo calls it `media`. It is empty, although you have films in it? Then the path in the compose file has a typing mistake: Docker makes a folder it doesn't find, and says nothing. Put it right and type `docker compose up -d` again.

**Finish the setup before you open movo to the internet.** A new movo belongs to whoever makes the first account.

### What each line does

| Line | What it does |
| --- | --- |
| `image` | The program itself, always the newest version. Write a number in place of latest to stay on one. |
| `container_name` | The name Docker shows, and the one that commands use. |
| `ports` | Where people reach it: port 6686 on this computer. |
| `./movo:/config` | movo's own data: accounts, requests and settings. This is the folder to back up. |
| `/mnt/storage:/media` | Your movies, series and downloads, in one line. With two separate lines Docker keeps them apart, and then every new movie has to be copied. You have several lines already? Write one for the folder above them, and every path stays as it is: `/mnt/storage/Movies:/media/Movies` and `/mnt/storage/downloads:/media/downloads` become this one. |
| `user` | Who owns the files movo writes. Use your own user's numbers, so you can still open them. |
| `restart` | Starts again after a restart or a power cut. |
| `extra_hosts` | Lets movo find programs that run on this computer outside Docker. Only Linux needs this line. |

## Everything in one go

movo decides what to get, gets it and plays it. qBittorrent and SABnzbd do the downloading. You don't have them yet? [install/docker/bundle.yaml](install/docker/bundle.yaml), or on Windows [install/docker/windows.yaml](install/docker/windows.yaml), starts movo with qBittorrent for torrents and SABnzbd for Usenet. Jellyfin comes along too, but you don't need it: it is for homes that like its apps. They stay separate programs, each with its own page. Delete the ones you don't want from the file.

**1. Save it as `compose.yaml`** in your folder, in place of the short one. Your own folder and your numbers stand at the top, once for all of them. In your own folder, make two folders: `Movies` and `Series`.

**2. Start it**, in the same folder as above.

```sh
mkdir movo qbittorrent sabnzbd jellyfin
docker compose up -d
```

If `movo` is there already, `mkdir` says so and makes the others.

**3. Open qBittorrent**, at `http://localhost:8080`. The name is `admin`. The password is in this answer, and it is only good until the next start.

```sh
docker logs qbittorrent
```

Open Tools, Options.

- Downloads: far down on the page is **Default Save Path**. Write `/media/downloads` there.
- WebUI: write a password of your own under **Authentication**.
- Press Save, at the very bottom.

**4. Open SABnzbd**, at `http://localhost:8085`. Its first pages ask for the data from your Usenet provider. Go through them to the end, because its settings only open after that. Then open `http://localhost:8085/config/folders/`.

- **Temporary Download Folder**: `/media/downloads/unfinished`
- **Completed Download Folder**: `/media/downloads`
- Press Save Changes.

**5. Open Jellyfin, if you kept it**, at `http://localhost:8096`. Its first pages ask for a name, a password and your libraries. Press **Add Media Library** twice.

- Content type Movies, with the folder `/media/Movies`
- Content type Shows, with the folder `/media/Series`

**6. Open movo**, at `http://localhost:6686`, and go through the setup as above, with the same two folders. When it asks for a program, press **Look on this network**. Then it asks for this.

- qBittorrent: the name `admin` and your password
- SABnzbd: the **API Key** from `http://localhost:8085/config/general/`
- Jellyfin, if you kept it: the name and password you chose there

movo doesn't find one of them? Then type its address. Inside Docker the programs reach each other by their names.

| Program | Its address in movo |
| --- | --- |
| qBittorrent | `http://qbittorrent:8080` |
| SABnzbd | `http://sabnzbd:8080` |
| Jellyfin | `http://jellyfin:8096` |

SABnzbd makes no image of its own. Its website names the one from linuxserver.io, and this is that one.

## When something is wrong

| What you see | What to do |
| --- | --- |
| `docker: command not found`, or `Cannot connect to the Docker daemon` | Docker isn't there, or it isn't running. On a Mac or on Windows, open Docker Desktop and wait until it says that it runs. |
| `unknown command: docker compose`, or `'compose' is not a docker command` | This Docker is old or has a part missing. Take the one from Docker's own page in step 1. |
| `permission denied while trying to connect to the Docker daemon` | Linux only: put `sudo` in front of the command. Or type `sudo usermod -aG docker $USER` once, sign out and in again, and do without. |
| `Mounts denied` and `is not shared from the host` | Docker may not see this folder. Either `/mnt/storage` is still in the file, or your folder is missing in Docker Desktop's settings, under File sharing. |
| A program of the bundle doesn't start, or says that it may not write | On Linux: its folder was left out in `mkdir`, or your two numbers at the top aren't yours. Type `sudo chown -R 1000:1000` and the folder's name, with your own numbers. |
| `error while creating mount source path` | Your own folder isn't there. Look for a typing mistake in its path. |
| `port is already allocated`, or `address already in use` | Something else uses 6686. Choose a free number and change the first one in the line, such as `"6687:6686"`. Then type `docker compose up -d` again. |
| `movo can't save anything yet` | `mkdir movo` was left out, and on Linux the folder belongs to root now. The page shows the command that puts it right. |
| Windows gets slow, or movo does, after some hours or days | Docker has taken most of the memory. [Give it a limit](#leave-windows-enough-memory). |
| `could not select device driver "nvidia"` | The lines for an NVIDIA card are in your compose file, and Docker can't reach one. Go through [the steps](#films-that-a-screen-cant-show-as-they-are) again, or take the lines out. movo runs without them. |
| `error gathering device information while adding custom device "/dev/dri"` | The lines for an Intel or AMD card are in your compose file, and there is none. Take them out. movo runs without them. |
| movo doesn't find a program that runs on the same Linux computer | The program only listens to itself. Set its address to 0.0.0.0 in its own settings. A firewall may also be in between. |

## Your own time zone

Docker's clock runs on UTC. If movo should mean your hours when it says "tonight", add these two lines under `restart`, with your own time zone.

```yaml
    environment:
      TZ: Europe/London
```

## Films that a screen can't show as they are

movo plays films by itself too. Most go to the screen as they are. When a screen can't show one, or when the connection is too slow, movo makes a picture that fits while somebody watches. The program for it, ffmpeg, is in the image already.

The computer's processor can do that, and nothing has to be set up. On a fast computer, one film in full HD keeps less than one core busy, and one in 4K with HDR about two. The second is too much for a small computer. A graphics card does it with far less work. **It is optional, and movo runs the same without one.** How many films may be converted at once is in movo's settings.

**Nobody has tried movo in Docker with a real graphics card yet.** What is below follows what Docker and NVIDIA write. movo tries the card before it uses it. When that fails, the processor does the work.

| Your computer | Can movo use its card? |
| --- | --- |
| Windows with NVIDIA | Yes, see below |
| Windows with Intel or AMD | No. Docker Desktop only lends NVIDIA's cards |
| Linux with NVIDIA, Intel or AMD | Yes, see below |
| Mac | No. Docker can't reach it |

### NVIDIA on Windows

**1. Get the newest driver** from [NVIDIA](https://www.nvidia.com/drivers), as for a game, and restart the computer. Nothing has to be installed inside WSL.

**2. Update WSL**, the part of Windows that Docker runs in. Open the Command Prompt and type:

```sh
wsl --update
```

**3. Look at Docker Desktop.** In its settings, under General, **Use the WSL 2 based engine** has to be on.

**4. See that Docker reaches the card.** This shows a table with its name:

```sh
docker run --rm --gpus all ubuntu nvidia-smi
```

**5. Add these lines to your compose file**, under `restart: unless-stopped` of movo, exactly this far to the right. In the file for Windows they are there already: take away the `#` in front of each.

```yaml
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: 1
              capabilities: [gpu]
```

**6. Start movo again:**

```sh
docker compose up -d
```

**7. See that it works.** Play a film and choose a smaller picture, so that movo has something to convert. Then type `docker logs movo` and look for the line that begins with `Films are converted by`. With `nvenc` the card does it. With `the processor` it doesn't.

### NVIDIA on Linux

**1. See that the driver is there.** Type `nvidia-smi`. It shows a table with the card's name.

**2. Install the NVIDIA Container Toolkit**, as [NVIDIA's page](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html) says for your system.

**3. Tell Docker about it:**

```sh
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

**4. Go on with steps 4 to 7** for Windows above. They are the same.

### Intel or AMD on Linux

This is for a computer whose processor is from Intel or AMD too, not for ARM.

**1. See that the card is there.** The answer has a line that ends with `renderD128`:

```sh
ls -l /dev/dri
```

**2. Ask for its group.** The answer is a number, such as 993:

```sh
stat -c %g /dev/dri/renderD128
```

**3. Add these lines to your compose file**, under `restart: unless-stopped` of movo, with your own number in place of 993:

```yaml
    devices:
      - /dev/dri:/dev/dri
    group_add:
      - "993"
```

**4. Start movo again** with `docker compose up -d`, and look into its log as in step 7 above. `qsv` and `vaapi` both mean that the card does it.

### More to choose

None of these is needed. They go under `environment`, as in [Your own time zone](#your-own-time-zone).

| Line | What it does |
| --- | --- |
| `Play__Folder: /parts` | Where movo keeps the parts of a film while somebody watches it. Without it, that is in movo's own folder. The folder needs a line under `volumes` too. movo makes `movo-parts` in it, and empties only that one. |
| `Play__Room: "5000000000"` | How large that may get, in bytes. Without it 10 GB, and never more than a quarter of what is free. |
| `Play__StripRoom: "2000000000"` | How large the small pictures may get that people see while they look for a place in a film, in bytes. Without it 5 GB, enough for 350 films in 4K or 700 in 1080p. With `"0"` movo makes none. |
| `Play__GlimpseRoom: "500000000"` | How large the short pieces of film may get that run at the top of Home on a TV, in bytes. movo makes them itself from your films while nobody watches: 20 seconds with their sound, about 5 MB each. Without it 2 GB, enough for 400 to 500 titles. When it is full, those go that nobody saw for the longest time. With `"0"` movo makes none, deletes those it has at the next start, and the picture stays. |
| `Play__Ffmpeg: /tools/ffmpeg` and `Play__Ffprobe: /tools/ffprobe` | Another ffmpeg in place of the one in the image. |
| `Play__ReadsFilms: "false"` | ffmpeg reads every film by itself. Without it, movo reads MKV films and gives ffmpeg only what it needs, so that a jump to another place takes a moment also on a slow disk or a network drive. Where movo can't read a film, ffmpeg does it by itself anyway. |
| `Pictures__Smaller: "false"` | movo keeps covers and other pictures exactly as they come from TMDB. Without it, it makes them smaller while nobody watches, so that they need about half the space and arrive faster, and fetches sharper pictures of the episodes somebody looks at. It also draws the names of films and series in white, so that they can be read on every picture. Older apps and browsers get the ones from TMDB. |
| `Pictures__MegaBytes: "500"` | How much room the pictures may take, in megabytes. Without it 1000. When it is full, those go that nobody looked at for the longest time. |

## Where it looks for films

You add the sites you use under **Indexers**. movo knows some by itself, such as the Internet Archive with films that are free to share, and it takes any address for Newznab or Torznab with its key.

For the others it gets the [public site files of the Prowlarr project](https://github.com/Prowlarr/Indexers), at most once a day and as one whole list, so nobody learns which sites you use. They aren't part of movo, and movo isn't connected to that project. Thank you to everybody who keeps them up to date. movo has read every one of these files, but nobody has tried every site, so some won't work. To do without the list, add `SiteList: "off"` under `environment` in your compose file.

What you type for a site is kept encrypted on your computer and goes only to that site. Please keep to the rules of each site, and to the law where you live.

## Update

movo doesn't tell you about new versions by itself yet. The [release notes](CHANGELOG.md) say what is new in each version, and the [list of versions](https://github.com/unhingged/movo/releases) shows whether there is a new one. To get it, type this in the folder with your compose file. Your data stays, and movo makes a copy of it first:

```sh
docker compose pull && docker compose up -d
```

To go back, write the older number in place of `latest`, such as `movo:0.1.1`, and run `docker compose up -d`. movo then takes its data from before the update again. What was new since then is kept in the folder `movo/after`.

## A new password for the owner

Type this on the computer that runs movo.

```sh
docker exec movo movo new-password owner
```

It shows a link and a code. Both work once, for 30 minutes.

## From outside

movo itself doesn't open anything to the internet. Two ways are safe, and the Server page explains both, under From outside: Tailscale, or a domain of your own with a proxy in front.

[install/docker/proxy](install/docker/proxy) is a compose file with movo and Caddy, ready to use.

With a proxy of your own, movo has to know its address, because it believes nobody else about who is calling. Add this line under `restart`, with the address that movo sees the proxy come from:

```yaml
    command: ["--proxy", "192.168.1.5"]
```

The proxy has to say who is calling, that they used https, and which address they typed. movo's apps check that address before they send a sign-in. Caddy does all of that by itself. nginx needs to be told:

```nginx
location / {
	proxy_pass http://localhost:6686;
	proxy_http_version 1.1;
	proxy_set_header Host $host;
	proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
	proxy_set_header X-Forwarded-Proto $scheme;
	proxy_set_header Upgrade $http_upgrade;
	proxy_set_header Connection "upgrade";
}
```

While somebody watches a film, its address has a key in it, and whoever has that key can watch it too, until the film ends. movo never writes it down. A proxy may keep a list of every address people open. nginx does, unless you add the line `access_log off;` to the block above. Caddy doesn't, unless you tell it to.

## Work on it

[install/README.md](install/README.md) how it is installed, started, updated and released. [server/README.md](server/README.md) and [web/README.md](web/README.md) the two halves. [prototype](prototype) what movo has to look like and do: open `prototype/try.html` in a browser. [docs/tests.md](docs/tests.md) every test, how to run it, and what GitHub does before a version is published.

To build the image yourself, in this folder:

```sh
docker build -f install/docker/Dockerfile -t ghcr.io/unhingged/movo:latest .
```

## Licence

movo is free software under the [GNU Affero General Public License 3.0](LICENSE): use it, change it and share it. Whoever passes on a changed movo, or lets others use one over a network, gives them its source code too. The apps in [apps/movo](apps/movo) are under the [MIT licence](apps/movo/LICENSE).

Not ours, with licences of their own: the typeface Mona Sans (SIL Open Font License), the icons from Lucide (ISC), and the episode lists in the prototype from TVmaze (CC BY-SA 4.0). movo uses the TMDB API but is not endorsed or certified by TMDB.
