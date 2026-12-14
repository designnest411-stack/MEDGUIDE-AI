import {
  Background,
  Controls,
  ReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

interface Props {
  nodes: Node[];
  edges: Edge[];
  onNodeClick?: NodeMouseHandler | undefined;
}

export default function ReactFlowGraph({ nodes, edges, onNodeClick }: Props) {
  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      {...(onNodeClick ? { onNodeClick } : {})}
      fitView
      proOptions={{ hideAttribution: true }}
    >
      <Background color="var(--border)" gap={22} />
      <Controls className="!border !border-border !bg-card !text-foreground shadow-xs" />
    </ReactFlow>
  );
}
