//the problems the tutor can run, read from shared/datasets/problems next to the extension

import * as fs from "fs";
import * as path from "path";


export interface Problem {
  id: string; //the file name without .json, which is what createSession takes
  title: string; //shown to the student in the list and in the panel header
  signature: string; //"largest(numbers) · Python", the form the panel header expects
  statement: string;
  difficulty: string;
}


//easy problems first, so a student who opens the list reads the simplest ones at the top
const difficultyOrder: Record<string, number>={ easy: 0, moderate: 1, hard: 2 };


//the folder of the problems, next to the extension like the agent (loadAgent.ts).
//__dirname is dist/ in the bundled extension and out/<folder>/ in the compiled tests,
//so both depths are tried and the first folder that exists wins
export function problemsFolder(): string {
  const candidates=[
    path.join(__dirname, "..", "..", "shared", "datasets", "problems"),
    path.join(__dirname, "..", "..", "..", "shared", "datasets", "problems"),
  ];
  for (const folder of candidates) {
    if (fs.existsSync(folder)) {
      return folder;
    }
  }
  return candidates[0];
}


//"def largest(numbers):" and "Python" become "largest(numbers) · Python"
export function headerSignature(signature: string, language: string): string {
  const call=signature.replace(/^\s*def\s+/, "").replace(/\s*:\s*$/, "").trim();
  if (language.length === 0) {
    return call;
  }
  return call + " · " + language;
}


//a problem the checker can handle, which needs its reference file: the P type check
//(shared/checker/types.py), the C check (shared/checker/reference.py) and the I and T checks
//(shared/checker/student_code.py) all read shared/datasets/references/<id>.json, and
//langgraph/src/checker.js reads it without a guard. A problem without it would end the
//session with ENOENT in the middle of P, so it is not offered at all
function hasReference(folder: string, name: string): boolean {
  return fs.existsSync(path.join(folder, "..", "references", name));
}


//every problem of the folder the checker can handle, in the order the list shows them.
//A file that cannot be read is left out rather than breaking the whole list
export function listProblems(folder: string): Problem[] {
  const names=fs.readdirSync(folder).filter((name) => name.endsWith(".json"));
  const problems: Problem[]=[];

  for (const name of names) {
    if (hasReference(folder, name) === false) {
      continue;
    }
    const id=name.slice(0, -".json".length);
    let data: Partial<Record<string, string>>;
    try {
      data=JSON.parse(fs.readFileSync(path.join(folder, name), "utf8"));
    }
    catch {
      continue;
    }
    //the id is the file name and not data.id: createSession reads the file, not the field
    problems.push({
      id: id,
      title: data.title ?? id,
      signature: headerSignature(data.signature ?? "", data.language ?? ""),
      statement: data.statement ?? "",
      difficulty: data.difficulty ?? "",
    });
  }

  problems.sort((a, b) => {
    const left=difficultyOrder[a.difficulty] ?? 9;
    const right=difficultyOrder[b.difficulty] ?? 9;
    if (left !== right) {
      return left - right;
    }
    return a.title.localeCompare(b.title);
  });
  return problems;
}
