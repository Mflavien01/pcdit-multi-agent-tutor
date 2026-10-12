import { graph } from "../src/graph.js";

const drawableGraph = await graph.getGraphAsync();
const mermaid = drawableGraph.drawMermaid();

console.log(mermaid);
