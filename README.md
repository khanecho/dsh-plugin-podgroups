# @khanecho/dsh-plugin-podgroups

A second sidebar that gives the sessions of one workspace named, coloured
groups, and opens over the chat from the right half of a workspace row. The
left half of that row keeps doing what it always did — expanding and collapsing
the session list — while the right half opens a panel of groups for the same
workspace. A session sent into a group leaves the normal workspace list, so a
long sidebar can be sorted by project instead of by date, and nothing is lost:
groups, membership, pins and notes are stored on the host, so every browser and
every GUI address shows the same picture.

## What you get

- Groups with a name and an optional colour; the colour is drawn as a line down
  the left edge of the card and along the sessions inside it.
- One level of subgroups per group: own name, colour, order, counter and
  sessions; a group's counter adds its own sessions and those of its subgroups.
- Sessions move in through a hover button on the row (fuzzy picker by group
  name) or by dragging the row onto a card; both the picker and the drop also
  accept `Favorites`.
- A grouped session disappears from the normal workspace list and comes back
  when it is removed from its group.
- Per-card sort order (`Last modified`, `Created`, `Name`) and a separate order
  for the cards themselves (`Manual`, `Last modified`, `Created`); in the two
  date modes dragging is dimmed so hand order and sorting cannot disagree.
- A `Favorites` card above every group, pinning to the top of any list, and a
  short note per session that collapses into plain text under the row.
- Session rows keep what the core shows — status dot, time counter, archive —
  plus `More actions`, the stock session menu collected from all plugins.
- A workspace switch list in the panel header (shown when there is more than
  one workspace) and a gear that opens the panel settings without leaving it.

## Install

```sh
dsh plugin --profile web add @khanecho/dsh-plugin-podgroups
# from source
git clone https://github.com/khanecho/dsh-plugin-podgroups.git
cd dsh-plugin-podgroups && dsh plugin --profile web add link:.
```

Restart the DSH process (host half) and reload the page (client half).

## Configuration

| Field | Default | What it does |
|---|---|---|
| `settings.sidebarOpacity` | `1` (100%) | Opacity of the second sidebar, 0.3–1 in 5% steps. Below 30% the text stops being readable, so that is the floor. |
| `directory` | `$DSH_HOME/plugin-data/podgroups` | Directory holding the state document `state.json`. |
| `maxBytes` | 4 MiB | Ceiling for one serialised state document; a larger save is refused instead of truncating. |

`sidebarOpacity` is edited in the UI — in the plugin card under Plugins, or
from the gear in the panel header, which renders the same settings page.

## How it works

- `lib/client.js` — browser half: the second sidebar, the split click on a
  workspace row, group and subgroup cards, drag and drop, favorites, notes, the
  workspace switch list and the settings page. It plugs into `shell.overlay`
  and into the session row slots of the sidebar.
- `lib/index.js` — host half: the state routes `GET /podgroups/state` and
  `POST /podgroups/save`, and the composition config.
- `lib/store.js` — durable state document with a compare-and-set revision: a
  stale `rev` gets `409` with the current document so the client can merge, and
  a file that is not a podgroups document is set aside as `state.json.bak`.
- `lib/route-guard.js` — admission wrapper, so a plugin route answers only a
  client that the core's own routes would answer.
- `cordis.patch.yml` — bundle patch that inserts the plugin line into the
  profile composition.

## Tests

```sh
npm test
npm run check
```

## Documentation

[`docs/manual.md`](docs/manual.md) — full manual.

## License

MIT — see [LICENSE](LICENSE).
