# Agent API (LangGraph prototype)

The agent can be driven from any JavaScript front end, not only from the terminal.
`langgraph/src/session.js` is the only entry point a front end needs; the terminal
CLI (`langgraph/src/index.js`) uses exactly the same functions.

## Interface

```js
import { createSession } from "../langgraph/src/session.js";

const session = createSession({ problemId: "largest-number", checkMode: "stage" });

let reply = await session.start();          // first question of the P stage
reply = await session.send("it finds the biggest number");
```

| Call                                      | Returns              |
| ----------------------------------------- | -------------------- |
| `createSession({ problemId, checkMode })` | a session            |
| `session.start()`                         | `Promise<TutorReply>`|
| `session.send(text)`                      | `Promise<TutorReply>`|

`start()` returns a promise because the first message of the P stage is written by the
LLM: it must be awaited like `send()`.

```ts
type TutorReply = {
  stage: "P" | "C" | "D" | "REVIEW" | "I" | "T" | "DONE";
  message: string;                 // the text to show the student
  summary: string | null;          // the current summary, to display separately
  awaiting: "answer" | "confirm" | "none";
  done: boolean;                   // true only for the last reply of the session
};
```

- `problemId`: the name of a file in `shared/datasets/problems/` (for example
  `largest-number`), without `.json`.
- `checkMode`: `"stage"` or `"end"` (see `docs/check-mode.md`). When it is left out, the
  default of `shared/config/tutor-policy.json` is used. Any other value throws.
- `summary`: the summary the student is building, shown next to the dialogue and never
  inside the message, from the first question on. In P and C it is the P definition
  (input, output, their types, the problem and the constraints, labelled I / O / P), with
  `(not given yet)` for every field the student has not given. From D on it is the running
  pseudocode, numbered and indented, which the tutor writes from the student's own steps:

  ```text
  1. Set largest to the first item
  2. For every item from the second to the end
     2.1 If item is bigger than largest
         2.1.1 Set largest to item
  ```

## The front end loop

```js
let reply = await session.start();
while (!reply.done) {
  show(reply.message, reply.summary);
  reply = await session.send(reply.awaiting === "none" ? "" : await askStudent());
}
```

- `awaiting: "answer"`: the student writes an answer, which goes to `send(text)`.
- `awaiting: "confirm"`: the student has to accept the summary. `message` holds the
  question, `summary` the text to accept. Anything starting with `yes` accepts it;
  anything else is read as what has to be changed, and the stage continues. It happens
  twice: at the end of P for the definition, and at the end of D for the pseudocode.
- `awaiting: "none"`: nothing is asked. The agent still has something to say (the final
  review, then the `I` and `T` messages), so call `send("")` again; the text is ignored.
  The last reply has `stage: "DONE"` and `done: true`.

`send()` throws if it is called before `start()` or after `done`, and `start()` throws if
it is called twice. One session is one run: create a new one to start again.

## What a session does not decide

- The LLM provider and model: `llm.js` reads them from the environment and from
  `shared/config/llm-policy.json` when the graph is loaded, which happens inside
  `start()`. A benchmark front end sets them before calling `start()`.
- Printing and files: a session returns objects and never writes to the terminal or to
  disk. The CLI prints the replies and writes the run file.

## Extras used by the CLI

These are not part of the interface a front end needs, and may change: `session.state`
(the whole graph state at the last turn), `session.transcript` (every tutor and student
turn, as written in the run files), `session.llmMetrics`, `session.runStats`, and the
`stopAfter` option, which a scripted run uses to stop after the C or the D stage.
