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

| Call                                              | Returns              |
| ------------------------------------------------- | -------------------- |
| `createSession({ problemId, checkMode, itMode })` | a session            |
| `session.start()`                                 | `Promise<TutorReply>`|
| `session.send(text)`                              | `Promise<TutorReply>`|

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
- `itMode`: how the I and T stages work. `"guided"` (the default) is what an editor needs:
  the student writes their own code and the checker runs it. `"generated"` keeps the first
  version of the prototype, where the LLM wrote the code and traced it alone, so that the
  earlier experiments can be reproduced. Any other value throws.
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
- `awaiting: "none"`: nothing is asked. The agent still has something to say (a review,
  and in `generated` mode the `I` and `T` texts), so call `send("")` again; the text is
  ignored. The last reply has `stage: "DONE"` and `done: true`.

A `stage: "REVIEW"` reply can arrive twice in a session, always with `awaiting: "none"`:
once after D, listing what the checker still finds open in P, C and D, and once after T,
listing what it still finds open in I and T. Both are fixed texts with no LLM call and no
reference value, and a review with nothing open is not sent at all.

## The I and T stages

In `guided` mode, `I` and `T` are two more interactive stages: they come back with
`awaiting: "answer"`, and `summary` holds the pseudocode the student confirmed in D, which
is what their code has to follow.

- In `I` the student writes the code themselves. `send(text)` takes the whole code, with
  its newlines, either inside a fenced block or as a plain function; anything else in the
  message is read as a question or an answer. The tutor never writes code, not even one
  line, and never runs the code: the no-code guardrail rejects a reply that contains any.
- In `T` the checker runs that code in a separate process with a timeout, on the student's
  own example from C, on the instructor's tests and on the special cases of the problem
  file. The tutor receives issue kinds only (an error raised, a failure on the student's
  example, on a test, or on a special case), never a result and never an expected value, so
  the student is the one who finds the mistake. The student sends their corrected code and
  the checker runs it again.
- The stage ends when the checker finds nothing left and the tutor says so.

In `generated` mode nothing of this happens: `I` and `T` come back once each with
`awaiting: "none"`, holding the code and the trace written by the LLM.

The terminal CLI reads one line at a time, so there a code answer is closed by a line
holding only `END`. That is a limitation of the terminal, not of this API: `send()` takes
a whole file in one call.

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
`stopAfter` option, which a scripted run uses to stop after the C or the D stage. A script that
also holds I or T answers leaves it out, so the run goes to the end of the session.
