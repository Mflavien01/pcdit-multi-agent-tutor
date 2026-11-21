import * as vscode from "vscode";
import { applyAgain, undoReplace } from "../editor/writeEditor";
import { FromWebview, ToWebview } from "./messages";
import { buildExampleState, PanelState } from "./state";




//provides the webview shown in the PCDIT Tutor side panel, so the host owns the state, the webview only renders it and sends back user actions
export class TutorViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType="pcditTutor.panel";

  private readonly extensionUri: vscode.Uri;
  private view: vscode.WebviewView | undefined;
  private state: PanelState | undefined;

  constructor(extensionUri: vscode.Uri) {
    this.extensionUri=extensionUri;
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
  }

  private onMessage(message: FromWebview) {
    if (message.type === "ready") {
      //no agent yet, send a fixed example state once the webview is ready, keep the state if a command already filled it
      if (this.state === undefined) {
        this.state=buildExampleState();
      }
      this.postState();
      return;
    }


    if (message.type === "showStage") {
      //let the student look again at the summary of a done stage
      if (this.state !== undefined) {
        this.state.viewStage=message.stage;
        this.postState();
      }
      return;
    }

    if (message.type === "undoReplace") {
      this.toggleReplace();
      return;
    }

    //the other actions need the agent, which is not plugged in yet
    console.log("pcdit-tutor: action not handled yet:", message.type);
  }



  //show a text taken from the editor as a student message, source is like "largest.py:2-6"
  public addStudentMessage(text: string, source: string) {
    if (this.state === undefined) {
      this.state=buildExampleState();
    }
    this.state.messages.push({ role: "student", text: text, source: source, isCode: true });
    this.state.contextChip=source;
    this.postState();
  }


  //remember that a comment block was replaced in this file, so the panel shows undo
  public setReplaced(file: string) {
    if (this.state === undefined) {
      this.state=buildExampleState();
    }
    this.state.replace={ file: file, applied: true };
    this.postState();
  }


  //undo the last replace, or apply it again if it was undone
  private async toggleReplace() {
    if (this.state === undefined || this.state.replace === null) {
      return;
    }
    let done=false;
    if (this.state.replace.applied) {
      done=await undoReplace();
    }
    else {
      done=await applyAgain();
    }
    if (done) {
      if (this.state.replace.applied) {
        this.state.replace.applied=false;
      }
      else {
        this.state.replace.applied=true;
      }
      this.postState();
    }
  }



  private postState() {
    if (this.view === undefined || this.state === undefined) {
      return;
    }
    const message: ToWebview={ type: "state", state: this.state };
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





function makeNonce(): string {
  const chars="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let text="";
  for (let i=0; i < 32; i++) {
    text=text + chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return text;
}
