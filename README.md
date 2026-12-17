<p align="center">
  <img src="assets/icon.png" width="128" alt="Bone">
</p>

<h1 align="center">Bone</h1>

<p align="center">
  <b>Live web pages, tiled in one window.</b><br>
  Built for dashboards and always-on displays, light enough to browse with every day.
</p>

<p align="center">
  <img src="screenshots/main.webp" alt="Bone showing a map, a weather report and a Wikipedia article side by side">
</p>

Bone is a single frameless window that tiles several live web pages. Put a map, the
weather, a status page and a camera feed on one screen, save the arrangement, and leave
it running: Bone reloads what crashes, retries what fails, and comes back after a reboot
exactly as it was. A script, a cron job or your home automation can tell it what to show.

## Features

**Tiling**
- 16 built-in layouts, plus a layout creator for anything else, up to 12 tiles
- Drag the gaps to resize, double-click a gap to even it out, swap tiles around
- Maximize a tile to fill its space for a while, then bring the layout back

**Spaces and presets**
- Several spaces (workspaces), each with its own layout and pages
- Save a space as a preset, open presets on start in a set order, and let them save
  their changes back on their own
- Export presets to a file and import them on another computer
- The last session comes back after a restart

**A real browser in every tile**
- Back, forward and a history per tile, find in page, zoom per tile
- URL suggestions and a searchable list of recent pages
- Downloads with progress, remembered folders and Save As

**Made for displays**
- Crashed tiles reload, failed pages are retried with growing pauses, and everything
  reloads when the network comes back
- Auto-refresh, mute and custom CSS per tile, so you can hide a site's header or
  cookie banner and keep only what matters
- Pin a tile to a part of its page: after every load and refresh it scrolls back to a
  saved position or to an element, so a dashboard keeps showing the one chart you want
- Dark mode per tile for pages that have none
- A separate login per tile, to show the same site with two accounts
- Show presets at set times of day, on chosen days
- Rotate through spaces like a slideshow, unload spaces in the background to save memory,
  keep the screen awake
- Kiosk and fullscreen modes, and remote control from the command line
- A control center page with live previews of the tiles, and an HTTP API, to switch
  spaces and change what tiles show from a phone, another computer or a script

**Safe on untrusted pages**
- Every tile is sandboxed with no access to your system
- Pages get no permissions (camera, location, notifications…) unless you allow them
  per site
- Ads and trackers are blocked with Ghostery's filter lists

## Screenshots

<table>
  <tr>
    <td><img src="screenshots/menu.webp" alt="The menu with 16 layouts"><br><sub>The menu: layouts, presets, settings</sub></td>
    <td><img src="screenshots/suggest.webp" alt="URL suggestions with the other tiles dimmed"><br><sub>Suggestions from history while typing</sub></td>
  </tr>
  <tr>
    <td><img src="screenshots/tile_options.webp" alt="Tile options with custom CSS"><br><sub>Tile options: refresh, mute, login, custom CSS</sub></td>
    <td><img src="screenshots/settings.webp" alt="The settings"><br><sub>Settings, with ad blocking and display options</sub></td>
  </tr>
  <tr>
    <td><img src="screenshots/creator.webp" alt="The layout creator"><br><sub>The layout creator</sub></td>
    <td><img src="screenshots/reading.webp" alt="A second space with two articles"><br><sub>A second space, one click away in the panel</sub></td>
  </tr>
</table>

## Install

| Where | How |
|---|---|
| Nix / NixOS | `nix run github:Merkoba/Bone`, or add the flake's `packages.default` to your system |
| Linux | The AppImage or the `.deb` from the releases |
| Windows, macOS | The installer from the releases (not signed yet, so the system warns on first start) |
| From source | `npm ci` then `npm start`; on NixOS, `./run.sh` |

## Using Bone

Everything is in the thin panel at the top. Most items do something on click, something
else on middle click, and the wheel works on them too:

| Item | Click | Middle click | Wheel |
|---|---|---|---|
| Menu | Layouts, layout creator, presets, settings, about, exit | About | |
| Tile number | Next tile | Swap tiles | Cycle tiles |
| Sliders | Tile options: auto-refresh, mute, dark mode, scroll pin, login, custom CSS | Maximize the tile, or restore | |
| Back arrow | History of this tile | Back | |
| Reload | Reload | Hard reload | |
| − / + | Zoom out / in | Reset zoom | |
| Speaker | Mute or unmute (shown while the tile is muted or playing sound) | | |
| Star | Recent pages | | |
| URL bar | | | Left half: tiles. Right half: spaces |
| Spaces | Switch. The current one opens its preset | Close | Cycle. Shift+wheel moves it |
| Caret | Space options | New space | |

<details>
<summary><b>Keyboard shortcuts</b> (Cmd instead of Ctrl on macOS)</summary>

| Keys | Action |
|---|---|
| F6, Ctrl+L | URL bar |
| Ctrl+F, F3, Shift+F3 | Find in page, next, previous |
| F5, Ctrl+R | Reload |
| Ctrl+F5, Ctrl+Shift+R | Hard reload |
| Alt+Left, Alt+Right | Back, forward |
| Ctrl+= , Ctrl+-, Ctrl+0 | Zoom in, out, reset |
| Ctrl+Tab, Ctrl+Shift+Tab | Next, previous tile |
| Ctrl+T, Ctrl+N | New space |
| Ctrl+PageDown, Ctrl+PageUp | Next, previous space |
| Ctrl+Enter | Recent pages |
| Ctrl+M | Mute the tile |
| F11 | Maximize the tile, or restore the layout (Ctrl+Tab then shows the next tile maximized) |
| Ctrl+Shift+H | Show or hide a hidden panel |
| F12, Shift+F12 | Developer tools for the tile, for Bone itself |
| Ctrl+Q | Quit (off in kiosk mode) |

Shortcuts can be changed in `settings.json`, for example
`"shortcuts": {"reload": ["F5", "Ctrl+Shift+F5"]}`.
</details>

Typing in the URL bar: an address with a scheme is used as it is, `localhost` and IP
addresses get http, one word with a dot gets https (local names like `nas.local` fall back
to http when https fails), and anything else is searched.

## Running a display

Set the display up once, save each space as a preset with autostart, and Bone opens the
same screen every time it starts. In Settings you can keep the screen awake, show the next
space every few seconds (it waits while someone uses Bone), and unload spaces that sit in
the background.

The **Schedule** in Settings shows presets at set times: for example the news from 07:00,
the work dashboards from 09:00 on weekdays only, and a clock from 22:00. From each time on,
its preset is shown (opened in a new space if no space shows it). When Bone starts, the
rule already in effect is shown at once; later changes wait while someone uses Bone.

Presets can be exported to a file and imported on another computer from the Presets list.
Imported presets never replace existing ones (a taken name gets a number) and do not
autostart until you turn it on.

Only one Bone runs at a time. Starting it again with flags controls the one that runs:

```sh
bone --preset news          # start with only this preset
bone --kiosk                # fullscreen, panel hidden, Ctrl+Q disabled
bone --fullscreen --hide-panel

bone --open-preset news     # show a preset (opens it if no space shows it)
bone --space 2              # show space 2, or a space by its preset name
bone --url 1 example.com    # load a page in tile 1 of the current space
bone --maximize 2           # let tile 2 fill the current space; 0 shows every tile again
bone --reload-all           # reload every tile
bone --next-space           # or --prev-space
bone --quit
```

## Remote control over the network

Turn on **Remote control** in Settings and Bone serves a control center page and a small
HTTP API. The page lists every space with a map of its layout showing live previews of its
tiles, marks the ones that are failing, and lets you show a space or a preset, reload or
maximize a tile, or load another page in it. It works on phones too.

It listens only on this computer (`localhost`) until you also allow other computers on the
network. Every API call needs the token shown in Settings; **Copy link** gives an address
that carries the token, so the page connects at once. **New token** shuts out every page
and script that has the old one. Anyone with the token can change what the display shows,
so keep it on a network you trust, or put it behind a VPN or a reverse proxy with HTTPS.

Scripts send the token as a header. Commands are POSTs with a JSON body; `space` is a
number from 1 or a preset name, and the current space is used when it is left out.
Numbers change when spaces are closed or moved, so a tool that keeps state can use the
`id` of each space and tile from the status instead (`space_id`, `tile_id`):

```sh
TOKEN=...   # from Settings
BONE=http://display.local:7457

curl -H "Authorization: Bearer $TOKEN" $BONE/api/status
curl -H "Authorization: Bearer $TOKEN" -d '{"space": "departures"}' $BONE/api/space
curl -H "Authorization: Bearer $TOKEN" -d '{"name": "news"}' $BONE/api/preset
curl -H "Authorization: Bearer $TOKEN" -d '{"tile": 2, "url": "example.com"}' $BONE/api/url
curl -H "Authorization: Bearer $TOKEN" -d '{"space": 3, "tile": 1}' $BONE/api/reload
curl -H "Authorization: Bearer $TOKEN" -d '{"tile": 2}' $BONE/api/maximize   # {} restores the layout
curl -H "Authorization: Bearer $TOKEN" -X POST $BONE/api/next-space   # or prev-space, reload-all
curl -H "Authorization: Bearer $TOKEN" "$BONE/api/screenshot?tile=1&width=640&format=jpeg" -o tile1.jpg
```

| Route | Body | Does |
|---|---|---|
| `GET /api/status` | | Spaces, tiles (id, address, title, failing, failed, unloaded…), presets |
| `POST /api/space` | `space` or `space_id` | Show a space |
| `POST /api/preset` | `name` | Show a preset, opening it if no space shows it |
| `POST /api/url` | `tile` and `space`, or `tile_id`; `url` | Load an address or a search in a tile |
| `POST /api/reload` | `tile` and `space`, or `tile_id` | Reload a tile |
| `POST /api/maximize` | `tile` and `space`, or `tile_id`; with no tile, `space` or `space_id` | Let a tile fill its space, or show every tile again |
| `POST /api/next-space`, `prev-space`, `reload-all` | | As the command line flags |
| `GET /api/screenshot` | Query: `tile` and `space`, or `tile_id`; `width`, `format` (`png` or `jpeg`) | A picture of a tile. A hidden tile gives its last picture; one never shown answers 404 |

Answers are JSON with `ok`, and `error` when something was refused (screenshots answer
with the picture itself).

## Settings and privacy

Bone keeps its files in the user data folder (`~/.config/Bone` on Linux): `settings.json`,
`presets.json`, `history.json`, `session.json`, and `adblock.bin`, the cached filter lists.

Bone itself only goes online to download the ad blocking lists from Ghostery, once a week,
and to show the favicons of the sites you visit. No accounts, no telemetry. It listens for
connections only when you turn on remote control.

## Development

```sh
./run.sh                    # run from source (NixOS)
nix develop -c npm test     # unit tests
nix build                   # the Nix package
```

- The code is plain JavaScript with no build step: `src/main` is the Electron main process,
  `src/ui` the panel and popups, `src/preload` the bridge between them, and `src/remote`
  the control center page that remote control serves.
- Installers come from electron-builder: `npm run dist:linux`, `dist:win`, `dist:mac`.
  On NixOS, build the Linux ones in `nix develop .#packaging`. The GitHub workflow
  builds all three platforms when a `v*` tag is pushed.
- After changing dependencies, update `npmDepsHash` in `flake.nix` with
  `nix run nixpkgs#prefetch-npm-deps package-lock.json`.

## License

Bone is dual-licensed:

- **[GNU AGPL v3](LICENSE)**: free to use, change and share. If you distribute Bone,
  or let people use a changed version over a network, you must offer the complete source
  of your version under the same license.
- **[Commercial license](COMMERCIAL.md)**: for uses the AGPL does not fit, such as
  shipping Bone in a closed product or device.

Copyright © 2019-2026 Merkoba. See [NOTICE](NOTICE).
