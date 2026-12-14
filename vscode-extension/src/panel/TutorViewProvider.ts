import * as vscode from "vscode";
import { loadAgent } from "../agent/loadAgent";
import type { CheckMode, Stage } from "../agent/types";
import { applyAgain, undoReplace } from "../editor/writeEditor";
import { FromWebview, ToWebview } from "./messages";
import { SessionRunner } from "./sessionRunner";


//provides the webview shown in the PCDIT Tutor side panel, so the host owns the state, the webview only renders it and sends back user actions
export class TutorViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType="pcditTutor.panel";

  private readonly extensionUri: vscode.Uri;
  private view: vscode.WebviewView | undefined;
  private readonly runner: SessionRunner;



  constructor(extensionUri: vscode.Uri) {
    this.extensionUri=extensionUri;
    this.runner=new SessionRunner(
      () => loadAgent(extensionUri.fsPath),
      {
        onChange: () => {
          this.postState();
        },
        onNotice: (text: string) => {
          vscode.window.showInformationMessage(text);
        },
        onError: (text: string) => {
          vscode.window.showErrorMessage("PCDIT Tutor: " + text);
        },
      },
      readCheckModeSetting(),
      //one JSON file per session, next to the extension and ignored by git
      vscode.Uri.joinPath(extensionUri, "session-logs").fsPath
    );
  }

  public resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view=webviewView;

    webviewView.webview.options={
      enableScripts: true,
      //the webview can only load files from media
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, "media")],
    };

    webviewView.webview.html=this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((message: FromWebview) => {
      this.onMessage(message);
    });

    //the view can be closed, then reveal has to create it again
    webviewView.onDidDispose(() => {
      this.view=undefined;
    });
  }

  private onMessage(message: FromWebview) {
    if (message.type === "ready") {
      this.postState();
      //the first session starts at once with the mode of the settings
      if (this.runner.hasStarted() === false) {
        this.runner.start(readCheckModeSetting());
      }
      return;
    }

    if (message.type === "showStage") {
      this.runner.showStage(message.stage);
      return;
    }

    if (message.type === "undoReplace") {
      this.toggleReplace();
      return;
    }

    if (message.type==="copyToEditor") {
      //the command finds the last text editor, like send code
      vscode.commands.executeCommand("pcditTutor.copyToEditor");
      return;
    }

    if (message.type === "sendComments") {
      //same as the shortcut, the command uses the last text editor since the panel has the focus
      vscode.commands.executeCommand("pcditTutor.sendComment");
      return;
    }

    if (message.type === "sendText") {
      const text=message.text.trim();
      if (text.length > 0) {
        this.runner.sendText(text, null);
      }
      return;
    }

    if (message.type==="confirm") {
      this.runner.confirm();
      return;
    }

    if (message.type==="edit") {
      this.runner.edit();
      return;
    }

    if (message.type==="newSession") {
      this.runner.newSession();
      return;
    }

    if (message.type==="setCheckMode") {
      this.runner.setCheckMode(message.mode);
      return;
    }
  }



  //text taken from the editor, source is like "largest.py:2-6"
  public sendFromEditor(text: string, source: string) {
    this.runner.sendText(text, source);
  }




  public newSession() {
    this.runner.newSession();
  }


  //the design the student confirmed in D, null before the confirmation
  public getConfirmedDesign(): string | null {
    return this.runner.state.confirmedDesign;
  }


  //stage of the session, used to choose what the shortcut sends
  public getStage(): Stage {
    return this.runner.state.stage;
  }


  //show the panel without taking the focus from the editor, or create it the first time
  public async reveal() {
    if (this.view !== undefined) {
      this.view.show(true);
      return;
    }
    await vscode.commands.executeCommand("pcditTutor.panel.focus");
  }




  //remember that a comment block was replaced in this file, so the panel shows undo
  public setReplaced(file: string) {
    this.runner.state.replace={ file: file, applied: true };
    this.postState();
  }


  //undo the last replace, or apply it again if it was undone
  private async toggleReplace() {
    const state=this.runner.state;
    if (state.replace=== null) {
      return;
    }
    let done=false;
    if (state.replace.applied) {
      done=await undoReplace();
    }
    else {
      done=await applyAgain();
    }
    if (done) {
      if (state.replace.applied) {
        state.replace.applied=false;
      }
      else {
        state.replace.applied=true;
      }
      this.postState();
    }
  }



  private postState() {
    if (this.view === undefined) {
      return;
    }
    const message: ToWebview={ type: "state", state: this.runner.state };
    this.view.webview.postMessage(message);
  }



  private buildHtml(webview: vscode.Webview): string {
    const nonce=makeNonce();
    const scriptUri=webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "panel.js")
    );
    const styleUri=webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "panel.css")
    );
    const codiconUri=webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, "media", "codicons", "codicon.css")
    );

    //strict content security policy: no inline script, scripts need the nonce,styles and the codicon font come from the webview itself
    const csp =
      "default-src 'none'; " +
      `img-src ${webview.cspSource}; ` +
      `font-src ${webview.cspSource}; ` +
      `style-src ${webview.cspSource}; ` +
      `script-src 'nonce-${nonce}';`;

    return (
      "<!DOCTYPE html>\n" +
      '<html lang="en">\n' +
      "<head>\n" +
      '<meta charset="UTF-8">\n' +
      `<meta http-equiv="Content-Security-Policy" content="${csp}">\n` +
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
      `<link href="${codiconUri}" rel="stylesheet">\n` +
      `<link href="${styleUri}" rel="stylesheet">\n` +
      "<title>PCDIT Tutor</title>\n" +
      "</head>\n" +
      "<body>\n" +
      `<script nonce="${nonce}" src="${scriptUri}"></script>\n` +
      "</body>\n" +
      "</html>"
    );
  }
}


//the check mode chosen in the settings, "stage" when the value is unknown
function readCheckModeSetting(): CheckMode {
  const value=vscode.workspace.getConfiguration("pcditTutor").get<string>("checkMode");
  if (value === "end") {
    return "end";
  }
  return "stage";
}




function makeNonce(): string {
  const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text="";
  for (let i=0; i < 32; i++) {
    text=text + chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}
