# `@khanecho/dsh-plugin-podgroups`

The second "workspace groups" sidebar (podgroups), which opens **over** the
chat, and the split of the workspace-row click into two halves.

Map: [AGENTS.md](../AGENTS.md). Sources:
[`@khanecho/dsh-plugin-podgroups`](..), short description —
[README](../README.md).

---

## 1. Why, and what exactly the customer asks for

Today a click on a workspace row only expands or collapses the session list.
What is wanted:

- split the click area into two halves: **left** — the stock behaviour,
  **right** — the second sidebar;
- the second sidebar does **not share space** with the chat window, it is
  drawn over it;
- in it — the group list of this workspace; at the top a create-group button:
  a name and an optional colour; the colour is a border line joining the group
  and the sessions inside it;
- groups are dragged by grabbing their left corner;
- in the normal list, hovering a session reveals a new button: it opens the
  group list of this workspace with a fuzzy filter by name, and sending
  happens by clicking the group name;
- a sent session **disappears** from the normal workspace view;
- the order inside a group is chosen by its own selector: by modification
  date, by creation date or by name;
- a session can be pinned (pin) — it always sits at the top of its list;
- the `fav` star moves a session into a separate `Favorites` group that
  stands above every workspace group: `Favorites → sessions`, below it
  `group → sessions`.
- from the podgroups of one workspace you can go to the podgroups of another:
  a click on the workspace title in the panel header opens a list of
  workspaces, and a click on a row of that list switches the panel; every
  workspace has its own state.
- the plugin settings open not only from the card in Plugins but from the
  panel itself: the gear next to the close cross expands a popover with the
  same settings — you do not have to leave the panel for Plugins.

Update 2026-11-09 (every change follows the customer's remarks):

- **subgroups move.** A subgroup card used to have no grip, and there was
  nothing to reorder them with. Now a subgroup has a grip of its own (8×16),
  and reordering happens inside its group (`beginSubDrag` → `moveSubgroupIn`);
- **a single way into the colour palette.** The circle in the card head and
  the droplet button in the action strip opened the same palette — "two
  buttons responsible for the same thing". The `DropletGlyph` droplet is gone
  together with the button; the circle changes the colour and it is also what
  shows it. The same for subgroups.
- **the subgroup grip is easier to grab.** The visible dots are still 8×16
  (the customer liked the height), but the hit target is wider: an invisible
  `::before` pulls it 9px left and 9px right. On the left that is the empty
  margin of the card (+9), on the right the first 4px are the gap to the
  colour circle, and after that the overlay goes **under** the circle:
  `.pod-group-head .pod-dot` is raised with `z-index:1`, so the 16px circle
  stays its own, and the palette opens on a click anywhere on the circle.
- **groups and subgroups collapse.** A double click on the name started
  renaming — although the pencil in the action strip does exactly the same
  ("the double-click function on the name was duplicating"). The double click
  is removed, a click on the title now collapses and expands the card; the
  state is kept in the host document (the `collapsed` map), not in page
  memory, and survives a reload and an origin change. Renaming — the pencil
  only.
- **the title stays selectable.** Double and triple clicks no longer select a
  word and a paragraph (only the second and subsequent `mousedown` events are
  suppressed), while hold-and-drag still selects and copies the title — and a
  mouse drag does not collapse the card: a click with a non-empty selection
  is not counted as a click. `user-select:none` would be simpler, but it
  would take the copying away.

Update 2026-12-04 (follows the customer's remarks):

- **a session in a group now has a time counter.** It was missing, although
  the normal sidebar has one on every row — now the scale and the thresholds
  are taken from the core one-to-one (`3min`, `5h`, `8d`), and the label
  updates itself once a minute;
- **the session now has a status.** The dot by the row shows the same as the
  core row: work in progress (a spinner), waiting for a human (yellow:
  approval, plan, question), "finished, but not opened" (green); empty — the
  session is idle;
- **the order of the groups themselves.** There was an order inside a group,
  but the cards themselves could only be moved by hand. The selector in the
  strip above the list adds `Manual` (the default), `Last modified` and
  `Created` — like the workspace order in the core; in the date modes the
  grip dims, so that manual reordering and sorting do not argue;
- **archive and "more" right in the card.** A group row had neither an
  archive button nor an actions menu — you had to look for the same session
  in the normal sidebar. Now archive/unarchive work from there too, and
  `More actions` opens the **stock** session menu: the items are collected by
  all plugins (pin, rename, fork, copy ID, "open in", move, archive), and the
  panel does not close when an item is chosen.

State lives on the **host** — in the document
`$DSH_HOME/plugin-data/podgroups/state.json`; only a cache is left in the
browser. That way the plugin stopped losing groups when the origin or the
browser changed (`localStorage` is bound to an origin), see §5d. In the `web`
profile — a `link:` spec.

## 2. Three footholds in the core (verified on 0.2.1-rc.2)

| what | what we lean on |
|---|---|
| workspace row | `[data-row-key="workspace:<workspaceId>"]`, `role="treeitem"` inside `[role="tree"]`; `workspace:<id>` is the id of a real workspace, the service Ungrouped bucket has the key `workspace:` (empty), and for it the right half does nothing |
| the button strip of a session row | an entry of the list slot `sidebar.workspaces.session.row.action` (Archive 100 and Pin 200 live there too; ours — 250) |
| "above everything" | the `shell.overlay` entry — a frame layer `position:absolute; inset:0` above all columns; the layer itself is click-through, entries give themselves pointer-events back |

Data is read through services: `workspaces.list` (`items[].sessionIds`,
`title`, `path`) and `sessions.list` (`byId[].title`, `blank`, `updatedAt`).
Navigation — `ctx.get('uiWorkspace').openSession(sessionId)` (that is how
`hidden-agent` opens a chat as well).

## 3. Splitting the click: capture on `document`

A workspace row is an ordinary `div` with a React `onClick` (expanding). Our
handler is installed on `document` in the **capture** phase: it is called
before React's root delegation, so `preventDefault()` + `stopPropagation()`
keep a right-half click from reaching the core.

The rules without which this would break the stock interface:

- clicks on `button`, `a`, `input`, `textarea`, `select`, `[role="menu"]`,
  `[role="menuitem"]` and on our own UI `[data-pod-ui]` are **not**
  intercepted: otherwise the workspace menu and the "new session" button
  would stop working (they sit on the right);
- the half is computed from `getBoundingClientRect()` of the row:
  `clientX <= left + width/2` — left, anything further right — right;
- the empty Ungrouped key is ignored: the bucket has no groups of its own.

A hint about the split — an `::after` pseudo-element with a dashed line down
the middle of the row: `pointer-events:none`, it appears only while the row is
hovered. It covers nothing and takes no part in the click.

## 4. The second sidebar: geometry

The panel is `position:absolute; top:0; bottom:0` inside `shell.overlay`, its
`left` equal to the right edge of the first sidebar: it is measured through
`document.querySelector('[class*="sidebarCol"]')` (the class suffix is stable,
the prefix is hashed) and updated by a `ResizeObserver` — otherwise the panel
would "come unstuck" during the collapse animation. Width — 336px,
`max-width:42vw`.

The centre column does not change geometry: on a live measurement with the
panel open `centerCol` is still `x=280, width=1425` — the panel simply lies on
top.

Closing: a repeated click on the right half of the same row (toggle), the
close cross, `Esc` and a click outside the panel. A click on a **workspace
row** on `pointerdown` does not close the panel — the click interception
decides (otherwise the toggle would close and immediately reopen the panel on
one and the same click).

## 4a. The workspace list in the header

The panel shows the podgroups of **one** workspace. The header used to be a
caption (`.pod-head-title`, 14px/600), and there was no way from it to another
workspace: only to close the panel and open someone else's row in the sidebar.

Now the workspace title is a `.pod-ws-switch` button with a chevron:
`aria-haspopup="listbox"`, `aria-expanded="false|true"`, `title` —
`Switch workspace`. The button deliberately has no `aria-label` of its own: the
accessible name stays the workspace title, and the role of a button is
announced anyway.

The list is a separate `WorkspaceSwitchList` component (pure markup, the state
lives in the panel):

- `role="listbox"` with the label `Workspaces` and a header row; a list row is
  a `button role="option"`, the open one has `aria-selected="true"` and
  `aria-current="true"`;
- on the left a 10×10 check slot (`pod-ws-check`): the open row has a glyph in
  it, the others are empty — every row has the slot, so the names do not
  shift;
- on the right `pod-ws-count` — the number of groups in the podgroups of that
  workspace (`font-variant-numeric: tabular-nums`); it shows where what is set
  up without opening the panel;
- the name comes from the snapshot: `title`, `default-workspace` →
  `Default workspace`; the rows go in sidebar order, that is `workspaceItems`
  as is.

The list data is computed by the pure
`workspaceChoices(snapshot, state, workspaceId, t)` →
`[{id, title, groups, current}]`. The source is the **live**
`workspaces.list`, not the keys of `state.workspaces`: an entry of a deleted
workspace may still lie in `localStorage`, but a row in the list would lead to
a panel with "This workspace no longer exists." For a workspace without an
entry in the state `groups` is zero, not `undefined`.

Switching — `overlayStore.set({ workspaceId: id })`, that is only the id of
the open panel changes: the groups, favorites, pins and notes of each
workspace live in its own entry `state.workspaces[<workspaceId>]`. A click on
the **current** row only closes the list — no switch.

`OverlayEntry` gives the panel `key: state.workspaceId`, so on a switch the
component mounts anew: an open group form, the rename field and the note field
do not travel into someone else's workspace. (The same trick guards against an
id collision, should one ever happen.)

Closing the list:

- a click past the list (but inside the panel) — `pointerdown` on `document`,
  the boundary is `switchWrapRef` (the `.pod-ws-wrap` wrapper around the
  button and the list);
- `Esc` — in the **capture** phase with `stopPropagation`. `useEscapeToClose`
  listens on bubble on `document`; without the stop the first `Esc` would
  close the whole panel instead of the list;
- a repeated click on the title — `toggleSwitch`.

`useOutsideToClose` does not get in the list's way: it ignores everything
inside `[data-pod-ui]`, and the list is marked with that attribute.

Geometry: the list is `position:absolute; top:calc(100% + 5px); left:0;
right:0` inside `.pod-ws-wrap{position:relative}`, its width — the header's. A
portal (like the one of the "to group" popover) is not needed: the panel is an
overlay itself, the list cannot get outside the window, and
`max-height:min(320px,50vh)` keeps it within the screen. For the list to lie
above `.pod-list`, `.pod-head` gained `position:relative` and `z-index:2`.

If the system has **one** workspace, there is no button: the title stays a
caption. There is nowhere to switch to, and a one-row list is false
interactivity.

## 4b. The gear in the header: settings without leaving the panel

The only setting of the plugin — the panel opacity — lived only in the
`plugins.row.config` card (Plugins → `podgroups` → Configure). From the panel
that took two steps: close it, go to Plugins, find the row. Now in the panel
header, to the left of the close cross, there is a `.pod-iconbtn` gear:
`aria-haspopup="dialog"`, `aria-expanded="false|true"`, `title` and
`aria-label` — `Panel settings`, the glyph — its own `GearGlyph` (16×16, a
toothed outline with a hole; we do not take `ui-primitives` icons: the core
renames the size variants, and an `undefined` in an element position drops the
whole slot entry).

**One screen, two entries.** The popover (`PanelSettingsMenu`) does not repeat
the settings, it renders the same `SettingsPage` component that the plugin card
returns: the shell is different (the card's is drawn by the plugin manager,
here — the title and frame of the popup), the content is one. That is why the
slider, the hint, the `Reset` button and the range cannot drift apart between
the entries.

Why not "open the real plugin page": the plugin manager exposes the
cross-plugin service `pluginNavigation.openBundle(pkgName)`, but it leads to
the page of the **package**, where you still have to press Configure on the
row — that is the same two-step path, only starting elsewhere. The service is
optional, the panel is an overlay, and leaving for another panel closes it.
Therefore a second entry to the same component is cheaper and more honest.

The workspace list (§4a) and the settings are neighbours in one header: only
one is open at a time, `toggleSwitch` closes the settings, `toggleSettings`
closes the list.

Closing — the shared hook `useSheetDismiss(wrapRef, open, setOpen)` (the
workspace list lives by it too): `pointerdown` and `keydown` on `document` in
the **capture** phase, exit through `wrapRef.current.contains(target)`,
`Escape` is suppressed with `stopPropagation`. `useEscapeToClose` listens on
bubble — without the stop the first `Esc` would close the whole panel instead
of the popover. Verified live: `Esc` closed only the popover, the panel
stayed.

Geometry: `.pod-set-wrap{position:relative}` around the button and the popover
itself inside `.pod-head-actions`;
`.pod-set-pop{position:absolute; top:calc(100% + 5px); right:0; width:272px;
z-index:8}` — the right edge of the popover matches the right edge of the
gear, and the whole of it stays inside the panel (336px), so no portal is
needed. The background — the menu token `--dsw-specific-menu`
(`rgba(15,20,21,.95)`, like the workspace list), the shadow as of a menu.
Width 272px: the slider, the `Sidebar opacity` label and the number do not fit
on one line, so in the popover `.pod-set-row{flex-wrap:wrap}`, the slider
moves to a line of its own (`order:3; width:100%`), and the number is pushed
right (`margin-left:auto`). The same `SettingsPage` rules in the card are not
touched — they are under the `.pod-set-pop` selector.

`data-pod-ui` on the popover is mandatory: without it `useOutsideToClose`
would close the whole panel on the very first click inside the settings.

## 5. Groups: data and look

```json
{
  "v": 1,
  "workspaces": {
    "<workspaceId>": {
      "groups": [{ "id": "pg-…", "name": "Release", "color": "#57b26a", "createdAt": 1750000000000, "touchedAt": 1750000000000 }],
      "assignments": { "<sessionId>": "pg-…" },
      "favorites": ["<sessionId>"],
      "pinned": { "pg-…": ["<sessionId>"], "favorites": ["<sessionId>"] },
      "notes": { "<sessionId>": "note text" }
    }
  },
  "settings": { "sidebarOpacity": 1 },
  "seen": { "<sessionId>": 1750000000000 },
  "sorts": { "<workspaceId>\u0000<groupId|favorites>": "name" },
  "groupSorts": { "<workspaceId>": "created" },
  "collapsed": { "<workspaceId>\u0000<nodeId|favorites>": true }
}
```

- `groups` — an array; the order of the array is the order of the cards
  (dragging changes it), and there is deliberately no separate `order`: one
  truth, nothing to desynchronise.
- `children` — the subgroups of a group, an array of the same shape (`id`,
  `name`, `color`). Nesting is exactly one level: a subgroup has no `children`
  of its own, the panel does not render them and the state does not read them.
  The order of subgroups is the array order too: their reordering is their own
  (a grip in the subgroup head, `moveSubgroupIn`), but only INSIDE the parent
  — `groupId` is a mandatory argument for it, not a search across all groups.
- `color` — `#rrggbb` or `null` ("no colour" — no line is drawn). The colour
  is per group and per subgroup: a subgroup does not inherit the colour of its
  parent, otherwise its line could not be told from the line of the group.
- `createdAt`/`touchedAt` — optional node dates (`epoch ms`): when the group
  was created and when the card itself was last changed (name, colour,
  membership). They are written only when positive — groups set up before the
  fields existed have none, and the "by creation"/"by change" order estimates
  the dates from the sessions of the node (see §5e). Zeros are not written: an
  empty key in the document is noise.
- `assignments` — session → **node**: a group id or a subgroup id; a session
  lives in no more than one node. The id space is shared across the whole
  entry, so a subgroup id cannot match any group (normalisation drops such
  duplicates).
- On read the state is **normalised**: broken groups, duplicate ids, colours
  out of format and references to deleted groups are dropped, so an old key
  after a schema change does not break the panel.
- `pruneMoved`: if a session has moved to another workspace, its assignment is
  removed on the first refresh of `workspaces.list` — otherwise it would stay
  invisible forever: the groups live in the old workspace, and the row is
  hidden. Together with the assignment its pins and its favorite star are
  removed.
- `favorites` — the list of favorite sessions of the workspace. This is a
  **separate place**, not a flag: a session lives either in favorites, or in a
  group, or in the normal list. Both operations clear the opposite one
  (`setFavoriteIn` removes `assignments`, `assignToGroup` removes from
  `favorites`), and normalisation drops a session that ended up in two places
  at once.
- `pinned` — a "key → session ids" map, where the key is a node id (a group or
  a subgroup) or `favorites`. A pin belongs to a node: `assignToGroup`/
  `setFavoriteIn` remove the id from all lists, deleting a node
  (`removeNodeIn`) takes its key away entirely — for a group together with the
  keys of its subgroups. Otherwise a session moved to another group would stay
  hanging at the top of someone else's list.
- `notes` — session notes: `sessionId → text`. The key is the session, not the
  node: a note belongs to the session, so it survives a group rename, a change
  of its colour, a reorder and a move of the session to another group. The
  text is stored without leading and trailing spaces, empty means no note;
  internal line breaks are kept. Only a note of an **assigned** session counts
  as live: normalisation drops records for sessions outside groups, and
  `clearAssignment`, `setFavoriteIn` (the star removes the assignment) and
  `removeNodeIn` clean them up together with the assignment — otherwise the
  store would accumulate text that has nowhere to be shown and no way to be
  deleted.
- `groupSorts` — the order of the cards THEMSELVES per workspace: `manual`
  (the default, no key), `updated`, `created`. A separate map rather than a
  field of the workspace entry: the entry is rebuilt by every operation, and a
  field in it would get lost the same way notes and collapsedness got lost. An
  entry of someone else's (deleted) workspace is dropped by normalisation — it
  has no addressee.
- `sorts` — the order of each node (a group, a subgroup, favorites) in a
  separate map, the key `<workspaceId>\u0000<nodeId>`. The map lives in the state
  as a whole, not in the workspace entry: the entry is rebuilt by every
  operation, and a field in it would get lost at the very first rename.
  Values — `updated` (the default), `created`, `name`; garbage and references
  to unknown groups are dropped by normalisation. The order is a property of
  the **node**: switching it in one group does not reshuffle the others, and a
  subgroup keeps its own independently of the parent.
- `seen` — a register of "when the session first appeared in the list": the
  only source of the creation date (see §8, pitfall 10). Only sessions that
  appeared while the page was open are written; for old ones the estimate
  remains `updatedAt`.
- `collapsed` — which nodes (groups, subgroups and favorites) are collapsed,
  the same key `<workspaceId>\u0000<nodeId>`, the value — `true` (an expanded node
  has no key; `false` and garbage are dropped by normalisation). A top-level
  map rather than a flag in the node, for the same reason as `sorts`
  (pitfall 13): the node is rebuilt by normalisation and by snapshot merging
  (`mergeNodes`), and a flag would get lost on every tab merge. Collapsedness
  may not exist at all — the panel reads it as "expanded" (`isCollapsed`), so
  an old document opens without a migration. Deleting a node removes its key
  together with the `sorts` key (`withoutNodeKeys`), merging snapshots merges
  the maps (`mergeMaps`: the own choice wins, a foreign key is added) —
  otherwise after a reload one browser would collapse a node and another would
  not. The price is the same as that of the "lose nothing" rule: a card
  expanded in one tab may end up collapsed again if another tab still holds
  its key.

Group card: a line on the left `border-left:3px solid var(--pod-color)` (with
`null` — the ordinary border of the theme). Sessions are rendered **inside**
the card, so the line runs along the group and its sessions — that is the
"border line joining the group and its sessions".

The left grip — 10×20px at the left edge of the card, `cursor:grab`.
Dragging uses pointer events, not HTML5 DnD: `pointerdown` on the grip,
`pointermove`/`pointerup` on `document` (capture), the insertion position is
computed from the midpoints of the cards, the insertion line is a `::before`
on the card at the boundary. The drop point is recomputed from `moveGroupIn`,
so "drop onto itself" is a no-op. For the keyboard — up/down arrows on the
grip.

A subgroup has the same gesture with its own grip (`pod-grip-sub`, 8×16):
`beginSubDrag` computes the midpoints only of `[data-pod-subgroup]` inside the
parent card, so reordering goes through `moveSubgroupIn` — inside the group
and only there. The insertion line is a separate attribute `data-sub-drop`
(groups have `data-drop`): the two reorderings do not see each other, and
"drop onto itself" is a no-op there too. The keyboard — the same arrows on
the grip of the subgroup.

The visible dots of the subgroup grip are narrow (8px), and it is easy to miss
them, which is why **the hit target is wider than the dots themselves**:
`pod-grip-sub::before` is an invisible overlay `left:-9px; right:-9px`, so a
strip of ≈26×16 (9 + 8 + 9) is really grabbed. On the left it is all in the
empty margin of the card. On the right 4px are the gap to the colour circle,
and the remaining 5px lie over its left edge: there the circle has priority
(`.pod-group-head .pod-dot{position:relative;z-index:1}`), so the colour opens
on a click anywhere on the circle, not only on its right part. The overlay is
part of the same element, so `pointerdown` arrives on the grip itself
(`event.currentTarget`), and `beginSubDrag` needed no change; hovering the
empty strip highlights the dots as well (`:hover` → `opacity: 1`).

**The card collapses on a click on the title.** The name in the head is a
button (`role="button"`, `aria-expanded`): a click, and also Enter/Space from
the keyboard, hides the body of the card — sessions, subgroups and
`+ Subgroup`; the head stays whole (grip, colour circle, name with a chevron,
order, counter, actions). For a subgroup only its sessions are hidden. The
body is not rendered at all rather than hidden with CSS: neither rows nor drop
targets remain in the DOM. The chevron to the left of the name is an indicator
(`aria-hidden`, turned on a collapsed card), not a second button: there is one
click target. The state is the `collapsed` map in the host document (see
above), so collapsing survives a reload and an origin change. Collapsed cards
take part in reordering as usual: the midpoints are computed from their short
head.

**The name stays selectable text.** A button made of text has a double nature:
it is both pressed and copied. `user-select:none` would be a simple solution,
but it would take away the copying of the title, so exactly what makes a
double and a triple click is suppressed: the `mousedown` handler cancels the
default behaviour of the second and subsequent presses (`event.detail > 1`),
and the word/paragraph is not selected. The first `mousedown` is not cancelled
— which is why **hold-and-drag selects the title like ordinary text**. And if
a selection already exists at the moment of `click` (the person has just
dragged it with the mouse), the click does not toggle the card: otherwise one
gesture would both select and collapse. `hasTextSelection()` checks it
(`window.getSelection`, spaces do not count as a selection); the keyboard does
not go through the check — Enter/Space always toggle.

Creation: the `New group` button in the toolbar, the form — a name (Enter —
create) and a palette of 8 colours plus `No color`. The name is required, the
colour is not. Renaming — the pencil in the action strip (Enter — save, Esc —
cancel); a double click on the name is gone: a click on it is collapsing, and
a second road to the same renaming only got in the way (pitfall 28); deletion
— two clicks (the first arms `Delete?`), and deleting a group sends its
sessions back to the normal view.

**The colour can be changed at any moment**, not only in the creation form.
The palette is opened by one place — the colour circle in the card head
(`togglePalette(nodeId)`; a 16×16 button with a 10-pixel colour circle inside,
dashed for a group without colour, so that you can see a colour can be set),
and it is also what shows the colour. The palette itself is labelled
`Group color` (for a subgroup — `Subgroup color`). The `DropletGlyph` droplet
button in the action strip is gone: it opened the same palette as the circle,
and the person asked which of the two was "the real one". The action strip now
carries only renaming and deletion. In the "to group" popover the same colour
is already a marker `pod-mark` (9×9, not clickable).

## 5a. Order, pin and favorites

**Order.** In the head of every card (and of favorites) there is a compact
`<select>` with three labels — `Last modified`, `Created`, `Name`. The choice
is written to `sorts` for that group. Dates are sorted newest first, names —
ascending, through `Intl.Collator` with `numeric: true` and
`sensitivity: 'base'` (`Session 10` after `Session 9`, case does not matter).
Ties are separated by id so that the order does not "jitter" between
re-renders. The rows are assembled by the pure `buildSessionRows`: membership
filter → dropping `blank` → order → splitting into pinned and ordinary.

**Pin.** A pushpin button in the session row inside the panel, on hover; for a
pinned one it is always visible and highlighted. Pinned sessions go above the
list **regardless** of the chosen order, and inside the pinned block the same
order applies. In a row of the normal list a pin is not needed: there it
belongs to the core (slot `sidebar.workspaces.session.action`, ours is about
the group).

**Favorites.** A virtual group above all: a card with a star, a counter and
its own order selector, without a grip, renaming, colour or deletion —
otherwise it would become an ordinary group and lose its meaning. A session
gets there by the star in the strip of the row (the `podgroups-fav` entry,
order 240) or by the first row of the "to group" popover. A favorite session
disappears from the normal list and is shown in the card; the cross on its row
returns it back.

**Card order.** The strip above the list (`pod-gsort`) sets the order of the
groups themselves in the workspace: `Manual` (the default — the order of the
`groups` array, which the grip changes), `Last modified` and `Created`. It is
computed by the pure `arrangeGroups`: the node key is `nodeStamps` by the node
itself (`createdAt`/`touchedAt`) and by its sessions together with the
sessions of its subgroups (the last `updatedAt` — "change", the earliest
`createdFor` — the lower bound of "creation"); dates newest first, ties are
separated by the manual order so that the cards do not "jitter" between
re-renders. Dragging is disabled in that case: `beginDrag`/`moveByKeyboard`
return at once, the grip gets `data-locked="true"` and the hint
`Switch to Manual to drag groups`. That way sorting and manual reordering do
not argue over the same index: `moveGroup` addresses array positions, and the
DOM order in the date modes is different. Switching back to `Manual` returns
exactly the previous view — nobody touched the array.

The order of the cards in the panel: `Favorites`, then the groups in the order
of the `groups` array (or in the chosen `groupSorts` order). The favorites
card is marked `data-fav="true"` and does **not** have `data-pod-group`, so
group dragging (it computes card midpoints by that attribute) does not see it
and does not shift the indices. Inside a group card the order of subgroups is
the order of the `children` array: the subgroup grip changes it
(`data-pod-subgroup`, `moveSubgroupIn`), and it does not affect the order of
groups; the other way round it is the same — reordering a group carries its
subgroups along with it.

An empty session (`New session`) does get a star, but `hiddenSessionIds` skips
`blank` sessions: a draft cannot be hidden from the list, otherwise there
would be no way to get it back.

## 5b. Subgroups inside a group

A group can hold subgroups — exactly one level of nesting: sessions are sorted
into "boxes" inside a box, not into a tree of arbitrary depth. The reasons for
the flat model: node ids are one shared namespace (that is what `assignments`,
`pinned` and `sorts` work on, and they do not need a path to the node), and a
336px-wide panel with recursion quickly stops being readable.

- A subgroup card is the same card, but `class="pod-group pod-subgroup"` and
  **without** `data-pod-group` — the attribute group dragging uses to compute
  the midpoints of cards: otherwise a nested card would shift the group reorder
  indices. A subgroup has its own grip (`pod-grip-sub`) that moves it only
  inside this group (`beginSubDrag` → `moveSubgroupIn`); the order is the order
  of the `children` array. The visible width of the dots is 8px, while the grab
  target is wider (an invisible `::before` of 9px on each side: 9+8+9 ≈ 26×16):
  a narrow grip was hard to catch with the cursor. On the left the overlay lies
  in the empty field of the card; on the right there is a 4px gap up to the
  colour circle, and past that it goes under the circle and does not take its
  clicks (`.pod-dot` is raised with `z-index:1`).
- **A subgroup can stand above the chats.** The body of the card is cut by the
  sessions block: subgroups before the cut are drawn above the chats, the rest
  below them. The cut is one number, `chatsAt`, in the group node (how many
  subgroups stand above the chats block), not a flag on every subgroup: the
  order and "where the chats are" change in one operation
  `moveSubgroupIn(..., side)`. A new subgroup always goes to the top —
  `addSubgroupIn` puts it first and raises the boundary by one, so the new card
  ends up above the chats, while subgroups that already stood above the chats
  stay above them. A document without `chatsAt` is read as `0` — the previous
  look, chats above all subgroups.
- **Moving across the chats uses the same grip.** The chats block carries
  `data-pod-chats` and takes part in the drop as the cut: the upper half of the
  block means stand above the chats, the lower half below them. The insertion
  line is drawn on the block itself (`data-sub-drop` `above`/`below`: at the top
  or at the bottom), and the lines on the subgroup cards are not drawn at that
  moment — the hint matches where the card will land. Inside its own zone
  subgroups still swap places; the up/down arrows on the grip go through the
  same sequence, including the step across the chats (from the first bottom one
  up — above the chats, from the last top one down — below them). A drop
  without a chats block (the group has no sessions of its own) does not change
  the side: the boundary stays where it was, and the drop line lives on the
  cards.
- Subgroup properties: name (a pencil in the action strip — as with a group,
  there is no double click on the name), colour (the circle in the header — the
  only way into the palette, as with a group; its own label `Subgroup colour`),
  order (a `<select>` in its header, independent of the parent), counter,
  deletion with two clicks. A click on the name collapses the subgroup: its
  sessions are hidden, the header stays; the state is the same `collapsed` map,
  key `<workspaceId>\u0000<childId>`.
- A group's counter is a sum: its own sessions plus the sessions of all its
  subgroups. The empty list of "own" sessions is not drawn for a group that has
  subgroups: the `No sessions yet` message there would be noise, not a fact.
- Creation — a visible `+ Subgroup` button at the bottom of the card (not only
  in the hover action strip: an icon without a label is not found, see pitfall
  16) and a form with a name and a colour, as in group creation. Enter creates,
  Esc cancels. The finished subgroup appears not under the form but at the top
  of the card — above the chats.
- Assignment is the usual one: a session from the "to group" popover (in the
  list subgroups go under their group with an 18px indent and
  `data-depth="1"`) or by dragging the row onto the subgroup card.
  `assignToGroup` checks the id through `findNode`, so a subgroup is accepted
  just like a group.
- Deleting a node is one operation, `removeNodeIn`: a subgroup takes only its
  own sessions with it (they return to the ordinary list), a group takes its
  own and the sessions of all subgroups; pins, orders and collapsed state of
  the deleted nodes are cleaned out (`withoutNodeKeys`).

## 5c. Session notes

A session in a group (and in a subgroup) can have a short note — plain text
under the row, not a tooltip: a note is read without hovering.

- **The note button** sits in the session row next to pin (`pod-session-note`,
  the same 18×18 size, visible on hover and permanently once a note exists). A
  click expands an input in place of the row; **Enter** removes the field and
  keeps the text, **Esc** closes without saving, losing focus saves.
- **A click on the text itself** opens the same field: `Edit note` does
  not need to be hunted for in a separate button. An empty text entered over it
  removes the note.
- The note text is `11px/15px` against `12px/16px` for the session title, in a
  secondary colour (like auxiliary captions), starting at the same 4px indent
  as the title: it is the second line of the same card, not a new column. Line
  breaks are preserved (`white-space:pre-wrap`), long text wraps.
- The session row became a column: `.pod-session` (`flex-direction:column`) +
  `.pod-session-line` (the former horizontal strip with open, pin and the
  cross). The hover highlight stayed on the whole card, including the note.
- In **favorites** there is no note button: the note lives in the workspace
  record and only for an assigned session, and the star removes the assignment.
  `renderSessions` receives this with one flag, `withNotes = !favorites`.
- The note is written by `setNoteIn` (a wrapper over `setNote` → cache and host
  document): it writes only for an assigned session and returns the same
  `state` if the text did not change — no superfluous write and redraw.
- The field state (`noteEditingId`, `noteDraft`) is like renaming: exactly one
  field is open, and `noteCancelRef` prevents blur on unmount from saving what
  was cancelled with Esc.

## 5d. Storage: the document on the host, the cache in the browser

Before this change the state lived in `localStorage['dsh-podgroups.v1']`, and
that was not a decision but a bug: `localStorage` is bound to the **origin**, so
`http://127.0.0.1:3080`, `http://localhost:3080` and the tailnet name are three
DIFFERENT stores of the same server. Open the GUI at another address (or in
another browser) and the sessions are there while the groups "disappeared":
they lay in the store of another origin. The report, word for word: "the
sessions are the same, but they are not in podgroups groups, just in the session
list".

Now the source of truth is a file on the host, one for all browsers and all
addresses:

| what | where |
|---|---|
| document | `$DSH_HOME/plugin-data/podgroups/state.json` (by default `~/.dsh/plugin-data/podgroups/state.json`) |
| format | `{"version":1,"rev":N,"savedAt":<epoch ms>,"state":{…}}` — `state` is the plugin state |
| write | `tmp` + `rename` in the same directory: directory `0700`, file `0600`, half a document never happens |
| read/write | `GET /podgroups/state`, `POST /podgroups/save` — behind `guardedServer` (the same Host/Origin and cookie check as `/api`) |
| browser cache | `localStorage['dsh-podgroups.v1']` + snapshot mark `['dsh-podgroups.v1.saved-at']` |

The directory and the state ceiling are the record's `Config`: `directory` (by
default `$DSH_HOME/plugin-data/podgroups`) and `maxBytes` (by default 4 MiB per
serialized `state`; more is an explicit `413`, not silent truncation). A group
node in `state` is `{id, name, color, children, chatsAt}`: `chatsAt` is how many
subgroups stand above the chats block (see §5b); a subgroup has no such field.
The format is read both ways: a document without `chatsAt` is valid and yields
`0`, and the host half does not validate node contents — normalisation lives in
the client.

**Why CAS and not "last write wins".** One page can have two tabs, and one
server two browsers. `rev` is incremented on every write, a write with an old
revision gets `409` with the current document; the client reconciles its
snapshot with it by union (`mergeStates`) and retries with the host's revision.
The union is built on "lose nothing": groups and subgroups are merged by id
(local name, colour and chats boundary `chatsAt` win; someone else's group with
its sessions is appended at the end — that is, below the chats), assignments,
notes, orders and the `seen` registry by key (the local one wins, a missing
foreign one is added), favorites as a union of lists (but an assignment still
wins). The price is stated honestly: a deletion made in another tab may come
back in the union. This is a deliberate choice — losing a created group is worse
than bringing back a deleted one.

**The plan at start** (`syncPlan`, a pure function — tested without the
network):

| situation | what the client does |
|---|---|
| no document on the host, one in the browser | **migration**: the browser snapshot goes to the host with `rev` 0 |
| the browser is empty (a new origin) | accepts the host document — this is the bug fix itself |
| the browser cache is newer than the host (an edit did not manage to leave) | merges and sends |
| the cache has no timestamp (it lived before the host) | merges: that one can be a pity to lose too |
| both are empty | writes nothing — the file appears with the first edit |

An edit is written to the cache **synchronously** and goes to the host with a
`PUSH_DELAY_MS` debounce (300 ms): a series "created a group → recoloured it →
named it" leaves as one write. If it did not leave (the tab was closed, the
network dropped), the snapshot is already in the cache with a timestamp, and the
next start either sends it or reconciles it with the host one; when the host is
unreachable there are retries `PUSH_RETRY_MS` × `PUSH_MAX_RETRIES`.

The host is old (no routes, 404/405) — the plugin does not break: the channel
switches off and everything works as before, on `localStorage` alone. That is
why updating the client half does not require the server to be restarted in the
same second.

A person sees where the document lives in the panel settings: the `Storage`
row — `Document on the host` or `This browser only`. This is the only way to tell
"saved for everyone" from "only here so far" without opening a terminal.

**Reset.** Delete the file with the server stopped — but the browser cache (with
a timestamp) will see an empty host at the next start and send the snapshot
back. A full reset is deleting the file AND clearing both `dsh-podgroups.v1*`
keys in DevTools → Application → Local Storage on every origin where the plugin
was opened. To see what the document holds, run `jq .state.workspaces` on the
file.

## 5e. The session row: status, counter, archive, "more"

A session row in a group answers the same questions as the core row — otherwise
the panel forces you to remember where the same session looks "real".

**The status dot.** The source is the core's standard `useSessionStatus` hook
(`SessionStatusSnapshot`), which arrives in the `shell.overlay` record together
with the rest of the standard root-scope set. `sessionStatusOf` lays it out into
the same four states and with the same priority as `sessionStatuses` in the
core: `pendingInteraction` (warning) → `running` (ongoing spinner) →
`completionUnread` (done) → `idle`. For waiting the caption is chosen by `kind`:
`plan-review`, `question`, otherwise `Waiting for approval` (an unknown kind of
waiting is still a warning, not silence). The dot is drawn only for non-idle:
for idle there is an empty 12×12 cell in its place, so titles do not jump. The
geometry and tokens are its own (`StatusDot`, `.pod-state-dot`,
`.pod-state-spin`), but repeat the core's `StateDot` one to one (spinner 12px,
dot 8px, `--dsw-alias-state-success/warn/idle-primary`); importing
ui-primitives is not allowed — see the header. An archived row has no cell at
all.

**The counter.** `relativeTime` is a copy of the core scale with the same
thresholds (minute, hour, day, 30 days, 365 days); the caption comes from the
dictionary (`time.now`/`time.minutes`/…), so "3min" here and "3min" there are
the same number. While a session waits for a person, the counter is replaced by
a short waiting caption — `Approve`, `Plan review`, `Answer`
(`status.compact.*`): the same device as the core's `trailingLabel`, and the
same idea — at that moment what matters is not "how long ago" but what is being
waited for. The panel redraws only on events, so `useNowTick` moves `now` once a
minute: without it "3min" would stay "3min" even an hour later. The counter's
tooltip is the absolute time `YYYY-MM-DD HH:MM` (`stampText`), assembled by hand
rather than with `toLocaleString`: that one follows the browser's language, not
the application's.

**Archive.** The button calls `uiWorkspace.archiveSession(id)` — the same path
as the core button. The refusal "the session is working"
(`WorkspaceArchiveError` with
`rpcError.code === 'workspace/session-active'`) is not an error but a
question: the panel shows the `pod-ask` block (`Stop and archive the session?`)
and, on agreement, repeats the call with `{ stopActivity: true }`; any other
error goes to `pod-notice` for 6 seconds. An archived row is grey
(`data-archived="true"`), does not open (the tooltip says
`Archived: unarchive to open`), and the button becomes `Unarchive`
(`uiWorkspace.unarchiveSession`). Archivedness comes from
`workspaces.list.archivedSessionIds` — the same snapshot as the core's.

**"More".** This is not its own list of actions but the standard factory
`renderFactorySlot('contextMenu.button', …)` for the target
`{ kind: 'session', value: { sessionId, displayTitle } }`. That is why the menu
is assembled by ALL plugins registered on the `session` target: pin, rename,
fork, copy ID, "open in", move to workspace, archive, delete — and everything
that appears later. The factory itself decides whether to show the button (no
contributions — no button), and itself opens/closes the popup.

The menu is drawn **as a portal into `body`** and lies outside the panel, so
`useOutsideToClose` no longer closes the panel on `pointerdown` inside
`[role="menu"]`: without that the very first item would close the panel while
the action went "into the void". A click on an ordinary place outside the panel
closes it as before.

Both dependencies are optional: if the composition did not provide
`useSessionStatus` or `renderFactorySlot`, the panel draws rows without the dot
and without "more" (rows, archive and everything else work), instead of
crashing — the same caution as with `uiWorkspace`.

## 6. The "to group" button in the session row

The `sidebar.workspaces.session.row.action` record draws one 16×16 icon in the
same strip as Archive/Pin. The popover:

- a portal into `document.body`, `position:fixed`, up to 268px wide; the height
  is measured after the first frame, so the popover does not stick out past the
  bottom of the window: it does not fit below — it opens upwards; it does not fit
  there either — it is limited by `max-height` (the list scrolls inside);
- the anchor is the button's `getBoundingClientRect()`; while the row is not
  hovered the strip is `display:none` and the rectangle is zero, so the anchor
  becomes the session **row** (otherwise the popover jumped to the top-left
  corner);
- a fuzzy filter: subsequence scoring (a contiguous match and the start of the
  string are valued higher); an empty query keeps the group order;
- keyboard: ↑/↓ selects, Enter sends, Esc closes; a click outside closes (a
  click on the button only toggles);
- **scrolling does not close the popover.** The application scrolls the chat
  constantly (a streaming answer, auto-scroll to the selected row), and
  previously any `scroll` closed the popover — it "blinked" for a fraction of a
  second. Now scroll and resize recompute the position from the anchor (rAF
  throttling), and closing happens only when the anchor moved past the window
  edge or disappeared from the DOM;
- focus in the filter field is set by hand, `focus({preventScroll:true})`: the
  browser's `autoFocus` scrolls the container towards the field, and that same
  scroll closed the popover right after it opened;
- the first row of the list is **Favorites**: a session can be sent there too
  without opening the panel; it has its own counter (the workspace's favorite
  sessions);
- if the workspace has no groups yet — a hint and an `Open groups panel`
  button.

After a choice `assignments` changes, the hiding stylesheet is rebuilt, the row
disappears from the ordinary list, and the session appears in the group card.

## 6a. Dragging a session into a group (drag & drop)

A session row from the ordinary list can be **dragged** onto a group card — the
session is assigned to it (`assignments`) — or onto the `Favorites` card, which
sends it to favorites. No new state record is needed for this: both paths are
the same `assignToGroup` / `setFavoriteIn` operations as the "to group" button.

The contract with the core (verified live on 0.2.1-rc.2, see §8 items 14–15):

- a session row is `draggable`; in `dragstart` the core puts
  `dataTransfer.setData('text/plain', <sessionId>)`; workspace rows put their
  own key there too, so the payload is a candidate, not a verdict;
- while a row is being dragged the core hangs `dragover`/`drop` with
  `preventDefault` on `document` (`useNativeDragAcceptance`) so that a drop past
  the list is not counted as a "refusal". Our handlers sit on the cards and fire
  earlier (React delegates to the root container, which is deeper than
  `document`);
- the browser gives `dataTransfer` data only in `drop`; in `dragover` only the
  list of `types` is available. That is why the panel learns "what exactly is
  being dragged" from the tracked `dragstart`.

Tracking (`installSessionDragTracking`, capture on `document`): `dragstart`
finds the nearest `[data-row-key^="session:"]` row, takes the id from the key and
the workspace from `workspaces.list` — that is `dragSessionStore`; `dragend`
clears it. The store is needed only for the highlight: the content of the drop is
taken from `dataTransfer` at the moment of `drop`.

Receiving (`sessionDropHandlers` on the group card and on the favorites card):

- `dragover`: `preventDefault` + `stopPropagation` only while a session is being
  dragged; the highlight (`data-drop-session`) — if the session belongs to
  **this** workspace, otherwise `dropEffect: 'none'` (the "not allowed" cursor).
  While a session of this workspace is being dragged the list carries
  `data-session-drag="true"`: all cards get a dashed border, the target a solid
  ring (CSS, no JS geometry);
- `drop`: the payload is checked through `droppableSessionId` (the id must be in
  `sessions.list.byId` and must not be `blank`); if the payload has a workspace
  key, the tracked row decides. Then the owner check
  (`workspaceOf(...) === workspaceId`): a session of another workspace is not
  assigned — it would not show up in the group anyway, since its id is not in
  the workspace's `sessionIds`. An event that is not ours (a workspace row,
  someone else's drag) the panel does not touch and leaves to the core;
- `drag-leave` compares `relatedTarget` with the card: a transition between
  children (header → session) does not drop the highlight.

**The panel does not close on pointerdown over a session row** — and that was
the bug "dragging a session closes the sidebar": `useOutsideToClose` closed the
panel on the very first `pointerdown` outside it, that is before the browser
started the drag. Now pointerdown on `[data-row-key^="session:"]` is ignored, and
the panel is closed by a **click** on the row: a drag does not produce a click,
so an ordinary click on a session closes the panel as before.


## 7. Hiding rows: a `<style>` by `data-row-key`

A separate `<style data-podgroups-rows>` tag contains exactly the rules needed
right now:

```css
[role="treeitem"][data-row-key="session:<id>"]{display:none!important}
```

Why not an attribute on the element, and not a MutationObserver: React recreates
rows on every redraw, while a selector by the row key works for any future
nodes. The same device is already proven in `hidden-agent` (it hides companion
chats).

The rules are rebuilt on every group change (`groupsStore.subscribe`) and on
every `workspaces.list` update; sessions that are not in the destination
workspace are not hidden. The rules cover both **favorite** sessions and
sessions assigned to a group; `blank` sessions ("New session") are never
hidden — otherwise a draft would disappear with no way to bring it back.

## 8. Pitfalls (verified live)

1. **The button in the row strip is invisible to a programmatic click.** The
   strip is `display:none` until hover, and its `getBoundingClientRect()` is
   zeros. In a live browser a person hovers first, so the anchor is taken from
   the button and, when the rectangle is zero, from the session row.
2. **A click on the right half must not touch buttons.** Verified: the workspace
   menu and "new session" open as before, and the panel does not toggle at the
   same time — the interception drops clicks on `button` and on `[data-pod-ui]`.
3. **`Esc` in an input must not close the panel.** The panel handler hangs on
   `document` in the **bubble** phase (not capture): React hangs its listeners
   on the root container in bubble too, so the field handler manages to call
   `stopPropagation()` and `preventDefault()` before the event reaches
   `document`. Verified live: Esc in the creation form and in renaming cancels
   the edit and leaves the panel in place, Esc outside fields closes it.
4. **The panel must not close on pointerdown over a workspace row** — otherwise
   the toggle fires twice (closing on outside + opening on click).
5. **The Ungrouped key is empty.** `workspace:` is not a workspace, so there is
   nothing to handle on the right half.
6. **`localStorage` is bound to the origin — and that is exactly the bug the
   version with a host document fixed (§5d).** Symptom: open the GUI at another
   address of the same server (`127.0.0.1` instead of `localhost`, a tailnet
   name instead of loopback, another browser) — the sessions are there, the
   groups are gone, the state "reset". The cause is not in the plugin: every
   origin has its own store. Verified live: two tabs of one server at
   `127.0.0.1:3080` and `localhost:3080` showed different sets of groups before
   the fix, and after it the same host document (while each tab's `localStorage`
   remains its cache). A one-off instance with its own `DSH_HOME` still sees an
   empty state: it has its own host, and that is correct.
7. **`ui-primitives` icons are not imported** (see AGENTS.md): the size variants
   are renamed, and an `undefined` in the element-type position silently drops
   the slot record. All glyphs are our own SVG.
8. **`autoFocus` + closing on `scroll` = blinking.** The report, word for word:
   "the panel appears for a fraction of a second and disappears". Cause: the
   filter field got autofocus, the browser scrolled the container towards it,
   and the capture `scroll` handler closed the popover. Reproduced live: it is
   enough to send `scroll` to the sidebar with the popover open. The fix is
   `preventScroll` and a position recompute instead of closing (verified: a real
   40px scroll of the session list leaves the popover open).
9. **A portal bubbles along the React tree, not the DOM.** The popover lives in
   `document.body`, but its events go through `SendToGroupButton` → the session
   row, whose `onClick` opens the chat. That is why `stopPropagation` sits on
   the popover root: choosing a group must not switch the conversation as well.
10. **There is no creation date in the session list.** `SessionSummary` from
    `sessions.list` gives only `updatedAt`; `createdAt` exists only in the
    session header on the wire, that is it would have to be asked for separately
    for every session. Hence the `seen` registry: the moment a session first
    appeared in the list with the page open (its `updatedAt` is then the
    creation time). Only sessions no older than 60 seconds from page start are
    written — otherwise "by creation" would turn into a copy of "by change" and
    bloat localStorage with hundreds of records (verified: the registry stays
    empty on an existing library). For old sessions `createdFor` honestly falls
    back to `updatedAt`, and if the core ever starts giving `createdAt` — it
    will take that first.
11. **Pin is a property of the group, not of the session.** Otherwise a session
    moved to another group would hang at the top of someone else's list. The pin
    lists are cleaned on every transition (`assignToGroup`, `setFavoriteIn`,
    `clearAssignment`, `removeGroupIn`, `pruneMoved`), and normalisation throws
    out ids that are not among the participants.
12. **Favorites and a group are mutually exclusive.** An "in favorites" flag
    next to an assignment would show the session twice — both in the group card
    and at the top. That is why the star removes the assignment, sending to a
    group removes the star, and normalisation keeps the assignment when both
    references are present.
13. **A group's order cannot be stored in the group itself.** The workspace
    record is rebuilt by every operation (`entryOf`), so a field in the group
    would be lost at the first rename. Hence `sorts` is a separate state map,
    key `workspaceId\u0000groupId`; workspace operations simply carry it over.
14. **The panel closed on pointerdown over a session row.** The report, word for
    word: "I start dragging a session — the groups panel disappears". Cause:
    closing on a click outside the panel hung on `pointerdown`, and a drag
    starts with exactly that, so the panel unmounted before the first `dragover`.
    The fix: pointerdown over a session row is ignored, the panel is closed by a
    `click` on it (a drag does not produce a click). Verified live: pointerdown
    over the row — the panel stays; click on it — it closed.
15. **`dataTransfer` is empty in `dragover`, and that is normal.** The browser
    gives data only in `drop`, so the suitability of a drop cannot be learned
    from the payload. Hence `dragSessionStore`, filled in `dragstart` (capture on
    `document`): without it the "allowed/not allowed" highlight would appear
    only at the moment of the drop. Verified live with synthetic `DragEvent`s (a
    real drag gesture cannot be reproduced from JS): `dragstart` over a row →
    highlight and the `dropEffect` decision → `drop` → assignment to the group
    and a write to `localStorage`; `dragstart` over a workspace row → the panel
    does not enter "a session is being dragged" mode and the drop changes
    nothing.
16. **"After a group is created its colour cannot be changed".** The mechanics
    were intact (`setGroupColorIn` → `paintGroup` → `localStorage`);
    accessibility was broken: the palette was opened by a 9×9 dot in the header
    — unlabelled, without a hover background, and completely transparent for a
    group without a colour. A person read it as an indicator and looked for the
    colour in the card's action strip, where there were only a pencil and a bin.
    The first fix produced **two** buttons for one `togglePalette` — a 16×16
    circle and a droplet in the action strip; but two entries for one action
    turned out to be a pitfall of its own: the person asked which button was
    "the real one" and reported a duplicate. The outcome (2026-11-09): one entry
    — a 16×16 circle with a 10-pixel circle inside (dashed when empty), which
    also shows the colour; `DropletGlyph` is removed from the code, and the
    action strip carries only renaming and deletion. The palette is labelled
    `Group colour` / `Subgroup colour`. Verified live (a fresh page after the
    fix): circle → a palette with 9 swatches and a label, a second click closes
    it; the action strip has exactly two buttons (`Rename group`,
    `Delete group` and the same for a subgroup), no droplet.
17. **A nested card breaks group reordering.** Group dragging computes the
    midpoints of `[data-pod-group]` inside `.pod-list` and picks the insertion
    index from them. A subgroup card with the same attribute would get into the
    list, and `moveGroupIn` would receive a shifted index — the group would land
    in the wrong place. That is why the attribute is not set on a subgroup
    (`pod-subgroup` + `data-pod-subgroup` instead), and the group header is
    redrawn so that the indices remain indices of the `groups` array. The other
    side of the same rule: the subgroup grip (`pod-grip-sub`, 8×16, while the
    grab target is wider — an invisible `::before` of 9px left and right,
    ≈26×16: narrow dots are hard to catch with the cursor; on the right the
    overlay goes under the colour circle, and the clicks stay with it) works
    through `beginSubDrag`, which computes the midpoints of **only**
    `[data-pod-subgroup]` inside the parent card, moves the `children` array
    through `moveSubgroupIn`, and draws the insertion line with its own
    attribute `data-sub-drop` (`data-drop` is taken by groups). Verified live:
    two drags in different directions change nothing but their own array;
    "dropping onto itself" is a no-op.
    Groups `G`, `H`, `I`, with a subgroup inside `G`: dragging `G` by the grip
    to the last place gives the order `H, I, G`, the subgroup stays inside `G`,
    the DOM matches `localStorage`. Subgroups `IQ, asd, cs, as`: the grip of `as`
    to the top — `as, IQ, asd, cs`, `data-sub-drop` appears only on subgroups,
    `data-drop` does not appear on group cards; the arrows on the grip give the
    same shift and return the order. After all the checks the host document
    matches the original order (rev 146 at the time of the check).
18. **One id — one place.** `assignments` stores `sessionId → nodeId`, while
    `pinned`/`sorts` are maps by `nodeId`; there is no path to the node
    (parent/child) in the keys. So a subgroup id must be unique across the whole
    record, not only inside its own group: `addSubgroupIn` refuses a taken id,
    and normalisation throws out duplicates (including "a subgroup with the id
    of a group"). Otherwise node deletion and `findNode` would hit the wrong
    branch.
19. **The fifth field of the workspace record is easy to lose.** `entryOf`
    assembles the record `{groups, assignments, favorites, pinned, notes}`;
    every operation (`renameNodeIn`, `setNodeColorIn`, `addGroup`, `moveGroupIn`,
    `togglePinIn`, …) rebuilds it whole. A forgotten `notes` argument would mean
    an empty map and silent erasure of notes at the first group rename — that is
    why every call passes `entry.notes`, and the test "a note survives
    operations on nodes and neighbours" runs over all operations at once.
    Verified live: the note is in place after renaming a group, changing its
    colour and reloading the page.
20. **A note leaves together with the assignment — deliberately.** The note is
    bound to the session but shown only in a group; if the row is removed from
    the group (the cross), sent to favorites or its group is deleted, the text
    is deleted together with the assignment. Otherwise `localStorage` would keep
    a text with nowhere to be seen and nothing to delete it with (the session is
    already in the ordinary list, where there is no note button). Moving to
    **another** group is not leaving: the assignment stays, and the note moves
    with the session.
21. **The workspace sheet is assembled from the live `workspaces.list`, not from
    state keys.** In `state.workspaces` a record outlives the deletion of the
    workspace: showing it as a row in the sheet would mean leading the person
    into a panel reading `This workspace no longer exists`. That is why the
    source is the service snapshot, and `workspaceChoices` drops the empty
    `workspaceId` (the Ungrouped service bin).
22. **Esc from the sheet must be swallowed in the capture phase.**
    `useEscapeToClose` listens in bubble on `document` — the same device that
    saves Esc inside the rename field. The sheet handler hangs on `document` in
    capture and calls `stopPropagation`, otherwise the first Esc would close the
    panel together with the sheet. Verified live: Esc closed the sheet, the panel
    stayed.
23. **A "solid theme token" is not solid.** `--dsw-specific-sidebar-fill` in the
    theme is `rgba(13,18,19,.28)`, `--dsw-alias-bg-base` is `rgba(15,20,21,.62)`,
    and only `--dsw-alias-bg-layer-1` (`#181e1f`) is opaque. The standard
    sidebar is translucent on purpose (the application background shows under
    it); our panel lies over the **chat**, and the same background gave
    see-through text. After the fix `getComputedStyle(panel).backgroundColor` =
    `rgb(24,30,31)` (alpha 1) at 100%, and at 50/30% — `color(srgb … / 0.5|0.3)`
    plus `backdrop-filter: blur(12px) saturate(1.1)`: the chat is visible
    blurred, the captions read. Verified live at 100%, 50% and 30% (screenshots
    in the README scenario).

24. **Settings in two places must be one component.** The temptation to draw
    "its own" settings in the popover next to the `plugins.row.config` card ends
    with the slider appearing in two places while the range/hint/reset diverge
    at the first edit. That is why both entries render `SettingsPage`, and only
    the shell differs; the test checks identical slider markup in both
    projections.
25. **The popover must not close the panel.** The button and the popover itself
    are marked `data-pod-ui`: `useOutsideToClose` skips such clicks. And `Esc`
    from the popover is handled by the same `useSheetDismiss` in the capture
    phase — otherwise the panel's bubble handler would close it together with
    the settings. Verified live: a click inside the panel past the popover
    closed only the popover.
26. **The menu token is translucent too.** `--dsw-specific-menu` =
    `rgba(15,20,21,.95)`: the settings popover lies over the panel, and at 5%
    the panel's captions show through it. This is deliberate — the workspace
    sheet lives on the same token, and 95% reads as a solid background; for the
    panel (§9) there is no such luxury, because the chat is under it.
27. **The visible icon is not the grab target.** A subgroup grip 8px wide is
    badly caught by the cursor ("hard to grab, it is narrow"). There is no need
    to widen the icon itself: the target is enlarged by an invisible overlay
    (`pod-grip-sub::before`) that stays part of the same element — `pointerdown`
    on it arrives at the grip, `event.currentTarget` is correct, and
    `beginSubDrag` does not change. The overlay grows by 9px on each side, but
    where it overlaps someone else's clickable element the priority stays with
    that element: on the right, after a 4px gap, the colour circle begins, and
    `.pod-group-head .pod-dot{position:relative; z-index:1}` keeps the whole
    circle its own (otherwise the palette would open only from its right half).
    Verified with `elementFromPoint`: the grip from −9 to +11, the circle from
    +12; `pointerdown` in the gap on the right (x+10) starts the reorder, a
    click on the left edge of the circle (x+13) opens the palette.
28. **A double click on the name duplicated renaming — and occupied a gesture.**
    Renaming was already a pencil button in the action strip, and the second
    entry (a double click on the name) added nothing while making a click on the
    name itself meaningless: there was no way to collapse the card at all. The
    lesson is the same as with the droplet in the palette (pitfall 16): one entry
    per action, and the freed gesture goes to what did not exist before. That is
    why `onDoubleClick` is removed from `renderName` entirely (checked by a
    test: there is no `onDoubleClick` in any handler), a click on the name
    collapses and expands, and the chevron is only an indicator: it is
    `aria-hidden` and lies inside the name, otherwise there would be a third
    target (`toggleCollapsed`) next to the first.
29. **A top-level state field is lost by any edit.** The state was assembled with
    the literal `{v: 1, workspaces, settings, seen, sorts}` in six places
    (`withWorkspace`, `setGroupSortIn`, `pruneMoved`, `setSidebarOpacity`,
    `rememberSeen`, `withoutNodeKeys`). Adding the sixth field `collapsed` would
    mean that any edit — even a group rename — throws away the collapsed map,
    and one cannot rely on "do not forget in six places": `notes` was already
    lost the same way. All six places now build a copy from the CURRENT
    state (`withState(state, patch)`) and name only what they change. The test
    holds the invariant behaviourally: after every operation the state keeps both
    `collapsed` and a field `futureField` deliberately unknown to the plugin.
30. **A button made of text: a double click selects a word — and presses the
    button.** The card name is both a button (a click collapses) and text (which
    is copied). The temptation of `user-select:none` takes the second away
    together with the first: the title can no longer be selected and copied. The
    right measure is narrow — swallow only double and triple clicks:
    `onMouseDown` with `event.detail > 1` calls `preventDefault()`, while the
    first `mousedown` is not cancelled, so hold-and-drag keeps selecting.
    Verified: `mousedown` with `detail: 1` arrives with
    `defaultPrevented: false`, with `detail: 2, 3, 4` — `true`. The other side:
    selection and `click` come as one gesture, so a click with a non-empty
    selection does not toggle the card (`hasTextSelection()`), otherwise a mouse
    sweep across the title would also fold the card. Verified: selected text +
    click — `data-collapsed` did not change, the selection is in place; cleared
    selection + click — the card toggled.

31. **The group order is not the array order, and the drop index feels it.**
    `moveGroup` addresses positions of the `groups` array, whereas the DOM order
    in the modes
    `updated` and `created` is different: an insertion line built from
    `getBoundingClientRect` would return someone else's index, and the card would
    land in the wrong place. That is why the grip is disabled outright in these
    two modes (`.pod-grip[data-locked]`, `beginDrag` and `moveByKeyboard` bail out
    on `groupSort`), and the tooltip says that reordering can be brought back by
    switching to `Manual`. Sorting writes nothing into the array: switching back
    gives exactly the previous order (checked live:
    `manual → created → updated → manual` returned `science, LLM learning,
    ml-lab, ARCHIVE, cyber analysis, neuron-explorer`).
32. **The core's shared menu renders through a portal into `body` — outside the panel.**
    The "more" button in a row opens the stock popup (`contextMenu.button`), but
    its DOM lives in `body`, and `useOutsideToClose` would close the panel on the
    very first `pointerdown` on an item: the action would run and the panel would
    already be gone. That is why a click inside `[role="menu"]` is excluded from
    closing. Checked live: `elementFromPoint` at the intersection of the menu and
    the panel returns the menu element (the portal has `z-index: 1100`, the panel
    has `1`), a click on `Copy Session ID` closes the menu while the panel stays,
    and the core toast stays in place. The menu itself is assembled from ALL the
    plugins: in the live profile that is `Favorite, Pin, Rename, Fork session,
    Copy Session ID, Open in, Move to workspace, Archive session, Delete
    session` — exactly the list of an ordinary sidebar row.
33. **The standard root-scope props arrive in the slot entry, not in `inject`.**
    `useSessionStatus` and `renderFactorySlot` are part of the standard
    `shell.overlay` set (root scope), so they need to be declared neither in
    `inject` nor in `children`. Checked against the fiber tree of the live app:
    `PodGroupsPanel` has the props `workspaceId, translate, useSessionStatus,
    renderFactorySlot`. A composition without them is a normal situation (a
    narrow profile, an old process), which is why the panel checks the type and
    draws rows without the dot and without "more" instead of crashing; both
    variants are pinned by tests.
34. **The menu button is invisible until the row is hovered — and its rectangle
    is zero-sized.** The same case as pitfall 1: a synthetic click on
    `display:none` yields the point `(0,0)`, and the menu opens in the top left
    corner of the window. For the live check the button was made visible and the
    `rect` was taken after that: the menu sat under the button (`x 568`, `y 221`
    with the button at `568×199`). For a person there is no problem: the strip
    appears on hover, and the popup computes the point from
    `getBoundingClientRect` at the moment of the click.
35. **The "work is running" refusal is not an error.** `uiWorkspace.archiveSession`
    without `stopActivity` answers `WorkspaceArchiveError` with the code
    `workspace/session-active`; showing that as a toast would make a person read
    "failed" and never learn that the question was about stopping. The panel
    distinguishes the code (`archiveActivityOf`) and shows the confirmation block
    exactly like the core; everything else (network, permissions) goes to
    `pod-notice`. Checked live on a live session: the first "archive" click
    archived it (no work was running), the row became `data-archived="true"`, the
    button became `Unarchive`, and a second click returned the row to its normal
    state.

## 8a. Subgroups: live check

The scenario run on the page (synthetic `DragEvent` where a mouse gesture cannot
be reproduced; real clicks were dispatched for buttons and the palette):

1. group → `+ Subgroup` → a name and a color: the subgroup card appears inside
   the group card with an indent, and the x shift is visible (316 against 292 for
   the group);
2. the "into a group" popover shows `Favorites`, the group and the subgroup with
   `data-depth="1"` and an 18px indent; picking the subgroup moves the session
   into it;
3. dropping a row onto the subgroup card: only that card is highlighted (the
   group has `data-drop-session="false"` — the nested `onDragOver` stops
   propagation), `defaultPrevented: true`, the assignment is written to
   `localStorage`;
4. dropping onto the group header carries the session from the subgroup into the
   group itself: the assignment changes to the group id, the subgroup list
   empties;
5. subgroup color: a click on the dot in the header opens the `Subgroup color`
   palette (the same one the group has; the droplet is gone from the action
   strip), a pick repaints the line and the dot, the group color does not change;
6. page reload: the subgroup, its color and its session are still there, a
   foreign row is still hidden;
7. deleting the group with two clicks: the subgroups, assignments, `pinned` and
   `sorts` go with it; the session returns to the ordinary list.

## 8a-1. Reordering subgroups: live check (2026-11-09)

Checked on a fresh page (after a change to `lib/client.js`), live workspace `example`, group "LLM learning" with four subgroups
(`Interesting questions`, `asd`, `cs`, `as`); the gesture is pointer events
(`pointerdown` on the grip, `pointermove`/`pointerup` on `document`):

1. the header of every subgroup has a `pod-grip pod-grip-sub` grip 8px wide (for
   a group it is 10×20, for a subgroup 8×16);
2. `pointerdown` on the grip: the card gets `data-dragging="true"`, the grip gets
   `data-active="true"`, `opacity: 0.55`;
3. `pointermove` to the first position: `data-sub-drop="before"` appears on the
   first subgroup, group cards have no `data-drop`, the group card has
   `outline: none` — group reordering did not engage;
4. `pointerup`: the order is `as, IQ, asd, cs`, the host document updated with
   the same order (`rev` grew, `children` in `state.json` matched the DOM);
5. dropping back downwards restores the original order — "dropping onto itself"
   and "onto the same place" change nothing;
6. arrows on the grip: `ArrowDown` on the first subgroup → `asd, IQ, cs, as`,
   `ArrowUp` on the same one → the original order (the keyboard goes through the
   same `moveSubgroupIn`);
7. group reordering is intact meanwhile: `LLM learning` by its grip upwards →
   `LLM learning, science, ARCHIVE`, dropping back returns
   `science, LLM learning, ARCHIVE`, the subgroups travel inside their own card;
8. in the action strip both the group and the subgroup have exactly two buttons
   (`Rename …`, `Delete …`); the palette opens only from the dot in the header
   (9 swatches + `No color`), a second click closes it. After all the checks the
   host state matches the original: `rev 146`, the `LLM learning` group holds
   `Interesting questions, asd, cs, as`.

The hit area (the third iteration of the same change, 2026-11-09; the grip is
8×16 with `position: relative`, the overlay `left:-9px; right:-9px`):

9. `document.elementFromPoint` horizontally from the left edge of the grip (x)
   returns `SPAN.pod-grip.pod-grip-sub` itself at offsets from −9 to +11, and
   from +12 on it is already the color dot (`pod-dot`): 9px of empty space on the
   left, on the right 8px of grip plus a 4px gap, beyond that the dot wins;
10. `pointerdown` at a point 6px left of the visible dots and at a point in the
    gap on the right (x+10) start the reorder alike (the card gets
    `data-dragging="true"`, the grip `data-active="true"` and `opacity: 1`), a
    `pointerup` without movement reorders nothing — the order is unchanged;
11. the right border does not take clicks away from the color: a click on the
    left edge of the dot (`x+13`, 1px inside `pod-dot`) opens the palette — 9
    swatches and `data-menu="true"`, a second click closes it; no dragging starts
    meanwhile (`data-dragging` is absent).

## 8a-2. Collapsed cards: live check (2026-11-09)

Checked on a fresh page, live workspace `example`, the groups `science`,
`LLM learning` (four subgroups), `ARCHIVE`; the host document was `rev 196`
before the check and `rev 208` with `collapsed: {}` (everything expanded) after
it:

1. the name in the header is a button: `role="button"`, `tabIndex=0`,
   `aria-expanded` is present, `aria-label` = `Collapse: LLM learning` (for a
   collapsed one — `Expand: …`), `title` is still the full name;
2. a click on the name collapses it: `data-collapsed="true"`,
   `aria-expanded="false"`, the subgroups disappear from the DOM (4 → 0), there
   is no `+ Subgroup` button, the card height goes 300 → 36px — the header
   remains (grip, dot, chevron, order, counter, actions);
3. the chevron is rotated: a collapsed card has
   `transform: matrix(0,-1,1,0,0,0)` (`rotate(-90deg)`), an expanded one has
   `none`. Reading `transform` right after the click is pointless: the `.12s`
   transition in a background tab stalls at the start and reports identity, so
   the rotation was checked with `transition: none`;
4. the state reached the host: a key
   `<workspaceId>\u0000pg-mw8qve8p-3mulp3` → `true` appeared in `state.json`
   (`rev` grew to 197);
5. **a page reload** and reopening the panel: "LLM learning" is still collapsed
   (`data-collapsed="true"`, `aria-label="Expand: LLM learning"`), even though
   `localStorage` is only a cache;
6. a double click on the name renames nothing: `.pod-rename` does not appear, the
   name has no `ondblclick` attribute, and the state after a couple of clicks is
   still the same (a click reads the same map twice);
7. the pencil in the action strip works as before: a `.pod-rename` field with
   `aria-label="Rename subgroup: asd"` and focus, `Esc` cancels — the name and
   the collapsed state do not change;
8. keyboard: `Enter` on the name collapses and expands (`Space` does the same in
   the code, `event.key === ' '`);
9. a subgroup collapses the same way: the height goes 55 → 33px, `No sessions
   yet` leaves the DOM, the name stays in its own header;
10. a collapsed card still takes part in reordering: `pointerdown` on its grip
    gives `data-dragging="true"` and `opacity: 0.55`, a `pointerup` without
    movement does not change the order;
11. after the check every card is expanded, the document has `collapsed: {}`
    again, and the groups, subgroups, assignments and `sorts` are the same as
    before it.

## 8a-3. Selecting the name: live check (2026-11-09)

Checked on a fresh page, the group name `LLM learning` (expanded). A real mouse
selection cannot be reproduced with synthetic events (the browser builds it only
from trusted events), so the two points the behavior rests on were checked — the
browser's decision about the selection and the click guard:

1. `mousedown` with `detail: 1` on the name: `defaultPrevented: false` — the
   first click is not suppressed, so the standard selection (hold-and-drag)
   starts as on ordinary text;
2. `mousedown` with `detail: 2`, `3` and `4`: `defaultPrevented: true` — the
   second and the following clicks are cancelled, the word (double) and the
   paragraph (triple) are not selected;
3. a selection of "LLM learning" + a `click` on the name: the card did not
   toggle (`data-collapsed` stayed `false`), the selection stayed in place
   (`window.getSelection()` = `LLM learning`) — dragging the mouse does not
   collapse the card;
4. the selection is cleared + `click`: the card toggled
   (`data-collapsed="true"`, 0 subgroups in the DOM), that is, an ordinary click
   works as before;
5. `.pod-name` has no `user-select: none` in the CSS — selecting the name remains
   possible (the test holds this with a separate check).

## 8a-4. A subgroup above the chats: live check (2026-11-10)

Checked on a fresh page (after a change to `lib/client.js` and a reload), live
workspace `khan-engine`, group "plugin architecture": three sessions of its own
(a chats block 74px high) and one subgroup `fav` recorded before the change —
that is, with `chatsAt` defaulting to `0`. The gesture is pointer events on the
grip, as in 8a-1; the state was compared with the host document through
`GET /podgroups/state`.

1. the old document reads as before: `fav` sits **below** the chats block, the
   order in the card is chats, then `fav`; `chatsAt` is absent on the host and
   normalizes to `0`;
2. `+ Subgroup` → the name `drag-test` → Enter: the new card appeared **above the
   chats**, the order is `SUB:drag-test, CHATS, SUB:fav`; in the host document
   `children: ["drag-test", "fav"]`, `chatsAt: 1` — the neighbouring `fav` stayed
   below the chats, its place did not move;
3. `pointerdown` on the grip of `fav`, `pointermove` into the **upper** half of
   the chats block: `.pod-chats` got `data-sub-drop="above"`, subgroup cards have
   no `data-sub-drop` (the line is drawn on the block itself), `fav` has
   `data-dragging="true"`;
4. `pointerup`: the order is `SUB:drag-test, SUB:fav, CHATS`, `chatsAt: 2` on the
   host — `fav` now sits above the chats;
5. a second drop into the **lower** half of the block: `data-sub-drop="below"`,
   after `pointerup` the order is `SUB:drag-test, CHATS, SUB:fav`, `chatsAt: 1`
   on the host — the subgroup is back below the chats;
6. the keyboard takes the same path: `ArrowUp` on the grip of `fav` → the order
   `drag-test, fav, CHATS`, `chatsAt: 2`; `ArrowDown` → back to
   `drag-test, CHATS, fav`, `chatsAt: 1`;
7. the cleanup restored the original look: `drag-test` was deleted with two
   clicks, the card again holds a single `fav` below the chats, the document has
   `children: ["fav"]`, `chatsAt: 0` (before, the field was absent; `rev` grew,
   the data itself is the same).

## 8b. Notes: live check

1. a group with a session → hover the row → the sheet button next to the pin:
   `data-has-note="false"`, the label `Add note`;
2. a click → a `.pod-note-edit` field with focus and the `Note for the session…`
   placeholder;
3. Enter → the field disappears, a `.pod-note` with the text stays under the row,
   `font-size` 11px against 12px for the name, `data-has-note="true"`;
4. a click on the text → the same field with the current text; an edit + Enter →
   the text updated (in `localStorage` too);
5. `Esc` in an open field → the text is unchanged, the field is closed, the panel
   did not close;
6. page reload → the note is still there;
7. dragging/moving the session into another group → the note travels with it;
8. the `remove from group` cross → the row returned to the ordinary list, the
   `notes` key in `localStorage` is empty.

## 8c. Switching workspaces: live check

1. the right half of the row of workspace A opens the panel; the header shows not
   a label but a `.pod-ws-switch` button with a chevron, `aria-haspopup="listbox"`,
   `aria-expanded="false"`;
2. a click on the name → `.pod-ws-menu` with `role="listbox"`: rows for all live
   workspaces, the open one has `aria-current="true"` and a checkmark, the number
   of groups on the right (`pod-ws-count`); the other rows have the checkmark
   slot empty;
3. a click on the row of another workspace B → the sheet closed, the header shows
   the name of B, the panel holds the groups of B (A keeps its own), the group
   counter in the header is for B;
4. open the `New group` form in B, open the sheet and switch to A: the form did
   not travel along — the panel was mounted anew;
5. `Esc` in an open sheet → only the sheet closed, the panel stays; a second
   click on the name does the same; a click past the sheet but on the panel → the
   sheet closed;
6. page reload → the panel is closed (the open workspace is screen state, not
   data), the groups and notes of both workspaces are there;
7. delete a workspace in the sidebar → its row disappears from the sheet, and the
   record in `localStorage` is cleaned up by normalization on the next read.

## 8d. Settings from the header: live check

1. the right half of the workspace row opens the panel; the header has two
   controls on the right: a gear (`aria-label="Panel settings"` in the English
   locale, `aria-expanded="false"`) and a cross, 2px apart; the gear is **left**
   of the cross;
2. a click on the gear → `.pod-set-pop` (`role="dialog"`,
   `aria-label="Groups panel"`): a title, a slider, a hint, `Reset`;
   `aria-expanded="true"`; the geometry is 272×166 with `right` 579.2 = the right
   edge of the button, `left` 307.2 with the panel at 280…616, that is, the
   popover sits entirely inside the panel;
3. the label and the number share one line, the slider has its own (246 wide out
   of 272): they do not fit on one row;
4. move the slider to 45% → the panel immediately gets `data-opacity="45"`,
   `data-translucent="true"`, the background `color(srgb … / 0.125…)` on both
   layers, `backdrop-filter: blur(12px) saturate(1.1)`, and in `localStorage` —
   `settings.sidebarOpacity: 0.45`; the `Reset` button became enabled;
5. `Reset` → 100%, `data-opacity="100"`, the button is `disabled` again;
6. `Esc` with the popover open → the popover closed, `aria-expanded="false"`, the
   panel stays (`document.querySelector('.pod-host')` is alive);
7. a click on an empty spot of the panel (`.pod-foot`) past the popover → only
   the popover closed; a click on the slider itself (`pointerdown` inside the
   popover) does not close the popover;
8. a second click on the gear closes the popover;
9. Plugins → `podgroups` → Configure shows the same screen (the shared
   `SettingsPage`): the value set with the gear is visible there too.

## 8e. Group order, row status and "more": live check (2026-12-04)

The page at `http://127.0.0.1:3080` after a reload (the client bundle), live
workspace `example`, six groups (`science`, `LLM learning`, `ml-lab`,
`ARCHIVE`, `cyber analysis`, `neuron-explorer`), six sessions in them:

1. the panel opens from the right half of the workspace row; in the strip above
   the list there are `+ New group` and the `Manual` selector (the default
   value), every row has `pod-session-time` with the core's scale label (`1mo`,
   `3h`, `24d`, `12d`, `26d`), and every one has `pod-session-arch` and
   `pod-session-more`;
2. status: all six rows have `data-status="idle"` (nothing is running right now —
   the ordinary sidebar draws no dots either). To check the look, the same markup
   was substituted into the live cells: an `ongoing` spinner (a light ring with an
   arc), a green `done`, a yellow `warning` — the colors and the alignment matched
   the core's `StateDot`;
3. order: `created` → `ml-lab, neuron-explorer, LLM learning, ARCHIVE,
   cyber analysis, science`; `updated` → `LLM learning, ml-lab,
   neuron-explorer, ARCHIVE, cyber analysis, science`; `manual` returned the
   original `science, LLM learning, ml-lab, ARCHIVE, cyber analysis,
   neuron-explorer`; in the date modes the grips have `data-locked="true"` and
   the tooltip is `Switch to Manual to drag groups`;
4. "more": a click on the button opens the stock core menu under it (`x 568`,
   `y 221` with the button at `568×199`), the items are `Favorite, Unpin session,
   Rename, Fork session, Copy Session ID, Open in, Move to workspace, Archive
   session, Delete session`; `elementFromPoint` at the intersection with the
   panel returns the menu (it is on top); a click on `Copy Session ID` closed the
   menu while the panel stayed; a click past the panel still closes it. The items
   act for real: `Pin session` actually pinned the session on the host (the next
   opening of the menu showed `Unpin session`), `Unpin session` brought it back —
   the panel survived both clicks. The pin item in the menu is the core's shared
   pin (it is visible in the ordinary list), while the pushpin button in the row
   is the group pin: these are different things, and both stay;
5. archive: a click on `pod-session-arch` of "gh limit for agents" →
   `data-archived="true"`, the button reads `Unarchive session`, the name tooltip
   is `Archived: unarchive to open`, opening from such a row does not work; a
   second click → `data-archived="false"`, the host state returned;
6. the "stop and archive" block and `pod-notice` were checked by inserting the
   same markup into the panel (no live work was running in the sessions): the
   title, the hint, `Cancel` and the red `Stop and archive` fit into 336px
   without wrapping, the notification is readable.

## 9. Settings: two entry points, one screen

The plugin's only setting is the opacity of the second sidebar. It lives in the
browser (the same `localStorage` record as the groups), so the host half stayed
empty: adding a `Config` in `lib/index.js` for the sake of `props.form` is
neither necessary nor allowed — the card must work with `form === undefined`.

There are two entry points: the plugin row card in Plugins (below) and the gear
in the panel header (§4b). Both render `SettingsPage`; the card adds the
`summary`/`page` views to it, the popover adds a title and a frame. A test
compares the slider markup in both views so that the entry points do not drift
apart.

The place in the UI is the `plugins.row.config` slot:

```js
scope.slots.inject('plugins.row.config', function () {
  return slots.register({
    name: 'plugins.row.config',
    key: '@khanecho/dsh-plugin-podgroups#podgroups',
    order: 0,
  }, withTranslate(PodGroupsCard))
})
```

- `key` is the core's `rowConfigKey(bundle, rowId)`, that is
  `<package name>#<row id>`; the row `id` comes from `cordis.patch.yml`
  (`podgroups`). With any other key the plugin manager shows neither the
  configuration row nor the page — silently, without an error.
- The plugin manager calls the card twice with a different `view`:
  `summary` — a compact row in the list (text only here, no interactive
  elements: a click on the row opens the page) and `page` — the settings page
  itself. Both views are one component.
- `summary` is drawn only if the plugin row has no `description` (otherwise the
  core shows the description) — that is core behavior, not ours.

The value is `settings.sidebarOpacity`, the range is 30…100% in steps of 5%, the
default is 100%. The normalization clamps any number to the range, a non-number
and a missing field yield 100%, so an old `{v:1, workspaces}` record reads
without a migration.

**The background is two layers, because the theme tokens are semi-transparent.**

```css
/* 100% — a solid panel */
background: linear-gradient(var(--dsw-specific-sidebar-fill,transparent),
                            var(--dsw-specific-sidebar-fill,transparent)),
            var(--dsw-alias-bg-layer-1,#181e1f);
/* X% — the percentage applies to both layers */
background: linear-gradient(color-mix(in srgb, var(--dsw-specific-sidebar-fill,transparent) X%, transparent),
                            color-mix(in srgb, var(--dsw-specific-sidebar-fill,transparent) X%, transparent)),
            color-mix(in srgb, var(--dsw-alias-bg-layer-1,#181e1f) X%, transparent);
```

A live measurement of the theme: `--dsw-specific-sidebar-fill` =
`rgba(13,18,19,.28)`, `--dsw-alias-bg-base` = `rgba(15,20,21,.62)` (transparent
too!), `--dsw-alias-bg-layer-1` = `#181e1f` — the only opaque one of this family.
That is why the version "at 100% no inline background is set, and the panel looks
like a solid token" actually gave 28% density: the chat was readable through the
panel. Now the sidebar color sits on an opaque underlay: the theme is preserved,
the panel is dense.

In translucent mode the percentage is applied to **both** layers (`color-mix` for
the underlay and for the fill). Otherwise the slider would be almost binary: 0.95
would give the same ~27% as the 0.28 token at 100%, while "100%" is a solid
color, and the step between them would be a jump. On top of that,
`backdrop-filter: blur(12px) saturate(1.1)` only with a value below 100%
(`data-translucent="true"`), otherwise the filter is spent for nothing.

The default CSS background of `.pod-host` is built from the same two layers, so
the fallback (a browser without `color-mix`) is solid as well: the panel simply
will not become more transparent than 100% instead of starting to show through.

Edits must carry more than `workspaces` forward: `withWorkspace`, `pruneMoved`,
`rememberSeen` and `setSidebarOpacity` assemble the state from the fields
`{ v, workspaces, settings }`, and without an explicit carry-over they would lose
`settings`, `seen` and `sorts` on the very first group creation or registry
write. A test holds this.

## 10. Checking

```sh
node --check lib/index.js && node --check lib/store.js && node --check lib/client.js
node --test "test/*.test.js"
```

The tests prove without a browser: the bundle format, `inject`, the dictionaries
(the key sets match), host-side storage (the document file: an atomic write,
`rev`+CAS, a corrupt file and a foreign version are stashed into `.bak`, the
`maxBytes` ceiling, the routes `/podgroups/state` and `/podgroups/save` with the
statuses 200/400/409/413/405 and the `guardedServer` check; the client: `syncPlan`,
`mergeStates`, the migration from `localStorage`, the merge on 409, the debounce
of a single write, working without routes and without `window.location`), the
normalization of the store and of the settings (the range, a non-number, an old
record without `settings`), the panel background (100% — the opaque `bg-layer-1`
underlay plus the theme fill and not a single transparent layer; 30…95% —
`color-mix` on both layers, `data-translucent` by the percentage in the rendered
panel), the fuzzy filter, all the state transitions
(create/assign/remove/rename/color/delete/reorder), keeping `settings` across
group edits, `pruneMoved`, `hiddenSessionIds`/`hiddenCss`, the sorting of a
group's rows in all three orders, the priority of pinned over the order, the
mutual exclusion of favorites and groups, unpinning on move and on group
deletion, hiding favorites (and not hiding `blank`), the `seen` registry (only
fresh sessions are written, old ones are dropped), the `sorts` map (junk and
foreign groups are discarded), the popover geometry, the registration of
`plugins.row.config` (the key and the `summary`/`page` views without `form`), the
two entries of the row strip (`podgroups-fav` 240 and `podgroups-send` 250), the
absence of a grip/deletion on the favorites card, the parsing of `data-row-key`
and the drag payload (`sessionIdOfRowKey`, `droppableSessionId`), the drop
handlers (assignment to a group/favorites, refusal to a foreign workspace), "the
panel does not close on a pointerdown on a session row", the color change after
creation (a noticeable click target, the single entry into the palette — the dot
in the header, the absence of `DropletGlyph` and of a second button in the action
strip, the palette label, the marker in the popover), subgroups (creation on top
of the group (above the chats), a shared id space, the normalization of
`children` with duplicates and junk, renaming/color/deletion of a node, the
cascade of group deletion, the "own + subgroups" counter, the flat list of nodes
for the popover, the nested card without the group-reorder attribute, the
reordering of subgroups by their own grip (`moveSubgroupIn`: inside a group, a
no-op onto itself, a foreign group and a foreign workspace do not move), the
chats boundary `chatsAt` (an old document → 0, the normalization of junk and of
the edges, moving `above`/`below` across the chats block, preserving the side
without `side`, shifting the boundary when a subgroup is deleted, the fresh order
in the rendered panel on both sides of the block), the `+ Subgroup` form), the
collapsed state of cards (a click on the name toggles, `onDoubleClick` is in no
handler, renaming stays with the pencil; the `collapsed` map: enabling/disabling,
a no-op for an invented node and for the workspace, favorites as a node, the
normalization of "no addressee" and of a non-`true`, survival across edits of
name/color/order/reorder/deletion and an unknown state field, the removal of keys
when a node is deleted, the merging of the maps when snapshots are merged, and
the panel render: a collapsed group hides its sessions, subgroups and
`+ Subgroup`, a collapsed subgroup only its sessions), the selection of the name
(only the second and the following `mousedown` is suppressed — `detail > 1`, the
first one stays; a click with a non-empty selection does not toggle the card;
`.pod-name` has no `user-select: none`; `hasTextSelection` understands an empty
and a whitespace-only selection as "nothing is selected"), notes
(writing/editing/removal with empty text, the normalization of the edges and of
line breaks, the refusal of a session outside a group, preservation across
renaming/color/reorder/subgroup/pin, removal on leaving the group, on favorites,
on node deletion and on `pruneMoved`, the `note` field in session rows,
`noteOf`), the workspace sheet rows (`workspaceChoices`: sidebar order, the
default name, the number of groups, the mark of the open one, a corrupt
snapshot, the empty state and the absence of a record), the sheet markup
(`role="listbox"`, `aria-current` on the open one, a checkmark only there, the
group counter, an empty list), the name button in the header in two views
(several workspaces — a button with `aria-expanded` and a chevron, one — a
label), the remount of the panel by `key` and the closing of the sheet by a click
past it and by `Esc` without closing the panel, the settings from the header (the
gear next to the cross with `aria-haspopup="dialog"` and `aria-expanded`, the
popup renders the same `SettingsPage`: `role="dialog"`, the range 30…100 in steps
of 5, `value`/percentage by the current setting, `disabled` on `Reset` only at
100%), the mutual closing of the sheet and the settings, the shared
`useSheetDismiss` (a click past and `Esc` in the capture phase with
`stopPropagation`), and the CSS invariants (the half divider, the group line, the
order selector, the pin, the popover z-index, the transparent background, the
highlight of the drop target, the indent of nested cards, `data-depth` in the
popover, the session row as a column, the note smaller than the name, the absence
of hashed core classes), the order of group cards (`GROUP_SORT_MODES`,
`isGroupSort`, refusal of junk and of a foreign workspace, `manual` is not
written into the document, the normalization and merging of the `groupSorts` map,
`nodeStamps` by sessions and subgroups, `arrangeGroups`: the array order in
manual, dates newest first, ties by the manual order; the dates
`createdAt`/`touchedAt` on group/subgroup creation and on
renaming/color/membership; in the rendered panel — the `pod-gsort` selector with
the chosen mode, the card order in `created` and `data-locked` on the grip,
`beginDrag`/`moveByKeyboard` bailing out in the date modes), the session row
(`relativeTime` with the core thresholds, `timeLabel`, `stampText`,
`sessionStatusOf`: the priority waiting → running → "finished, but not opened" →
idle and the parsing of `kind`; `buildSessionRows` with archived ids; in the
markup — `data-status`, the spinner, `pod-session-time`, the archive button with
`Unarchive` and `data-archived`, the `pod-session-more` button from the factory
on the `session` target, the absence of the dot and of "more" without the
standard props; `archiveActivityOf` and the `stopActivity` path; `status.compact.*`
replaces the counter of waiting sessions and does not appear on a running/free
one), the exclusion of `[role="menu"]` from closing the panel and the styles of
the new elements (the dot, the spinner, the counter, the archive, "more",
`pod-gsort`, `pod-ask`, `pod-notice`, the grip lock, the absence of foreign
prefixes).

The live check is the harness page; the step-by-step scenario is in the
[README](../README.md), the "Tests" section.
