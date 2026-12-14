// The agent as a library (docs/agent-api.md).
//
// One session drives one run of the LangGraph flow and turns it into a sequence of
// TutorReply objects, so the terminal CLI and an editor extension talk to the same agent:
//
//   const session = createSession({ problemId: "largest-number", checkMode: "stage" });
//   let reply = await session.start();
//   reply = await session.send("it finds the biggest number");
//
// TutorReply = { stage, message, summary, awaiting, done }
//   stage    "P" | "C" | "D" | "REVIEW" | "I" | "T" | "DONE"
//   message  the text to show the student
//   summary  the summary to display separately (the P summary), or null
//   awaiting "answer" (the student writes), "confirm" (the student accepts the summary),
//            "none" (nothing to write: call send() again to get the next message)
//   done     true only for the last reply of the session
import { readFileSync } from "node:fs";
import { Command } from "@langchain/langgraph";
import { pSummaryText } from "./prompts.js";
import { testsSummary } from "./testsSummary.js";

const load = (path) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const tutorPolicy = load("../../shared/config/tutor-policy.json");

// Fixed text, no LLM call: the last reply of a session.
const doneMessage = "That is the end of this walk through PCDIT.";

export function createSession({
  problemId = "largest-number",
  checkMode = tutorPolicy.checkMode.default,
  itMode = tutorPolicy.itMode.default,
  stopAfter, // scripted runs only: "C" or "D", the last stage of the student script
} = {}) {
  if (!tutorPolicy.checkMode.allowed.includes(checkMode))
    throw new Error(
      `checkMode must be one of: ${tutorPolicy.checkMode.allowed.join(", ")}`,
    );
  if (!tutorPolicy.itMode.allowed.includes(itMode))
    throw new Error(
      `itMode must be one of: ${tutorPolicy.itMode.allowed.join(", ")}`,
    );

  const problemFile = load(`../../shared/datasets/problems/${problemId}.json`);
  const first = problemFile.tests[0];
  const testCase = `${problemFile.functionName}(${first.args.map((a) => JSON.stringify(a)).join(", ")}) -> ${JSON.stringify(first.expected)}`;
  const config = { configurable: { thread_id: `pcdit-${Date.now()}` } };

  let loaded; // graph.js and llm.js, imported on start() so the caller can pick the provider first
  let state = {}; // last state of the graph
  let queue = []; // replies the graph produced without stopping (a review, I, T, DONE)
  let last = null; // last reply returned
  let shownReview = false; // the review after D has been handed back
  let shownFinal = false; // the review after T has been handed back
  const transcript = [];

  // llm.js reads the provider and the model when it is loaded, and graph.js loads it.
  async function graphModules() {
    if (!loaded) {
      const [graphModule, llmModule] = await Promise.all([
        import("./graph.js"),
        import("./llm.js"),
      ]);
      loaded = {
        graph: graphModule.graph,
        runStats: graphModule.runStats,
        llmMetrics: llmModule.llmMetrics,
      };
    }
    return loaded;
  }

  // Every question carries the summary of its stage (the P definition in P and C, the
  // pseudocode in D), because the stage knows it and the state returned at an interrupt
  // does not hold it yet. After the last stage the state is complete, so it can be read.
  function summaryAtEnd() {
    if (state.dPseudocode?.trim()) return state.dPseudocode;
    return state.pData ? pSummaryText(state.pData) : null;
  }

  const record = (stage, role, text) => transcript.push({ stage, role, text });

  function fromInterrupt(request) {
    if (request.type === "confirm") {
      record(request.stage, "tutor", `${request.question}\n${request.summary}`);
      return {
        stage: request.stage,
        message: request.question,
        summary: request.summary,
        awaiting: "confirm",
        done: false,
      };
    }
    record(request.stage, "tutor", request.message);
    return {
      stage: request.stage,
      message: request.message,
      summary: request.summary ?? null,
      awaiting: "answer",
      done: false,
    };
  }

  // A reply the agent writes on its own, with nothing to answer
  function notice(stage, message, summary, logStage = stage) {
    record(logStage, "tutor", message);
    return { stage, message, summary, awaiting: "none", done: false };
  }

  // The two reviews: after D, and after T in guided mode. Each one is shown once, before
  // the next question of the agent, since a review comes between two stages.
  // "review" in the transcript: the run files already use that name.
  function reviews(summary) {
    const out = [];
    for (const [field, done] of [
      ["review", () => (shownReview = true)],
      ["reviewFinal", () => (shownFinal = true)],
    ]) {
      const shown = field === "review" ? shownReview : shownFinal;
      const message = state[field]?.message;
      if (shown || !message) continue;
      done();
      out.push(notice("REVIEW", message, summary, "review"));
    }
    return out;
  }

  // The graph reached its end: what it wrote without stopping for the student (a review,
  // and in generated mode the code and the trace) is handed back one reply at a time,
  // then the final "DONE" reply.
  function endReplies() {
    const summary = summaryAtEnd();
    const replies = reviews(summary);
    for (const [stage, message] of [
      ["I", state.implementation],
      ["T", state.testing],
    ])
      if (message) replies.push(notice(stage, message, summary));
    // guided T: the student sees how the code did on the checks, not only "Session finished"
    const tests = itMode === "guided" ? testsSummary(state.tResults) : null;
    if (tests) replies.push(notice("T", tests, summary));
    replies.push({
      stage: "DONE",
      message: doneMessage,
      summary,
      awaiting: "none",
      done: true,
    });
    return replies;
  }

  async function advance(input) {
    const { graph } = await graphModules();
    state = await graph.invoke(input, config);
    const request = state.__interrupt__?.[0]?.value; // the object passed to interrupt(...)
    const replies = request
      ? [...reviews(request.summary ?? null), fromInterrupt(request)]
      : endReplies();
    last = replies.shift();
    queue = replies;
    return last;
  }

  return {
    problemId,
    checkMode,
    itMode,
    problem: problemFile.statement,
    testCase,

    start() {
      if (last) throw new Error("start() has already been called");
      return advance({
        problemId,
        problem: problemFile.statement,
        testCase,
        checkMode,
        itMode,
        stopAfter,
      });
    },

    async send(text) {
      if (!last) throw new Error("call start() before send()");
      if (last.done) throw new Error("the session is over");
      if (last.awaiting === "none") {
        last = queue.shift(); // nothing was asked: just hand back the next message
        return last;
      }
      record(last.stage, "student", text);
      return advance(new Command({ resume: text }));
    },

    // Current reply, for a caller that does not keep it
    get stage() {
      return last?.stage ?? null;
    },
    get awaiting() {
      return last?.awaiting ?? null;
    },
    get summary() {
      return last?.summary ?? null;
    },
    get done() {
      return last?.done ?? false;
    },

    // Extras used by the CLI and the scripted runs, not part of the editor interface
    get state() {
      return state;
    },
    get transcript() {
      return transcript;
    },
    get llmMetrics() {
      return loaded?.llmMetrics;
    },
    get runStats() {
      return loaded?.runStats;
    },
  };
}
