//write what the agent did in one session to a JSON file after every reply, so a demo or a test
//can be read again afterwards: transcript, refused tutor messages, checker results and LLM metrics

import * as fs from "fs";
import * as path from "path";

//the extras the agent session gives beyond the editor interface (docs/agent-api.md)
interface SessionExtras {
  problemId?: string;
  checkMode?: string;
  itMode?: string;
  transcript?: unknown;
  state?: Record<string, unknown>;
  llmMetrics?: unknown;
}


//a log that cannot be written must never stop the session, so every error is kept here
export function writeSessionLog(folder: string, fileName: string, session: unknown): void {
  try {
    const extras=session as SessionExtras;
    const state=extras.state ?? {};
    const log={
      savedAt: new Date().toISOString(),
      problemId: extras.problemId ?? null,
      checkMode: extras.checkMode ?? null,
      itMode: extras.itMode ?? null,
      llm: extras.llmMetrics ?? null,
      transcript: extras.transcript ?? [],
      guardrailRejections: state["guardrailRejections"] ?? [],
      state: state,
    };
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, fileName), JSON.stringify(log, null, 2) + "\n");
  }
  catch {
    //nothing to do: the student does not need to know the log failed
  }
}


//one file per session, named after the time it started
export function sessionLogName(problemId: string, start: Date): string {
  const stamp=start.toISOString().replace(/[:.]/g, "-");
  return "vscode-" + problemId + "-" + stamp + ".json";
}
