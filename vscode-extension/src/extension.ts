import * as path from "path";
import * as vscode from "vscode";
import { TutorViewProvider } from "./panel/TutorViewProvider";
import { sourceLabel } from "./editor/chooseText";
import { readTextToSend } from "./editor/readEditor";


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

  //also the + button in the view title bar
  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.newSession", async () => {
      await provider.reveal();
      provider.newSession();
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
  provider.sendFromEditor(chosen.text, label);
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
