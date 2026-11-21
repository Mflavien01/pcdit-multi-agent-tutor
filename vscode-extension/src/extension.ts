import * as vscode from "vscode";
import { TutorViewProvider } from "./panel/TutorViewProvider";



//called when the extension is activated (when the panel view is opened)
export function activate(context: vscode.ExtensionContext) {
  const provider=new TutorViewProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(TutorViewProvider.viewType, provider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("pcditTutor.openPanel", () => {
      //reveal the panel view in the activity bar
      vscode.commands.executeCommand("pcditTutor.panel.focus");
    })
  );
}

export function deactivate() {}
