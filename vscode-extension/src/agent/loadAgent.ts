//load the real tutor agent from the langgraph folder next to the extension

import * as fs from "fs";
import * as path from "path";
import { pathToFileURL } from "url";
import type { CreateSession } from "./types";

let loadedCreateSession: CreateSession | undefined;


//the agent is an ES module with its own node_modules, so it is imported at run time and not bundled
export async function loadAgent(extensionPath: string): Promise<CreateSession> {
  if (loadedCreateSession !== undefined) {
    return loadedCreateSession;
  }

  const agentFolder=path.join(extensionPath, "..", "langgraph");
  const sessionFile=path.join(agentFolder, "src", "session.js");
  if (!fs.existsSync(sessionFile)) {
    throw new Error("The tutor agent was not found in " + agentFolder + ".");
  }
  if (!fs.existsSync(path.join(agentFolder, "node_modules"))) {
    throw new Error("The tutor agent is not installed: run npm install in " + agentFolder + ".");
  }

  //the agent reads its API keys from a .env file, by default in the current folder, which is not the agent folder here
  if (process.env.DOTENV_PATH === undefined) {
    process.env.DOTENV_PATH=path.join(agentFolder, ".env");
  }

  const agentModule=await import(pathToFileURL(sessionFile).href);
  loadedCreateSession=agentModule.createSession as CreateSession;
  return loadedCreateSession;
}
