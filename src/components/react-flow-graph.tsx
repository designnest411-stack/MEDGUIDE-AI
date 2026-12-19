import {
  Background,
  Controls,
  Handle,
  Position,
  type NodeProps,
  ReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

export type ClinicalGraphNode = Node<
  {
    root: boolean;
    label: string;
    side: "left" | "right";
    kind: string;
  },
  "clinical"
>;

function ClinicalNode({ data }: NodeProps<ClinicalGraphNode>) {
  if (data.root)
    return (
      <div className="px-4 py-3.5 text-center text-[15px] font-semibold tracking-tight">
        <Handle type="source" id="left" position={Position.Left} className="!size-2 !border-0" />
        {data.label}
        <Handle type="source" id="right" position={Position.Right} className="!size-2 !border-0" />
      </div>
    );
  return (
    <div className="flex items-center gap-3 px-3.5 py-2.5 text-[13.5px] leading-snug">
      <Handle
        type="target"
        position={data.side === "left" ? Position.Right : Position.Left}
        className="!size-1.5 !border-0"
      />
      <span className="flex-1 [overflow-wrap:anywhere] font-medium text-foreground">
        {data.label}
      </span>
      <span className="shrink-0 rounded bg-surface-subtle px-1.5 py-0.5 text-[11px] capitalize text-muted-foreground">
        {data.kind}
      </span>
    </div>
  );
}

const nodeTypes = { clinical: ClinicalNode };

interface Props {
  nodes: ClinicalGraphNode[];
  edges: Edge[];
  onNodeClick?: NodeMouseHandler | undefined;
}

export default function ReactFlowGraph({ nodes, edges, onNodeClick }: Props) {
  return (
    <ReactFlow
      nodes={nodes}
      nodeTypes={nodeTypes}
      nodesConnectable={false}
      fitViewOptions={{ padding: 0.1 }}
      minZoom={0.2}
      edges={edges}
      {...(onNodeClick ? { onNodeClick } : {})}
      fitView
      proOptions={{ hideAttribution: true }}
    >
      <Background color="var(--border)" gap={24} size={1} />
      <Controls className="!rounded-lg !border !border-border !bg-card !text-foreground !shadow-xs" />
    </ReactFlow>
  );
}
