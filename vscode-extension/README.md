# PCDIT Tutor

VS Code extension that is the student interface of the PCDIT multi-agent tutor (P problem,
C concrete cases, D design, I implementation, T testing). It adds a side panel where the
tutor talks to the student next to the editor. The tutor is the same LangGraph agent as in
the terminal, loaded from `../langgraph` when a session starts.

## Features

- **Side panel**: a stepper for P, C, D, I and T, a summary card that can be collapsed (the
  problem definition in P and C, the pseudocode in D, I and T) and the chat. The panel
  follows the light, dark and high contrast themes
- **Problem choice**: the student picks a problem when a session starts. The `+` button
  starts a new session
- **Checks menu**: shows when the tutor checks the work, at each stage or at the end. The
  mode is locked once a session has started; after a new session, picking a mode starts a
  session in that mode
- **Stage announcements**: when the stage changes, the tutor message starts with a short
  line such as "Moving to D: design the algorithm"
- **Send from the editor**: in P, C and D, the selection, or else the comment block under
  the cursor, or else the current line. In I and T, the selection, or else the whole file
  without its full comment lines (comments at the end of a code line are kept). It works
  when the panel has the focus and with unsaved or untitled files
- **Copy to editor**: once the design is confirmed, the pseudocode is written as numbered,
  indented comments under the `def` line (after the docstring if there is one), or else at
  the cursor. Undo removes the comments and Apply again writes them back
- **Guided I and T**: the student writes the code; the tutor never writes any. In T the
  code is run on the tests and the tutor gives hints only, until "Session finished"

## Shortcuts

| Action | Windows / Linux | macOS |
| ------ | --------------- | ----- |
| Send comments or code | `Ctrl+Alt+Enter` | `Ctrl+Option+Enter` |

The shortcut works when the editor has the focus

## Requirements

- Node.js and npm
- `python3` on the PATH (or a `PYTHON` variable), used by the checker
- an API key in `langgraph/.env`, and an Internet connection

## Run

1. Install the agent, from the repository root:
   - `cd langgraph && npm install`
   - `cp .env.example .env`, then put the API key in `.env`
2. Open the `vscode-extension` folder on its own in VS Code (File > Open Folder).
3. `npm install`, then `npm run compile` (or `npm run watch`).
4. Press `F5` to open the Extension Development Host, open the PCDIT Tutor view in the
   activity bar and pick a problem.

The check mode used when a session starts comes from the setting `pcditTutor.checkMode`
(`stage` or `end`).

## Test

- `npm run test:unit` runs the unit tests with mocha, without vs code

## Layout

- `src/extension.ts` activates the extension and registers the view and the commands
- `src/agent/` loads the agent, lists the problems, the agent types
- `src/panel/` the webview provider, the session runner, the panel state and messages,
  the summary parsers and the stage announcements
- `src/editor/` reads the text to send and writes the design comments in the editor
- `src/test/` the unit tests
- `media/` the webview style (`panel.css`) and script (`panel.ts`, bundled to `panel.js`)
