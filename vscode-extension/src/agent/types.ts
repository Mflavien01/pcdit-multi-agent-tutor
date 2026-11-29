//types of the agent interface shared by the mock and the real agent

export type Stage="P" | "C" | "D" | "REVIEW" | "I" | "T" | "DONE";

export type Awaiting="answer" | "confirm" | "none";

export interface TutorReply {
  stage: Stage;
  message: string;
  summary: string | null;
  awaiting: Awaiting;
  done: boolean;
}

export interface TutorSession {
  start(): TutorReply;
  send(text: string): Promise<TutorReply>;
}
