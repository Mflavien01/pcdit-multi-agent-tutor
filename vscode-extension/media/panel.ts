//webview script for the PCDIT Tutor side panel
//it only renders the state sent by the host and sends user actions back the host owns the state

import type { ChatMessage, PanelState } from "../src/panel/state";
import type { FromWebview, ToWebview } from "../src/panel/messages";
import {
  CaseSummary,
  DesignStep,
  parseCaseSummary,
  parseDesignSummary,
  parseProblemSummary,
  ProblemSummary,
} from "../src/panel/summaryParsers";



//the api VS Code injects into the webview
declare function acquireVsCodeApi(): {
  postMessage(message: FromWebview): void;
};

const vscode=acquireVsCodeApi();



//the stages shown in the stepper, in order
const stageOrder=["P", "C", "D", "I", "T"];
const stageNames: Record<string, string>={
  P: "Problem",
  C: "Cases",
  D: "Design",
  I: "Implement",
  T: "Test",
};




//small UI state kept only in the webview
let currentState: PanelState | undefined;
let menuOpen=false;


//small helpers to create the html elements
function el(tag: string, className?: string, text?: string): HTMLElement {
  const node=document.createElement(tag);
  if (className !== undefined) {
    node.className=className;
  }
  if (text !== undefined) {
    node.textContent=text;
  }
  return node;
}

function icon(name: string): HTMLElement {
  return el("span", "codicon codicon-" + name);
}

function append(parent: HTMLElement, children: HTMLElement[]) {
  for (const child of children) {
    parent.appendChild(child);
  }
}

function send(message: FromWebview) {
  vscode.postMessage(message);
}



//header: title and the more-actions button
function renderHeader(): HTMLElement {
  const header=el("header", "panel-header");
  const title=el("h2", "panel-title", "PCDIT Tutor");
  const actions=el("div", "header-actions");
  const more=el("button", "icon-btn");
  more.setAttribute("aria-label", "More actions");
  more.setAttribute("title", "More actions");
  more.appendChild(icon("ellipsis"));
  actions.appendChild(more);
  append(header, [title, actions]);
  return header;
}



//problem line: title and signature
function renderProblem(state: PanelState): HTMLElement {
  const line=el("div", "problem-line");
  const split=icon("split-horizontal");
  split.classList.add("problem-icon");
  const text=el("div", "problem-text");
  const title=el("div", "problem-title", state.problemTitle);
  const sig=el("div", "problem-sig", state.signature);
  append(text, [title, sig]);
  append(line, [split, text]);
  return line;
}



//stepper P - C - D <> I - T
function renderStepper(state: PanelState): HTMLElement {
  const nav=el("nav", "stepper");
  nav.setAttribute("aria-label", "PCDIT stages");
  const row=el("div", "stepper-row");

  const currentIdx=stageOrder.indexOf(state.stage);
  const reviewOn=currentIdx > 2;

  for (let i=0; i < stageOrder.length; i++) {
    const key=stageOrder[i];
    let stateClass="upcoming";
    if (i < currentIdx) {
      stateClass="done";
    } else if (i === currentIdx) {
      stateClass="current";
    }

    const step=el("button", "step " + stateClass);
    if (key === state.viewStage) {
      step.classList.add("viewing");
    }
    const locked=i > currentIdx;
    if (locked) {
      (step as HTMLButtonElement).disabled=true;
    }
    step.setAttribute("aria-label", stageNames[key] + " stage, " + stateClass);
    if (i === currentIdx) {
      step.setAttribute("aria-current", "step");
    }
    const dot=el("span", "dot", key);
    const label=el("span", "lbl", stageNames[key]);
    append(step, [dot, label]);

    if (!locked) {
      step.addEventListener("click", () => {
        send({ type: "showStage", stage: key as "P" | "C" | "D" | "I" | "T" });
      });
    }
    row.appendChild(step);


    //the line between two steps, with the review diamond after D
    if (i < stageOrder.length - 1) {
      let linkClass="link";
      if (i < currentIdx) {
        linkClass="link on";
      }
      const link=el("div", linkClass);
      if (i === 2) {
        let reviewClass="review";
        if (reviewOn) {
          reviewClass="review on";
        }
        const review=el("span", reviewClass);
        review.setAttribute("title", "Checker review");
        link.appendChild(review);
      }
      row.appendChild(link);
    }
  }

  nav.appendChild(row);
  return nav;
}



//summary card: header plus the body of the stage being viewed
function renderCard(state: PanelState): HTMLElement {
  const titles: Record<string, string>={
    P: "Problem · summary",
    C: "Concrete case",
    D: "Design · pseudocode",
    I: "Design · pseudocode",
    T: "Design · pseudocode",
  };
  const subs: Record<string, string>={
    P: "Tutor's summary of your answers",
    C: "Your example, solved by hand",
    D: "Tutor's summary of your comments",
    I: "Your confirmed design, to follow while coding",
    T: "Your confirmed design, to follow while coding",
  };

  const card=el("section", "card");
  card.setAttribute("aria-label", "Current summary");
  card.appendChild(renderCardHead(state, titles, subs));
  card.appendChild(renderCardBody(state));
  if (state.replace !== null) {
    card.appendChild(renderReplaceFooter(state.replace.file, state.replace.applied));
  }
  return card;
}




//after the comments were rewritten in the editor, the student can undo or apply again
function renderReplaceFooter(file: string, applied: boolean): HTMLElement {
  const foot=el("div", "card-foot");
  foot.appendChild(icon("check"));
  let text="Your comments in " + file + " are back to your version";
  let label="Apply again";
  if (applied) {
    text="Your comments in " + file + " now use this version";
    label="Undo";
  }
  const message=el("span", "card-foot-text", text);
  const button=el("button", "link-button", label);
  button.addEventListener("click", () => {
    send({ type: "undoReplace" });
  });
  append(foot, [message, button]);
  return foot;
}





function renderCardHead(
  state: PanelState,
  titles: Record<string, string>,
  subs: Record<string, string>
): HTMLElement {
  const head=el("div", "card-head");
  const textCol=el("div", "card-head-text");
  const title=el("span", "card-title");
  title.appendChild(icon("note"));
  title.appendChild(document.createTextNode(titles[state.viewStage]));
  const sub=el("span", "card-sub", subs[state.viewStage]);
  append(textCol, [title, sub]);

  const badge=renderBadge(state);

  append(head, [textCol, badge]);
  return head;
}

function renderBadge(state: PanelState): HTMLElement {
  let text="Confirmed";
  let cls="ok";
  if (state.viewStage === state.stage && state.awaiting === "confirm") {
    if (state.editing) {
      text="Editing";
      cls="edit";
    } else {
      text="Awaiting your confirmation";
      cls="await";
    }
  }
  return el("span", "badge " + cls, text);
}



function renderCardBody(state: PanelState): HTMLElement {
  const summary=state.summaries[state.viewStage];
  if (summary === undefined) {
    return el("div", "plain-summary", "");
  }

  if (state.viewStage === "P") {
    const parsed=parseProblemSummary(summary);
    if (parsed !== null) {
      return renderProblemBody(parsed);
    }
  } else if (state.viewStage === "C") {
    const parsed=parseCaseSummary(summary);
    if (parsed !== null) {
      return renderCaseBody(parsed);
    }
  } else if (state.viewStage === "D") {
    const parsed=parseDesignSummary(summary);
    if (parsed !== null) {
      return renderDesignBody(parsed);
    }
  }

  //the summary did not match its format, show it as plain text
  return el("pre", "plain-summary", summary);
}




function renderProblemBody(parsed: ProblemSummary): HTMLElement {
  const rows=[
    { key: "I", label: "Input", value: parsed.input },
    { key: "O", label: "Output", value: parsed.output },
    { key: "P", label: "Process", value: parsed.process },
  ];
  const list=el("dl", "iop");
  for (const row of rows) {
    const key=el("dt", "iop-key", row.key);
    key.setAttribute("title", row.label);
    const cell=el("dd", "iop-cell");
    const label=el("span", "iop-label", row.label);
    const value=el("span", undefined, row.value);
    append(cell, [label, value]);
    append(list, [key, cell]);
  }
  return list;
}

function renderCaseBody(parsed: CaseSummary): HTMLElement {
  const body=el("div", "case-body");
  const example=el("div", "case-example");
  const input=el("code", "case-chip", parsed.inputText);
  const arrow=el("span", undefined, "→");
  arrow.setAttribute("aria-hidden", "true");
  const output=el("code", "case-chip", parsed.outputText);
  append(example, [input, arrow, output]);

  const steps=el("ol", "case-steps");
  for (const step of parsed.steps) {
    steps.appendChild(el("li", undefined, step));
  }

  append(body, [example, steps]);
  return body;
}

function renderDesignBody(steps: DesignStep[]): HTMLElement {
  const body=el("div", "pseudo");
  for (const step of steps) {
    const row=el("div", "pseudo-row");
    for (let g=0; g < step.depth; g++) {
      row.appendChild(el("span", "guide"));
    }
    row.appendChild(el("span", "pseudo-num", step.number));
    const textWrap=el("span");
    textWrap.appendChild(el("strong", "pseudo-kw", step.keyword));
    if (step.rest.length > 0) {
      textWrap.appendChild(document.createTextNode(" " + step.rest));
    }
    row.appendChild(textWrap);
    body.appendChild(row);
  }
  return body;
}





//conversation: a collapsed line for earlier stages, then the messages
function renderConversation(state: PanelState): HTMLElement {
  const convo=el("div", "convo");
  convo.setAttribute("role", "log");
  convo.setAttribute("aria-label", "Conversation with the tutor");

  const currentIdx=stageOrder.indexOf(state.stage);
  if (currentIdx >= 2) {
    convo.appendChild(renderCollapsedRow("Problem and Cases · 18 messages"));
  }

  for (const message of state.messages) {
    convo.appendChild(renderMessage(message));
  }

  if (state.typing) {
    convo.appendChild(renderTyping());
  }

  return convo;
}

function renderCollapsedRow(text: string): HTMLElement {
  const row=el("div", "collapsed-row");
  const left=el("span", "collapsed-rule");
  const button=el("button", "seg", text);
  const right=el("span", "collapsed-rule");
  append(row, [left, button, right]);
  return row;
}

function renderMessage(message: ChatMessage): HTMLElement {
  if (message.role === "tutor") {
    return renderTutorMessage(message);
  }
  if (message.role === "event") {
    return renderEventMessage(message);
  }
  return renderStudentMessage(message);
}

function renderTutorMessage(message: ChatMessage): HTMLElement {
  const box=el("div", "msg-tutor");
  const head=el("div", "msg-head");
  const avatar=el("span", "av-tutor");
  avatar.appendChild(icon("sparkle"));
  head.appendChild(avatar);
  head.appendChild(document.createTextNode("Tutor"));
  const body=el("p", "msg-body", message.text);
  append(box, [head, body]);
  return box;
}

function renderStudentMessage(message: ChatMessage): HTMLElement {
  const box=el("div", "student-box");
  const head=el("div", "student-head");
  const name=el("span", "student-name");
  const avatar=el("span", "av-you");
  avatar.appendChild(icon("account"));
  name.appendChild(avatar);
  name.appendChild(document.createTextNode("You"));
  head.appendChild(name);
  if (message.source !== undefined) {
    head.appendChild(el("span", "student-source", "sent from " + message.source));
  }
  box.appendChild(head);

  if (message.isCode === true) {
    box.appendChild(el("pre", "code", message.text));
  } else {
    box.appendChild(el("div", undefined, message.text));
  }
  return box;
}

function renderEventMessage(message: ChatMessage): HTMLElement {
  const row=el("div", "event-row");
  row.appendChild(icon("check"));
  row.appendChild(document.createTextNode(message.text));
  return row;
}

function renderTyping(): HTMLElement {
  const row=el("div", "typing-row");
  const avatar=el("span", "av-tutor");
  avatar.appendChild(icon("sparkle"));
  const dots=el("span", "typing");
  dots.setAttribute("aria-label", "Tutor is typing");
  dots.appendChild(el("span"));
  dots.appendChild(el("span"));
  dots.appendChild(el("span"));
  append(row, [avatar, dots]);
  return row;
}



//action bar, only when the tutor waits for a confirmation
function renderActionBar(state: PanelState): HTMLElement | null {
  if (state.awaiting !== "confirm") {
    return null;
  }

  let title="Is this summary correct?";
  let sub: string | null=null;
  if (state.stage === "D") {
    title="Is this pseudocode correct?";
    sub="Your comments get this version, then you move to Implementation";
  }

  const bar=el("div", "action-bar");
  const textCol=el("div", "action-text");
  textCol.appendChild(el("span", "action-title", title));
  if (sub !== null) {
    textCol.appendChild(el("span", "action-sub", sub));
  }

  const edit=el("button", "btn btn-secondary", "Edit");
  edit.addEventListener("click", () => {
    send({ type: "edit" });
  });

  const confirm=el("button", "btn btn-primary");
  confirm.appendChild(icon("check"));
  confirm.appendChild(document.createTextNode("Confirm"));
  confirm.addEventListener("click", () => {
    send({ type: "confirm" });
  });

  append(bar, [textCol, edit, confirm]);
  return bar;
}



//composer: file chip and send button, chat box, check mode menu
function renderComposer(state: PanelState): HTMLElement {
  const footer=el("footer", "composer");
  append(footer, [
    renderComposerSendRow(state),
    renderComposerInput(),
    renderComposerModeRow(state),
  ]);
  return footer;
}

function renderComposerSendRow(state: PanelState): HTMLElement {
  const row=el("div", "composer-row");

  const chip=el("span", "file-chip");
  chip.appendChild(icon("file"));
  let chipText="";
  if (state.contextChip !== null) {
    chipText=state.contextChip;
  }
  const chipName=el("span", "chip-name", chipText);
  chip.appendChild(chipName);

  const sendButton=el("button", "btn btn-primary send-btn");
  sendButton.setAttribute("title", "Send the comments under the cursor");
  sendButton.appendChild(icon("send"));
  sendButton.appendChild(document.createTextNode("Send comments "));
  sendButton.appendChild(el("span", "kbd", "⌃⌥↵"));
  sendButton.addEventListener("click", () => {
    send({ type: "sendComments" });
  });

  append(row, [chip, sendButton]);
  return row;
}



function renderComposerInput(): HTMLElement {
  const row=el("div", "composer-input");

  const label=el("label", "sr", "Short reply to the tutor");
  label.setAttribute("for", "composer-reply");

  const textarea=document.createElement("textarea");
  textarea.id="composer-reply";
  textarea.rows=1;
  textarea.placeholder="Short reply (optional)";

  const sendReply=el("button", "icon-btn");
  sendReply.setAttribute("aria-label", "Send reply");
  sendReply.setAttribute("title", "Send reply");
  sendReply.appendChild(icon("send"));
  sendReply.addEventListener("click", () => {
    const text=textarea.value.trim();
    if (text.length > 0) {
      send({ type: "sendText", text: text });
      textarea.value="";
    }
  });

  append(row, [label, textarea, sendReply]);
  return row;
}

function renderComposerModeRow(state: PanelState): HTMLElement {
  const row=el("div", "composer-row");
  row.appendChild(el("span", "composer-hint", "Write in the editor, the chat is for short replies"));

  const wrap=el("div", "menu-wrap");
  let modeLabel="At the end";
  if (state.checkMode === "stage") {
    modeLabel="Each stage";
  }
  const button=el("button", "seg menu-btn");
  button.setAttribute("aria-haspopup", "menu");
  if (menuOpen) {
    button.setAttribute("aria-expanded", "true");
  } else {
    button.setAttribute("aria-expanded", "false");
  }
  button.setAttribute("title", "When the tutor checks your work");
  if (state.modeLocked) {
    button.appendChild(icon("lock"));
  } else {
    button.appendChild(icon("shield"));
  }
  button.appendChild(document.createTextNode(" Checks: " + modeLabel + " "));
  button.appendChild(icon("chevron-down"));
  button.addEventListener("click", () => {
    menuOpen=!menuOpen;
    render();
  });
  wrap.appendChild(button);

  if (menuOpen) {
    wrap.appendChild(renderCheckMenu(state));
  }

  row.appendChild(wrap);
  return row;
}

function renderCheckMenu(state: PanelState): HTMLElement {
  const menu=el("div", "check-menu");
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", "When the tutor checks your work");
  menu.appendChild(el("div", "check-menu-title", "Checks"));

  menu.appendChild(
    renderCheckItem(
      state,
      "stage",
      "Each stage",
      "The tutor stops you at a stage until it is right"
    )
  );
  menu.appendChild(
    renderCheckItem(state, "end", "At the end", "You keep going, mistakes show up at I or T")
  );

  if (state.modeLocked) {
    const foot=el("div", "check-menu-foot");
    foot.appendChild(el("span", undefined, "Set when the session started"));
    const newSession=el("button", "btn btn-secondary", "New session");
    newSession.addEventListener("click", () => {
      send({ type: "newSession" });
    });
    foot.appendChild(newSession);
    menu.appendChild(foot);
  }

  return menu;
}


function renderCheckItem(
  state: PanelState,
  mode: "stage" | "end",
  title: string,
  subtitle: string
): HTMLElement {
  const item=el("button", "mi");
  item.setAttribute("role", "menuitemradio");
  const selected=state.checkMode === mode;
  if (selected) {
    item.setAttribute("aria-checked", "true");
  } else {
    item.setAttribute("aria-checked", "false");
  }
  if (state.modeLocked) {
    (item as HTMLButtonElement).disabled=true;
  }

  let checkMark="";
  if (selected) {
    checkMark="✓";
  }
  item.appendChild(el("span", "mi-check", checkMark));
  const text=el("div", "mi-text");
  text.appendChild(el("span", "mi-title", title));
  text.appendChild(el("span", "mi-sub", subtitle));
  item.appendChild(text);

  if (!state.modeLocked) {
    item.addEventListener("click", () => {
      send({ type: "setCheckMode", mode: mode });
    });
  }
  return item;
}


//rebuild the whole panel from the current state
function render() {
  const body=document.body;
  body.textContent="";

  if (currentState === undefined) {
    return;
  }
  const state=currentState;

  const panel=el("section", "panel");
  panel.setAttribute("aria-label", "PCDIT Tutor side panel");
  panel.appendChild(renderHeader());
  panel.appendChild(renderProblem(state));
  panel.appendChild(renderStepper(state));
  panel.appendChild(renderCard(state));
  panel.appendChild(renderConversation(state));

  const bar=renderActionBar(state);
  if (bar !== null) {
    panel.appendChild(bar);
  }

  panel.appendChild(renderComposer(state));
  body.appendChild(panel);
}

//a click outside an open menu closes it
document.addEventListener("click", (event) => {
  if (!menuOpen) {
    return;
  }
  const target=event.target as HTMLElement;
  if (target.closest(".menu-wrap") === null) {
    menuOpen=false;
    render();
  }
});

//receive the state from the host
window.addEventListener("message", (event) => {
  const message=event.data as ToWebview;
  if (message.type === "state") {
    currentState=message.state;
    render();
  }
});



//tell the host the webview is ready to receive the state
send({ type: "ready" });
