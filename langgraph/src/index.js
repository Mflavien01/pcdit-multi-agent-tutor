import readline from "node:readline/promises";
import "dotenv/config";

import { stdin as input, stdout as output } from "node:process";

import { graph } from "./graph.js";

const rl = readline.createInterface({
  input,
  output,
});

function ask(question) {
  return rl.question(question);
}

async function main() {
  const problem = await ask("What is the problem? "); // wait the user input with promise

  const testCase = await ask("What is the test case? ");

  // launch langraph
  const result = await graph.invoke({
    problem: problem,
    testCase: testCase,
  });

  console.log("\n--- FINAL STATE ---");
  console.log(result);

  rl.close();
}

main();
