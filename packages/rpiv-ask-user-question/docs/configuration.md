# Configuration

Every setting the package reads, where the file lives, and what happens when a value is
wrong.

## The config file

```
~/.config/rpiv-ask-user-question/config.json
```

The file is optional — with no config at all, every setting takes its default. This
package only ever *reads* the file; it never creates, writes or chmods it, so its
permissions are whatever you give it.

A complete example:

```json
{
  "collapseKey": "alt+o",
  "renderMode": "inline",
  "maxHeightPercent": 70,
  "guidance": {
    "promptSnippet": "Ask me before guessing on anything ambiguous",
    "promptGuidelines": [
      "Batch every clarifying question into one ask_user_question call.",
      "Put your recommended option first and suffix it with (Recommended)."
    ]
  }
}
```

### Where the file is looked up

1. `$XDG_CONFIG_HOME/rpiv-ask-user-question/config.json`, if `XDG_CONFIG_HOME` is set,
   non-empty and absolute. A leading `~` is expanded first; a relative value is ignored.
   Unset or ignored, the directory falls back to `~/.config`.
2. If that file does not exist, the legacy path `~/.config/rpiv-ask-user-question/config.json`
   is read. This path deliberately ignores `XDG_CONFIG_HOME`, so an existing config keeps
   working after you set the variable.
3. Neither present: all defaults.

If the XDG-path file exists, its result wins even when it is malformed — there is no
second chance at the legacy path.

### When the file is invalid

Malformed JSON is not fatal. The loader warns on stderr and continues with defaults:

```
rpiv-config: invalid JSON at <path>, using default ({}) — <parser message>
```

Valid JSON that is not an object (a string, number, `null`, or an array) is rejected too,
falling back to defaults — but silently, with no warning. Individual keys with the wrong
type are likewise dropped back to their default without a warning.

## Settings

| Setting | What it does | Default |
| --- | --- | --- |
| `collapseKey` | Key that collapses and expands the dialog overlay. | `"ctrl+]"` |
| `renderMode` | Whether the dialog is a floating overlay or lives in Pi's bottom editor slot. | `"overlay"` |
| `maxHeightPercent` | Share of the terminal height the dialog may occupy, `20`–`100`. Preview-bearing questions are exempt. | `100` overlay / `60` inline |
| `guidance.promptSnippet` | One-line snippet describing the tool in the system prompt. | built-in snippet |
| `guidance.promptGuidelines` | List of usage guidelines given to the model. | 4 built-in guidelines |

### `collapseKey`

The value uses Pi's keybinding id format: zero or more distinct modifiers from `ctrl`,
`shift`, `alt`, `super`, joined by `+`, followed by a base key. Values are trimmed and
lowercased before matching.

The base key is either a single printable character from
`a-z 0-9 _ - ! @ # $ % ^ & * ( ) | ~ \` ' " : ; , . / < > ? [ ] { } = \`, or one of the
named keys `escape`, `esc`, `enter`, `return`, `tab`, `space`, `backspace`, `delete`,
`insert`, `clear`, `home`, `end`, `pageup`, `pagedown`, `up`, `down`, `left`, `right`,
`f1`–`f12`.

Examples that work: `"ctrl+]"`, `"alt+o"`, `"ctrl+shift+h"`, `"f9"`, `"ctrl+}"`.

Set `"off"` (any casing) to disable the collapse shortcut entirely — no raw terminal
listener is registered in that case.

A spec that does not match the grammar is rejected and the default is used. This is
strict on purpose: Pi's parser takes the last `+`-separated part as the key and ignores
unknown parts, so a typo like `"ctr+]"` would otherwise silently capture every bare `]`
keypress at the terminal level.

One known rough edge: the footer hint line inside the dialog always reads `Ctrl+] to
collapse` and does not interpolate a custom `collapseKey`. The one-shot notification you
get when the dialog first collapses *does* name your configured key.

### `renderMode`

Which Pi UI surface the questionnaire is rendered on. Two values, and anything else
falls back to the default.

| Value | Surface | Trade-off |
| --- | --- | --- |
| `"overlay"` (default) | `ctx.ui.custom({ overlay: true })` — a bottom-anchored floating modal composited over the screen. | Keeps the `OverlayHandle`, so collapse truly hides the dialog from Pi's overlay stack and overlay-aware extensions see no modal. But Pi routes input to the focused overlay, so **the transcript behind it cannot be scrolled** until you collapse. |
| `"inline"` | Pi's default `ctx.ui.custom()` path — the dialog is swapped into the bottom editor slot, the same slot `ctx.ui.select()` and `ctx.ui.input()` use. | **The transcript stays in the content area and remains scrollable** while the questionnaire is open, so you can re-read the reasoning that should inform your answer. There is no overlay handle, so `collapseKey` shrinks the dialog to its single hint row instead of hiding it from Pi's overlay stack. |

Both modes render exactly the same dialog — same tabs, previews, notes, custom-answer
input, and keys. `renderMode` only changes which surface it is mounted on.

RPC and non-interactive hosts are unaffected: they never reach `ctx.ui.custom()` at all
(see [hosts.md](./hosts.md)).

Read once per tool call, so an edit applies to the next question without a restart.

### `maxHeightPercent`

The share of the terminal height the dialog may render into, as an integer percentage
from `20` to `100`. Fractional input is rounded; anything non-numeric or out of range
falls back to the default for the active `renderMode`.

| `renderMode` | Default | Why |
| --- | --- | --- |
| `"overlay"` | `100` | The overlay covers the transcript regardless, so leaving rows free buys nothing. Unchanged behaviour. |
| `"inline"` | `60` | Inline mode exists to keep the transcript readable. A dialog allowed to fill the editor slot to the top of the screen leaves nothing to read, which defeats the mode. |

The budget is a viewport, not a truncation. Once the dialog does not fit, the existing
three-region layout engages: the heading, tab bar, and footer hints stay pinned, the
body scrolls to follow the focused option, and `↑` / `↓` / `↕` show which direction is
clipped. No option, description, preview, or note is dropped.

**Questions carrying previews are exempt** and always get the full terminal height, even
when `maxHeightPercent` is set explicitly. The dialog windows already-composed rows — the
option column and the bordered preview column are joined line by line before the window
is taken — so a window landing inside the preview box cuts its top or bottom border off
and the preview renders as floating content. A shorter dialog is a preference; a mangled
preview is a rendering defect, so the preference yields. The exemption is keyed on the
question's own data, not on transient view state, so the height does not jump while a
custom answer is being typed (which hides the preview column). In a multi-question dialog
this means height can change as you switch tabs: a tab with previews renders at full
height, one without is capped.

Two floors keep small terminals usable: the dialog never shrinks below 10 rows (below
that the body region has no space left and only chrome would render), and the budget
never exceeds the terminal itself — so on a terminal shorter than 10 rows the dialog
simply gets every row there is.

Read once per tool call, like `renderMode`.

### `guidance.promptSnippet` and `guidance.promptGuidelines`

These replace the text Pi puts in the system prompt about when to reach for
`ask_user_question`. Use them to make the model ask more or less often, or to enforce a
house style for options.

`promptSnippet` is used only when it is a non-empty string. `promptGuidelines` is used
only when it is a non-empty array whose entries are all non-empty strings. Anything else
falls back to the built-in defaults. Both are read once, when the extension registers the
tool, so changes take effect on the next Pi restart.

## Environment variables

| Variable | Effect |
| --- | --- |
| `XDG_CONFIG_HOME` | Relocates the config directory, as described above. Must be absolute. |

`LANG` and `LC_ALL` influence the dialog language, but they are read by
[`@juicesharp/rpiv-i18n`](https://www.npmjs.com/package/@juicesharp/rpiv-i18n) rather than
by this package — see [localization.md](./localization.md).

No other environment variables are read. The package makes no model calls, so it needs no
API keys or model settings of its own.
