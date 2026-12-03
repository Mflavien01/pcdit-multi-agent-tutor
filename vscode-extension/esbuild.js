const esbuild = require("esbuild");
const fs = require("fs");
const path = require("path");


const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");


//copy the codicon files into media, node_modules is not in the .vsix
function copyCodicons() {
  const from = path.join(__dirname, "node_modules", "@vscode", "codicons", "dist");
  const to = path.join(__dirname, "media", "codicons");
  fs.mkdirSync(to, { recursive: true });
  fs.copyFileSync(path.join(from, "codicon.css"), path.join(to, "codicon.css"));
  fs.copyFileSync(path.join(from, "codicon.ttf"), path.join(to, "codicon.ttf"));
}



/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
  name: "esbuild-problem-matcher",

  setup(build) {
    build.onStart(() => {
      console.log("[watch] build started");
    });
    build.onEnd((result) => {
      result.errors.forEach(({ text, location }) => {
        console.error(`✘ [ERROR] ${text}`);
        console.error(`    ${location.file}:${location.line}:${location.column}:`);
      });
      console.log("[watch] build finished");
    });
  },
};


async function main() {
  copyCodicons();

  //the extension host runs in node
  const extensionCtx = await esbuild.context({
    entryPoints: ["src/extension.ts"],
    bundle: true,
    format: "cjs",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "node",
    outfile: "dist/extension.js",
    external: ["vscode"],
    logLevel: "silent",
    plugins: [esbuildProblemMatcherPlugin],
  });

  //the webview script runs like in a browser
  const webviewCtx = await esbuild.context({
    entryPoints: ["media/panel.ts"],
    bundle: true,
    format: "iife",
    minify: production,
    sourcemap: !production,
    sourcesContent: false,
    platform: "browser",
    outfile: "media/panel.js",
    logLevel: "silent",
    plugins: [esbuildProblemMatcherPlugin],
  });

  if (watch) {
    await extensionCtx.watch();
    await webviewCtx.watch();
  } else {
    await extensionCtx.rebuild();
    await webviewCtx.rebuild();
    await extensionCtx.dispose();
    await webviewCtx.dispose();
  }
}





main().catch((e) => {
  console.error(e);
  process.exit(1);
});
