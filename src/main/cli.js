// Command line flags. Parsing is pure so it can be tested; running is in index.js.
//   Start-up:  --preset <name>  --fullscreen  --kiosk  --hide-panel
//   Remote (sent to the running Bone):  --open-preset <name>  --space <number or name>
//              --url <tile number> <url>  --maximize <tile number, 0 restores>
//              --reload-all  --next-space  --prev-space  --quit
export const Cli = {}

// How many values each flag takes
Cli.flags = {
  '--preset': 1,
  '--open-preset': 1,
  '--space': 1,
  '--url': 2,
  '--maximize': 1,
  '--reload-all': 0,
  '--next-space': 0,
  '--prev-space': 0,
  '--quit': 0,
  '--fullscreen': 0,
  '--kiosk': 0,
  '--hide-panel': 0,
}

// Read flags from argv. Unknown arguments (the app path, Chromium switches) are skipped.
// Values can follow the flag or be joined with `=` (`--preset=news`).
Cli.parse = (argv) => {
  let result = { preset: ``, fullscreen: false, kiosk: false, hide_panel: false, actions: [] }
  let list = Array.isArray(argv) ? argv.map(String) : []

  for (let i = 0; i < list.length; i++) {
    let [flag, joined] = list[i].split(/=(.*)/s)
    let count = Cli.flags[flag]

    if (count === undefined) {
      continue
    }

    let values = joined === undefined ? list.slice(i + 1, i + 1 + count) : [joined]

    // A flag missing its values is skipped, and what follows it is read as flags again
    if (values.length < count || values.some((v) => v === `` || v.startsWith(`--`))) {
      continue
    }

    if (joined === undefined) {
      i += count
    }

    Cli.add(result, flag, values)
  }

  return result
}

// Put one parsed flag into the result
Cli.add = (result, flag, values) => {
  if (flag === `--preset` || flag === `--open-preset`) {
    result.preset = values[0]
    result.actions.push({ cmd: `open_preset`, name: values[0] })
  }
  else if (flag === `--space`) {
    result.actions.push({ cmd: `space`, value: values[0] })
  }
  else if (flag === `--url`) {
    let tile = parseInt(values[0])

    if (Number.isInteger(tile) && tile >= 1) {
      result.actions.push({ cmd: `url`, tile, url: values[1] })
    }
  }
  else if (flag === `--maximize`) {
    let tile = parseInt(values[0])

    if (Number.isInteger(tile) && tile >= 0) {
      result.actions.push({ cmd: `maximize`, tile })
    }
  }
  else if (flag === `--fullscreen` || flag === `--kiosk` || flag === `--hide-panel`) {
    result[flag.slice(2).replace(`-`, `_`)] = true
  }
  else {
    result.actions.push({ cmd: flag.slice(2).replace(/-/g, `_`) })
  }
}
