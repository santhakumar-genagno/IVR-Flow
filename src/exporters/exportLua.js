export const exportLua = (nodes, edges) => {
  let luaScript = "-- IVR Flow Lua Export\n\n";
  nodes.forEach((node) => {
    luaScript += `-- Node ${node.id}: ${node.data.label}\n`;
  });
  edges.forEach((edge) => {
    luaScript += `-- Edge ${edge.source} -> ${edge.target} (${edge.label})\n`;
  });

  const blob = new Blob([luaScript], { type: "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ivr_flow.lua";
  a.click();
};
