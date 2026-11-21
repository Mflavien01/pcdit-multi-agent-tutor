# PCDIT Tutor
VSCode extension that is the student interface of the PCDIT multi-agent tutor (P problem, C concrete cases, D design, I implementation, T testing)
It adds a side panel in the activity bar where the tutor talks to the student next to the editor
The panel follows the theme light, dark, high contrast themes of VSCode

## Run

- `npm install`
- `npm run compile` (or `npm run watch`)
- press `F5` to open the Extension Development Host, then open the PCDIT Tutor view in the
  activity bar, or run the command `PCDIT Tutor: Open panel`

## Test

- `npm test`

## Layout

- `src/extension.ts` activates the extension and registers the view and the command
- `src/panel/` the webview provider, the panel state and messages, the summary parsers
- `src/agent/` the agent types
- `src/test/` the unit tests
- `media/` the webview style (`panel.css`) and script (`panel.ts`, bundled to `panel.js`)
