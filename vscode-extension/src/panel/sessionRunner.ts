//drive one tutor session and keep the panel state up to date
import type { CheckMode, CreateSession, Stage, TutorReply, TutorSession } from "../agent/types";
import { sessionLogName, writeSessionLog } from "../agent/sessionLog";
import { pickProblem } from "./pickProblem";
import { announcementFor, withAnnouncement } from "./stageAnnounce";
import { buildStartState, PanelState } from "./state";


//what the runner tells the panel
export interface RunnerEvents {
  onChange(): void; //the state changed, send it to the webview
  onNotice(text: string): void; //a short information for the student
  onError(text: string): void; //the agent failed
}




export class SessionRunner {
  public state: PanelState;

  private readonly loadCreateSession: () => Promise<CreateSession>;
  private readonly events: RunnerEvents;
  private session: TutorSession | undefined;
  //each new session gets a new id, so the late replies of an old session are dropped
  private sessionId=0;
  private busy=false;
  //stage of the last reply, null before the first reply of a session
  private lastStage: Stage | null=null;
  //folder of the session logs, none in the unit tests
  private readonly logFolder: string | undefined;
  private logName="";


  constructor(loadCreateSession: () => Promise<CreateSession>, events: RunnerEvents, checkMode: CheckMode, logFolder?: string) {
    this.loadCreateSession=loadCreateSession;
    this.events=events;
    this.state=buildStartState(checkMode);
    this.logFolder=logFolder;
  }




  public hasStarted(): boolean {
    return this.sessionId > 0;
  }




  //start a new session with this check mode, the mode can't change during the session.
  //the student picks the problem first: one session is one problem, the agent takes its id
  //when the session is created and it cannot change afterwards (docs/agent-api.md)
  public async start(checkMode: CheckMode) {
    const problem=await pickProblem();
    if (problem === undefined) {
      this.events.onNotice("No problem chosen. Pick a check mode to choose one again.");
      return;
    }

    this.sessionId=this.sessionId + 1;
    const id=this.sessionId;
    this.session=undefined;
    this.lastStage=null;
    this.logName=sessionLogName(problem.id, new Date());
    this.state=buildStartState(checkMode);
    this.state.problemTitle=problem.title;
    this.state.signature=problem.signature;
    this.state.modeLocked=true;

    await this.run(id, async () => {
      const createSession=await this.loadCreateSession();
      const session=createSession({ problemId: problem.id, checkMode: checkMode });
      if (id === this.sessionId) {
        this.session=session;
      }
      return session.start();
    });
  }


  //text from the chat box (source null) or from the editor (source file lines)
  public async sendText(text: string, source: string | null) {
    const session=this.sessionForStudent();
    if (session === undefined) {
      return;
    }
    if (source === null) {
      this.state.messages.push({ role: "student", text: text });
    }
    else {
      this.state.messages.push({ role: "student", text: text, source: source, isCode: true });
      this.state.contextChip=source;
    }
    //the agent reads any text starting with yes as a confirmation
    if (text.trim().toLowerCase().startsWith("yes")) {
      this.keepConfirmedDesign();
    }
    this.state.editing=false;
    await this.run(this.sessionId, () => session.send(text));
  }



  //the student accepts the summary or the pseudocode
  public async confirm() {
    if (this.state.awaiting !== "confirm") {
      return;
    }
    const session=this.sessionForStudent();
    if (session === undefined) {
      return;
    }
    let text="You confirmed the summary";
    if (this.state.stage === "D") {
      text="You confirmed the design";
    }
    this.state.messages.push({ role: "event", text: text });
    this.keepConfirmedDesign();
    this.state.editing=false;
    await this.run(this.sessionId, () => session.send("yes"));
  }



  //keep the D summary when it is confirmed, the next replies of the tutor may change it
  private keepConfirmedDesign() {
    if (this.state.stage!=="D" || this.state.awaiting !=="confirm") {
      return;
    }
    const design=this.state.summaries.D;
    if (design !==undefined) {
      this.state.confirmedDesign=design;
    }
  }




  //the student wants to change the summary: the next text sent says what is wrong
  public edit() {
    if (this.state.awaiting !== "confirm") {
      return;
    }
    this.state.editing=true;
    this.events.onChange();
  }




  //empty panel, the check mode menu is unlocked and the session starts when a mode is picked
  public newSession() {
    this.sessionId=this.sessionId + 1;
    this.session=undefined;
    this.busy=false;
    this.lastStage=null;
    this.state=buildStartState(this.state.checkMode);
    this.events.onChange();
  }


  public async setCheckMode(mode: CheckMode) {
    if (this.state.modeLocked) {
      return;
    }
    await this.start(mode);
  }




  //show again the summary of a stage, read only
  public showStage(stage: Stage) {
    this.state.viewStage=stage;
    this.events.onChange();
  }


  //the session if the student may send something now, otherwise tell why and return undefined
  private sessionForStudent(): TutorSession | undefined {
    if (this.session === undefined) {
      this.events.onNotice("The session has not started yet.");
      return undefined;
    }
    if (this.state.done) {
      this.events.onNotice("The session is over. Start a new session to try again.");
      return undefined;
    }
    if (this.busy) {
      this.events.onNotice("The tutor is still answering.");
      return undefined;
    }
    return this.session;
  }



  //call the agent with the typing dots on, then show its replies, and ask again while it has more to say
  private async run(id: number, call: () => Promise<TutorReply>) {
    this.busy=true;
    this.state.typing=true;
    this.events.onChange();

    try {
      let reply=await call();
      while (id === this.sessionId) {
        this.applyReply(reply);
        if (reply.done || reply.awaiting !== "none" || this.session === undefined) {
          break;
        }
        //nothing is asked, the text is ignored by the agent
        this.events.onChange();
        reply=await this.session.send("");
      }
    }
    catch (error) {
      if (id === this.sessionId) {
        const text=errorText(error);
        this.state.messages.push({ role: "event", text: "The tutor could not answer: " + text });
        this.events.onError(text);
      }
    }

    if (id !== this.sessionId) {
      return;
    }
    if (this.logFolder !== undefined && this.session !== undefined) {
      writeSessionLog(this.logFolder, this.logName, this.session);
    }
    this.busy=false;
    this.state.typing=false;
    this.events.onChange();
  }



  private applyReply(reply: TutorReply) {
    const state=this.state;
    //the tutor says the new stage on the first line of its message
    const announcement=announcementFor(this.lastStage, reply.stage);
    this.lastStage=reply.stage;
    const text=withAnnouncement(announcement,reply.message);
    if (text.length>0) {
      state.messages.push({ role: "tutor",text:text });
    }
    state.stage=reply.stage;
    state.awaiting=reply.awaiting;
    state.done=reply.done;
    if (reply.awaiting !== "confirm") {
      state.editing=false;
    }

    //a review and the end of the session keep the card of the last stage
    if (reply.stage === "REVIEW" || reply.stage === "DONE") {
      return;
    }
    if (reply.summary !== null) {
      state.summaries[reply.stage]=reply.summary;
    }
    state.viewStage=reply.stage;
  }
}



function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
