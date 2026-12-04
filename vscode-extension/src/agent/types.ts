//types of the agent interface

export type Stage="P" | "C" | "D" | "REVIEW" | "I" | "T" | "DONE";

export type Awaiting="answer" | "confirm" | "none";

export type CheckMode="stage" | "end";

export type ItMode="guided" | "generated";




export interface TutorReply {
  stage: Stage;
  message: string; //the text shown to the student
  summary: string | null; //the current summary, shown in the card, never in the message
  awaiting: Awaiting;
  done: boolean; //true only for the last reply of the session
}


export interface SessionOptions {
  problemId: string; //"largest-number"
  checkMode?: CheckMode;
  itMode?: ItMode;
}

export interface TutorSession {
  start(): Promise<TutorReply>;
  send(text: string): Promise<TutorReply>;
}

export type CreateSession=(options: SessionOptions) => TutorSession;
