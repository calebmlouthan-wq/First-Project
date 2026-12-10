# master-bar

A Claude Code mod that adds one bar above the prompt box, in the terminal and in the Desktop app:

```
◑ Context 42%   ◔ 5h 31%   ● 7d 92%   Cache warm · 43m   [ Master prompt ]
```

- **Rings**: how full the context window is, and how much of the 5-hour and 7-day usage limits is used. Green under 70%, yellow under 90%, red from 90%. Desktop draws real rings; the terminal draws ○◔◑◕● glyphs. A dash means Claude Code has no figure yet (before the first reply, or on an API key with no plan limits).
- **Prompt cache**: `Cache warm · Nm` with the minutes left before it expires, or `Cache cold`. The expiry comes from Claude Code itself (one hour after your last request on a 1-hour cache), and the countdown refreshes every 30 seconds.
- **Master prompt**: rewrites the draft in your prompt box into a stronger, more specific, more ambitious prompt with your session's model, and puts it back in the box unsent so you can read and edit it first. An empty draft does nothing; if you edit the draft while it is rewriting, your text is kept.
- **`/master <your draft>`**: the same rewrite as a command. Use it in the Desktop app, where the bar may not be able to read the prompt box: the rewritten prompt goes into the box, or is shown for you to copy if the box can't be filled.

The bar only reads Claude Code's own numbers and makes no model calls. Only a press of Master prompt calls the model, which counts toward your usage like any request.

## Install

In Claude Code (terminal or Desktop):

```
/plugin marketplace add calebmlouthan-wq/First-Project
/plugin install master-bar@first-project
```

Then start a new session. The Desktop app uses the same installed plugins.

To try it from a clone without installing: `claude --plugin-dir ./master-bar`.

## Test

```
claude plugin validate master-bar
claude plugin test master-bar
```
