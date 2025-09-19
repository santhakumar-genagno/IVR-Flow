export const exportVXML = (nodes, edges) => {
  const nodeMap = {};
  const promptVars = [];

  const startNode = nodes.find((n) => n.data.type === "start");
  const endNode = nodes.find((n) => n.data.type === "end");

  const WELCOME_PROMPT = startNode?.data.wavFile || "Welcome.wav";
  const THANK_YOU_PROMPT = endNode?.data.wavFile || "Thankyou.wav";

  nodes.forEach((node) => {
    const menuName = node.data.menuName || node.data.label || node.id;
    nodeMap[node.id] = {
      id: node.id,
      type: node.data.type,
      label: node.data.label || node.id,
      menuName: menuName,
      ext: node.data.ext || null,
      wav: node.data.wavFile || null,
    };

    if (node.data.type === "gather" && node.data.wavFile) {
      const promptVar =
        node.data.promptVar || (menuName.toUpperCase() || "MAIN") + "_PROMPT";
      promptVars.push({ var: promptVar, file: node.data.wavFile });
      nodeMap[node.id].promptVar = promptVar;
    }
  });

  const menuConfig = {};
  nodes.forEach((node) => {
    if (nodeMap[node.id].type === "gather" || nodeMap[node.id].type === "start" || nodeMap[node.id].type === "default") {
      const menuName = nodeMap[node.id].menuName;
      const promptVar = nodeMap[node.id].promptVar || "MAIN_PROMPT";
      menuConfig[menuName] = { prompt: promptVar, actions: {} };

      edges.filter((e) => e.source === node.id).forEach((edge) => {
        const target = nodeMap[edge.target];
        let actionType = "transfer";
        let actionTarget = target?.menuName || edge.target;

        if (target?.type === "gather") {
          actionType = "submenu";
          actionTarget = target.menuName;
        }

        if (target?.type === "back" || edge.label?.toLowerCase().includes("back")) {
          actionType = "back";
          const parentEdge = edges.find((e2) => e2.target === node.id);
          actionTarget = parentEdge ? nodeMap[parentEdge.source]?.menuName || "MainMenu" : "MainMenu";
        }

        const key = edge.label ? edge.label.replace("Press ", "").trim() : "?";
        menuConfig[menuName].actions[key] = { type: actionType, target: actionTarget };
      });
    }
  });

  let vxml = `<?xml version="1.0" encoding="UTF-8"?>\n<vxml version="2.1">\n\n`;

  // Global variables
  vxml += `  <var name="api_endpoint" expr="'http://192.168.9.152:8000/api/call-logs'"/>\n`;
  vxml += `  <var name="dtmf_pressed" expr="'NA'"/>\n`;
  vxml += `  <var name="WELCOME_PROMPT" expr="'/usr/local/freeswitch/sounds/${WELCOME_PROMPT}'"/>\n`;
  vxml += `  <var name="THANK_YOU_PROMPT" expr="'/usr/local/freeswitch/sounds/${THANK_YOU_PROMPT}'"/>\n`;
  vxml += `  <var name="TRANSFER_PROMPT" expr="'/usr/local/freeswitch/sounds/transfer_sample.wav'"/>\n`;
  promptVars.forEach((p) => {
    vxml += `  <var name="${p.var}" expr="'/usr/local/freeswitch/sounds/${p.file}'"/>\n`;
  });
  vxml += `\n`;

  // Start form
  const firstMenu = Object.keys(menuConfig)[0] || "MainMenu";
  vxml += `  <form id="MainMenu">\n    <block>\n`;
  vxml += `      <prompt><audio src="\${WELCOME_PROMPT}"/></prompt>\n`;
  vxml += `      <goto next="#${firstMenu}"/>\n`;
  vxml += `    </block>\n  </form>\n\n`;

  // Build dynamic menus
  for (const [menuName, menu] of Object.entries(menuConfig)) {
    vxml += `  <form id="${menuName}">\n`;
    vxml += `    <field name="${menuName}_choice" type="digits?length=1">\n`;
    vxml += `      <prompt><audio src="\${${menu.prompt}}"/></prompt>\n`;
    vxml += `      <filled>\n`;
    vxml += `        <assign name="dtmf_pressed" expr="${menuName}_choice"/>\n`;

    for (const [key, action] of Object.entries(menu.actions)) {
      if (action.type === "transfer") {
        vxml += `        <if cond="${menuName}_choice=='${key}'">\n`;
        vxml += `          <prompt><audio src="\${TRANSFER_PROMPT}"/></prompt>\n`;
        vxml += `          <transfer dest="${action.target}" bridge="true"/>\n`;
        vxml += `        </if>\n`;
      } else if (action.type === "submenu") {
        vxml += `        <if cond="${menuName}_choice=='${key}'">\n`;
        vxml += `          <goto next="#${action.target}"/>\n`;
        vxml += `        </if>\n`;
      } else if (action.type === "back") {
        vxml += `        <if cond="${menuName}_choice=='${key}'">\n`;
        vxml += `          <goto next="#${action.target}"/>\n`;
        vxml += `        </if>\n`;
      }
    }

    vxml += `        <else>\n`;
    vxml += `          <prompt><audio src="\${THANK_YOU_PROMPT}"/></prompt>\n`;
    vxml += `          <goto next="#MainMenu"/>\n`;
    vxml += `        </else>\n`;

    vxml += `      </filled>\n    </field>\n  </form>\n\n`;
  }

  // End call form
  vxml += `  <form id="EndCall">\n    <block>\n`;
  vxml += `      <data src="\${api_endpoint}" method="post" enctype="application/x-www-form-urlencoded" namelist="dtmf_pressed"/>\n`;
  vxml += `      <prompt><audio src="\${THANK_YOU_PROMPT}"/></prompt>\n`;
  vxml += `      <exit/>\n`;
  vxml += `    </block>\n  </form>\n`;

  vxml += `</vxml>`;

  // Download VXML
  const blob = new Blob([vxml], { type: "application/xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ivr_dynamic.vxml";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
