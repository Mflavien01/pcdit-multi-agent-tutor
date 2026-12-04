//ask the student which problem they want to work on, before the session starts

import * as vscode from "vscode";
import { listProblems, problemsFolder, type Problem } from "../agent/problems";


interface ProblemItem extends vscode.QuickPickItem {
  problem: Problem;
}


//the problem the student picked, or undefined when they closed the list or none could be read
export async function pickProblem(): Promise<Problem | undefined> {
  const folder=problemsFolder();
  let problems: Problem[];
  try {
    problems=listProblems(folder);
  }
  catch {
    vscode.window.showErrorMessage("PCDIT Tutor: the problems could not be read in " + folder + ".");
    return undefined;
  }
  if (problems.length === 0) {
    vscode.window.showErrorMessage("PCDIT Tutor: no problem was found in " + folder + ".");
    return undefined;
  }

  const items: ProblemItem[]=problems.map((problem) => ({
    label: problem.title,
    description: problem.difficulty,
    detail: problem.statement,
    problem: problem,
  }));

  //ignoreFocusOut, because the panel takes the focus while it is opening
  const chosen=await vscode.window.showQuickPick(items, {
    title: "PCDIT Tutor",
    placeHolder: "Which problem do you want to work on?",
    matchOnDetail: true,
    ignoreFocusOut: true,
  });
  if (chosen === undefined) {
    return undefined;
  }
  return chosen.problem;
}
