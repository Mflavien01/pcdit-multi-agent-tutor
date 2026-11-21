import * as path from "path";
import * as vscode from "vscode";
import { TutorViewProvider } from "./panel/TutorViewProvider";
import { echoReply, sourceLabel } from "./editor/chooseText";
import { readCommentBlock, readTextToSend } from "./editor/readEditor";
import { replaceCommentBlock } from "./editor/writeEditor";



//example D summary used to try the replace command
const exampleDesign=[
  "1. Set biggest to the first number",
  "2. For every other number in the list",
  "2.1 If number > biggest",
  "2.1.1 Set biggest to number",
  "3. Return biggest",
];

//the last text editor, because the panel takes the focus when its button is clicked
let lastEditor: vscode.TextEditor | undefined;


//called when the extension is activated (when the panel view is opened)
export function activate(context: vscode.ExtensionContext) {
  const provider=new TutorViewProvider(context.extensionUri);
  lastEditor=vscode.window.activeTextEditor;

  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (editor !== undefined) {
        lastEditor=editor;
      }
    })
  );

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(TutorViewProvider.viewType, provider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.openPanel", () => {
      //reveal the panel view in the activity bar
      vscode.commands.executeCommand("pcditTutor.panel.focus");
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.sendComment", () => {
      sendComment(provider);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.replaceWithExample", () => {
      replaceWithExample(provider);
    })
  );

  //button in the view title bar, the real new session needs the agent
  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.newSession", () => {
      vscode.window.showInformationMessage("New session comes later");
    })
  );
}

export function deactivate() {}




//send the selection, or else the function at I and T, or else the comment block, or else the current line
async function sendComment(provider: TutorViewProvider) {
  const editor=findEditor();
  if (editor === undefined) {
    vscode.window.showInformationMessage("Open a file first.");
    return;
  }

  const chosen=readTextToSend(editor, provider.getStage());
  const file=path.basename(editor.document.fileName);
  const label=sourceLabel(file, chosen.range.start.line, chosen.range.end.line);

  await provider.reveal();
  provider.addStudentMessage(chosen.text, label);
  provider.replyLater(echoReply(chosen.text, file));
}


//the active text editor, or else the last one if its file is still open
function findEditor(): vscode.TextEditor | undefined {
  const active=vscode.window.activeTextEditor;
  if (active !== undefined) {
    return active;
  }
  if (lastEditor !== undefined && lastEditor.document.isClosed === false) {
    return lastEditor;
  }
  return undefined;
}


//rewrite the comment block under the cursor with the example D summary
async function replaceWithExample(provider: TutorViewProvider) {
  const editor=vscode.window.activeTextEditor;
  if (editor === undefined) {
    vscode.window.showInformationMessage("Open a file first.");
    return;
  }
  const block=readCommentBlock(editor);
  if (block === null) {
    vscode.window.showInformationMessage("Put the cursor on a comment block first.");
    return;
  }
  const done=await replaceCommentBlock(editor, block.range, exampleDesign);
  if (done) {
    await vscode.commands.executeCommand("pcditTutor.panel.focus");
    provider.setReplaced(path.basename(editor.document.fileName));
  }
}
