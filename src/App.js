import React, { useState, useCallback, useRef, useEffect } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  addEdge,
  useEdgesState,
  useNodesState,
  ReactFlowProvider,
} from "reactflow";
import "reactflow/dist/style.css";
import "./App.css";
import Sidebar from "./Sidebar";

import { exportJson } from "./exporters/exportJson";
import { exportPythonApi } from "./exporters/exportPythonApi";
import { exportVXML } from "./exporters/exportVXML";

export default function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNode, setSelectedNode] = useState(null);
  const [formData, setFormData] = useState({});
  const [open, setOpen] = useState(false); // export menu
  const dropdownRef = useRef(null);
  // Add this new state at top near other states
const [apiTestResponse, setApiTestResponse] = useState(null);


  const [url, setUrl] = useState("");
  const [method, setMethod] = useState("GET");
  const [headers, setHeaders] = useState("{}");
  const [body, setBody] = useState("{}");
  const [response, setResponse] = useState(null);
  const [loading, setLoading] = useState(false);

  // ---------- HISTORY (UNDO / REDO) ----------
  const historyRef = useRef([]); // array of {nodes, edges}
  const historyIndexRef = useRef(-1); // current index in historyRef
  const preventPushRef = useRef(false); // true while applying undo/redo
  const HISTORY_LIMIT = 100;

  // helper to deep-clone snapshot (so later mutations don't mutate history)
  const snapshot = (n, e) => ({
    nodes: JSON.parse(JSON.stringify(n || [])),
    edges: JSON.parse(JSON.stringify(e || [])),
  });

  // Initialize history on first mount
  useEffect(() => {
    const s = snapshot(nodes, edges);
    historyRef.current = [s];
    historyIndexRef.current = 0;
    // eslint-disable-next-line
  }, []); // once

  // Push history on every nodes/edges change (unless we're applying undo/redo)
  useEffect(() => {
    if (preventPushRef.current) return;

    const curSnap = snapshot(nodes, edges);
    const last = historyRef.current[historyIndexRef.current];

    // avoid pushing identical consecutive state
    if (
      !last ||
      JSON.stringify(last.nodes) !== JSON.stringify(curSnap.nodes) ||
      JSON.stringify(last.edges) !== JSON.stringify(curSnap.edges)
    ) {
      // truncate any "redo" entries
      historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);

      historyRef.current.push(curSnap);
      historyIndexRef.current = historyRef.current.length - 1;

      // limit history size
      if (historyRef.current.length > HISTORY_LIMIT) {
        historyRef.current.shift();
        historyIndexRef.current--;
      }
    }
  }, [nodes, edges]);


  const testAPI = async () => {
    setLoading(true);
    setResponse(null);

    try {
      const parsedHeaders = headers ? JSON.parse(headers) : {};
      const parsedBody = body ? JSON.parse(body) : {};

      const res = await fetch(url, {
        method,
        headers: parsedHeaders,
        body: method !== "GET" && method !== "HEAD" ? JSON.stringify(parsedBody) : undefined,
      });

      const text = await res.text();
      let jsonResponse;
      try {
        jsonResponse = JSON.parse(text);
      } catch {
        jsonResponse = text;
      }

      setResponse({
        status: res.status,
        ok: res.ok,
        data: jsonResponse,
      });
    } catch (err) {
      setResponse({
        status: "Error",
        ok: false,
        data: err.message,
      });
    } finally {
      setLoading(false);
    }
  };


  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    preventPushRef.current = true;
    historyIndexRef.current -= 1;
    const prev = historyRef.current[historyIndexRef.current];
    setNodes(prev.nodes);
    setEdges(prev.edges);
    // release the prevent flag on next tick
    setTimeout(() => (preventPushRef.current = false), 0);
  }, [setNodes, setEdges]);

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    preventPushRef.current = true;
    historyIndexRef.current += 1;
    const next = historyRef.current[historyIndexRef.current];
    setNodes(next.nodes);
    setEdges(next.edges);
    setTimeout(() => (preventPushRef.current = false), 0);
  }, [setNodes, setEdges]);

  // ---------- CONNECT / DROP / KEY HANDLERS ----------
  const onConnect = useCallback(
    (params) =>
      setEdges((eds) => {
        const sourceNode = nodes.find((n) => n.id === params.source);
        const targetNode = nodes.find((n) => n.id === params.target);
        const isGatherNode = sourceNode?.data?.type === "gather";

        let newEdge = {
          ...params,
          style: { stroke: "#333" },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 4,
          labelBgStyle: { fill: "#fff" },
        };

        if (targetNode?.data?.type === "back") {
          newEdge = {
            ...newEdge,
            label: "Press 9",
            data: { action: "back" },
            style: { stroke: "orange", strokeDasharray: "5 5" },
          };
        } else if (isGatherNode) {
          newEdge = { ...newEdge, label: "Press X" };
        }

        return addEdge(newEdge, eds);
      }),
    [nodes, setEdges]
  );

  const getDefaultData = (type) => {
    switch (type) {
      case "start":
        return {
          type,
          label: "📞 Start",
          wavFile: "",
        };
      case "end":
        return {
          type,
          label: "📴 End",
          wavFile: "",
        };
      case "gather":
        return {
          type,
          label: "🎹 Menu",
          wavFile: "",
          menuName: "",
        };
      case "nodes":
        return {
          type,
          label: "📂 Transfer",
          ext: "",
        };
      case "back":
        return {
          type,
          label: "↩ Back",
        };
      case "loop":
  return {
    type,
    label: "🔁 Loop",
    maxRetries: 3,
    disconnectOnFail: true,
  };


      case "api":
        return {
          type,
          label: "🌐 API",
          url: "",
          method: "GET",
          headers: "{}",
          body: "{}",
        };
      default:
        return {
          type,
          label: type,
        };
    }
  };

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();
      const type = event.dataTransfer.getData("application/reactflow");
      if (!type) return;

      // position calc: offset to align in canvas area (tweak if needed)
      const position = { x: event.clientX - 250, y: event.clientY - 40 };
      const newNode = {
        id: Date.now().toString(),
        type: "default",
        position,
        data: getDefaultData(type),
      };

      setNodes((nds) => [...nds, newNode]);
    },
    [setNodes]
  );

  const onDragOver = useCallback((event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
  }, []);

  // KEYDOWN: Delete, Backspace, plus Ctrl/Cmd Z / Y
  const onKeyDown = useCallback(
    (event) => {
      const activeTag = document.activeElement.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") return;

      // Undo / Redo: Ctrl/Cmd+Z, Ctrl/Cmd+Y, Shift+Ctrl/Cmd+Z
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo(); // Shift+Ctrl+Z = redo
        else undo();
        return;
      }
      if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
        return;
      }

      // Delete selected nodes
      if (event.key === "Delete" || event.key === "Backspace") {
        setNodes((nds) => {
          const selectedIds = nds.filter((n) => n.selected).map((n) => n.id);
          if (selectedIds.length === 0) return nds;
          // remove nodes that are selected
          const newNodes = nds.filter((n) => !selectedIds.includes(n.id));
          // also remove edges referencing deleted nodes
          setEdges((eds) => eds.filter((e) => !selectedIds.includes(e.source) && !selectedIds.includes(e.target)));
          return newNodes;
        });
      }
    },
    [setNodes, setEdges, undo, redo]
  );

  // ---------- NODE CLICK / FORM ----------
  const onNodeClick = (event, node) => {
    setSelectedNode(node);
    setFormData({ ...node.data });
  };

  const handleFormChange = (field, value) => {
    setFormData((f) => ({ ...f, [field]: value }));
  };

  const handleSave = () => {
    if (!selectedNode) return;

    setNodes((nds) =>
      nds.map((n) => {
        if (n.id !== selectedNode.id) return n;

        let label = n.data.label;
        if (n.data.type === "start") {
          label = `📞 Start → ${formData.wavFile || "No File"}`;
        } else if (n.data.type === "end") {
          label = `📴 End → ${formData.wavFile || "No File"}`;
        } else if (n.data.type === "gather") {
          label = `🎹 Gather (${formData.menuName || "menu"}) → ${formData.wavFile || "No File"}`;
        } else if (n.data.type === "nodes") {
          label = `${formData.label || "📂 Input Node"} → ${formData.ext || ""}`;
        } else if (n.data.type === "api") {
          label = `🌐 API → ${formData.method || "GET"} ${formData.url || ""}`;
        }

        return {
          ...n,
          data: {
            ...n.data,
            ...formData,
            label,
          },
        };
      })
    );

    setSelectedNode(null);
  };

  const handleCancel = () => setSelectedNode(null);

  // Edge double click label edit
  const onEdgeDoubleClick = (event, edge) => {
    event.stopPropagation();
    const newLabel = prompt("Enter edge label:", edge.label || "Press X");
    if (newLabel !== null) {
      setEdges((eds) => eds.map((e) => (e.id === edge.id ? { ...e, label: newLabel } : e)));
    }
  };

  // ---------- SAVE / LOAD (download/upload JSON) ----------
  const handleSaveFlow = () => {
    const flowData = { nodes, edges };
    const blob = new Blob([JSON.stringify(flowData, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ivr-flow.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadFlow = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";

    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (parsed.nodes && parsed.edges) {
            // apply without pushing extra history entries
            preventPushRef.current = true;
            setNodes(parsed.nodes);
            setEdges(parsed.edges);
            // set history so undo/redo will start from loaded state
            const s = snapshot(parsed.nodes, parsed.edges);
            historyRef.current = [s];
            historyIndexRef.current = 0;
            setTimeout(() => (preventPushRef.current = false), 0);
            alert("✅ Flow loaded successfully!");
          } else {
            alert("❌ Invalid flow file!");
          }
        } catch (err) {
          alert("❌ Error loading file: " + err.message);
        }
      };

      reader.readAsText(file);
    };

    input.click();
  };

  // ---------- EXPORT ----------
  const handleExport = (type) => {
    if (type === "json") exportJson(nodes, edges);
    if (type === "pythonApi") exportPythonApi(nodes, edges);
    if (type === "VXML") exportVXML(nodes, edges);
  };

  // Close export menu on outside click
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // ---------- RENDER ----------
  return (
    <ReactFlowProvider>
      <div className="app-container" onKeyDown={onKeyDown} tabIndex={0}>
        <div className="sidebar">
          <Sidebar />
        </div>

        <div className="flow-container" onDrop={onDrop} onDragOver={onDragOver}>
          {/* Toolbar */}
          <div className="top-toolbar">
            <button onClick={handleSaveFlow}>💾 Save Flow</button>
            <button onClick={handleLoadFlow}>📂 Load</button>
            <button onClick={undo}>↩ Undo</button>
            <button onClick={redo}>↪ Redo</button>
          </div>

          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeClick}
            onEdgeDoubleClick={onEdgeDoubleClick}
            fitView

            
          >
            <Background />
            <MiniMap
              style={{
                position: "absolute",
                zIndex: 9999,
                right: 20,
                bottom: 20,
                background: "rgba(0,0,0,0.7)",
                border: "1px solid #555",
                borderRadius: "10px",
              }}
            />
            <Controls />
          </ReactFlow>

          {selectedNode && (
            <div className="node-edit-panel">
              <h3>{["back"].includes(formData.type) ? "Node Details" : "Edit Node"}</h3>

              {["start", "end", "gather"].includes(formData.type) && (
                <>
                  <label>WAV File:</label>
                  <input
                    type="file"
                    accept=".wav"
                    onChange={(e) => handleFormChange("wavFile", e.target.files[0]?.name || "")}
                  />
                  <div style={{ marginBottom: 10 }}>Selected: {formData.wavFile || "None"}</div>
                </>
              )}

              {formData.type === "gather" && (
                <>
                  <label>Menu Name:</label>
                  <input type="text" value={formData.menuName || ""} onChange={(e) => handleFormChange("menuName", e.target.value)} />
                </>
              )}

              {formData.type === "nodes" && (
                <>
                  <label>Node Label:</label>
                  <input type="text" value={formData.label || ""} onChange={(e) => handleFormChange("label", e.target.value)} />
                  <label>Skill ID:</label>
                  <input type="text" value={formData.ext || ""} onChange={(e) => handleFormChange("ext", e.target.value)} />
                </>
              )}


            {formData.type === "loop" && (
  <>
    <label>Number of Repeats:</label>
    <input
      type="number"
      value={formData.maxRetries || 3}
      min={1}
      onChange={(e) => handleFormChange("maxRetries", Number(e.target.value))}
    />

    <label>
      <input
        type="checkbox"
        checked={formData.disconnectOnFail || false}
        onChange={(e) => handleFormChange("disconnectOnFail", e.target.checked)}
      />
      Disconnect if max retries exceeded
    </label>

    <div style={{ marginTop: 10 }}>
      <button onClick={handleSave}>Save</button>
      <button onClick={handleCancel}>Cancel</button>
    </div>
  </>
)}

              {/* API node editor */}
               {formData.type === "api" && (
  <>
    <label>URL:</label>
    <input
      type="text"
      value={formData.url || ""}
      onChange={(e) => handleFormChange("url", e.target.value)}
    />

    <label>Method:</label>
    <select
      value={formData.method || "GET"}
      onChange={(e) => handleFormChange("method", e.target.value)}
    >
      <option>GET</option>
      <option>POST</option>
      <option>PUT</option>
      <option>DELETE</option>
      <option>PATCH</option>
    </select>

    <label>Headers (JSON):</label>
    <textarea
      rows={3}
      value={formData.headers || "{}"}
      onChange={(e) => handleFormChange("headers", e.target.value)}
    />

    <label>Body (JSON):</label>
    <textarea
      rows={4}
      value={formData.body || "{}"}
      onChange={(e) => handleFormChange("body", e.target.value)}
    />

    <div style={{ marginTop: 8 }}>
      <button
        onClick={async () => {
          try {
            const url = formData.url?.trim();
            if (!url) {
              alert("Please enter a URL to test");
              return;
            }

            let headers = {};
            try {
              headers = JSON.parse(formData.headers || "{}");
            } catch {
              alert("Invalid headers JSON");
              return;
            }

            let body;
            if (["POST", "PUT", "PATCH"].includes((formData.method || "GET").toUpperCase())) {
              body = formData.body && formData.body.trim() ? formData.body : undefined;
            }

            const res = await fetch(url, {
              method: (formData.method || "GET").toUpperCase(),
              headers,
              body: body,
            });

            const contentType = res.headers.get("content-type") || "";
            let resultText;
            if (contentType.includes("application/json")) {
              const json = await res.json();
              resultText = JSON.stringify(json, null, 2);
            } else {
              resultText = await res.text();
            }

            setApiTestResponse({
              status: res.status,
              data: resultText,
            });
          } catch (err) {
            setApiTestResponse({
              status: "Error",
              data: err.message,
            });
          }
        }}
      >
        ▶ Test API
      </button>
    </div>

    {apiTestResponse && (
      <div style={{
        marginTop: '10px',
        background: '#111',
        color: 'rgba(247, 246, 245, 1)',
        padding: '10px',
        borderRadius: '6px',
        fontFamily: 'monospace',
        fontSize: '13px',
        whiteSpace: 'pre-wrap',
        maxHeight: '200px',
        overflow: 'auto',
        border: '1px solid #333'
      }}>
        <strong>Status:</strong> {apiTestResponse.status}
        <pre style={{ marginTop: '5px' }}>{apiTestResponse.data}</pre>
      </div>
    )}
  </>
)}

              {formData.type === "back" && (
                <div className="node-description">
                  <p>
                    <strong>Type:</strong> Back Node
                  </p>
                  <p>
                    This node allows the caller to return to the previous menu or step in the IVR flow. It is useful for giving users a way to navigate back without hanging up or restarting the call.
                  </p>
                </div>
              )}

              {formData.type === "start" && (
                <div className="node-description">
                  <p>
                    <strong>Type:</strong> Start Node
                  </p>
                  <p>The entry point of the IVR flow. When a call connects, this node triggers the beginning of the call session and can play a welcome message or initial instructions to the caller.</p>
                </div>
              )}

              {formData.type === "end" && (
                <div className="node-description">
                  <p>
                    <strong>Type:</strong> End Node
                  </p>
                  <p>This node ends the call session and disconnects the caller. Use it to gracefully terminate the call after completing the IVR steps or providing the requested information.</p>
                </div>
              )}

              {formData.type === "gather" && (
                <div className="node-description">
                  <p>
                    <strong>Type:</strong> Gather Node
                  </p>
                  <p>This node plays a menu prompt to the caller and collects DTMF input. Based on the input, it routes the call to the next step, such as another menu, transfer, or action node. Useful for multi-option menus.</p>
                </div>
              )}

              {formData.type === "nodes" && (
                <div className="node-description">
                  <p>
                    <strong>Type:</strong> Transfer Node
                  </p>
                  <p>This node transfers the caller to a specific skill, extension, or agent. It is commonly used to route calls to human agents or specialized departments after menu selection or input collection.</p>
                </div>
              )}

              {/* Buttons only if editable fields exist */}
              {["start", "end", "gather", "nodes", "api"].includes(formData.type) && (
                <div>
                  <button onClick={handleSave}>Save</button>
                  <button onClick={handleCancel}>Cancel</button>
                </div>
              )}

              {/* Close button for description-only nodes */}
              {formData.type === "back" && (
                <div>
                  <button onClick={handleCancel}>Close</button>
                </div>
              )}
            </div>
          )}

          <div className="export-dropdown" ref={dropdownRef}>
            <button className="export-toggle" onClick={() => setOpen((p) => !p)}>
              Export <span className={`arrow ${open ? "down" : "right"}`}>▶</span>
            </button>
            {open && (
              <div className="export-menu">
                <button
                  onClick={() => {
                    handleExport("json");
                    setOpen(false);
                  }}
                >
                  Export JSON
                </button>
                <button
                  onClick={() => {
                    handleExport("pythonApi");
                    setOpen(false);
                  }}
                >
                  Export Python (API)
                </button>
                <button
                  onClick={() => {
                    handleExport("VXML");
                    setOpen(false);
                  }}
                >
                  Export VXML
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </ReactFlowProvider>
  );
}