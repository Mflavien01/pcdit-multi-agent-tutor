import { graph } from "../src/graph.js";

const drawableGraph = await graph.getGraphAsync();
const mermaid = drawableGraph.drawMermaid({
  nodeColors: {
    default:
      "fill:#ffffff,stroke:#1f2937,color:#111827,line-height:1.2",
    first:
      "fill:#dcfce7,stroke:#166534,color:#14532d,line-height:1.2",
    last:
      "fill:#fee2e2,stroke:#991b1b,color:#7f1d1d,line-height:1.2",
  },
});

console.log(mermaid);
