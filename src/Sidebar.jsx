import React from "react";

const nodeTypes = [
  { type: "start", label: "📞 Start", description: "Begins the IVR call flow" },
  { type: "gather", label: "🎹 Menu", description: "Presents menu options" },
  { type: "nodes", label: "🧑‍💻Transfer", description: "Transfers the caller" },
  { type: "back", label: "↩ Back to Previous", description: "Returns to prior menu" },
  { type: "loop", label: "🔁 Loop", description: "Retries a menu before failing" }, // ✅ NEW
    // { type: "error", label: "❗ Error / Fallback", description: "Handles failures or invalid input" },
  // { type: "play", label: "🎙  Collect Prompt", description: "Plays a message without expecting input" },
  { type: "api", label: "🌐 API Call", description: "Calls external API to validate/fetch data" },
  // { type: "switch", label: "🔀 Condition", description: "Routes call based on variable/API result" },

  { type: "end", label: "📴 End", description: "Ends the call session" },
];

export default function Sidebar() {
  const onDragStart = (event, nodeType) => {
    event.dataTransfer.setData("application/reactflow", nodeType);
    event.dataTransfer.effectAllowed = "move";
  };

  return (
    <aside className="sidebar">
      <h2>IVR Nodes</h2>
      {nodeTypes.map((n) => (
        <div
          key={n.type}
          onDragStart={(e) => onDragStart(e, n.type)}
          draggable
          className="sidebar-node"
        >
          <div className="node-label">{n.label}</div>
          <div className="node-description">{n.description}</div>
        </div>
      ))}
    </aside>
  );
}


