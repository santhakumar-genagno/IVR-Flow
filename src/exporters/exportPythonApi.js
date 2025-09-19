export const exportPythonApi = (nodes, edges) => {
  const nodeMap = {};
  const promptVars = [];

  // 🔑 Identify Start, End, and Transfer nodes
  const startNode = nodes.find((n) => n.data.type === "start");
  const endNode = nodes.find((n) => n.data.type === "end");
  const transferNode = nodes.find((n) => n.data.type === "play"); // or your "transfer" node type

  const welcomeFile = startNode?.data.wavFile || "welcome.wav";
  const thankYouFile = endNode?.data.wavFile || "thankyou.wav";
  const transferFile = transferNode?.data.wavFile || "transfer_sample.wav";

  nodes.forEach((node) => {
    nodeMap[node.id] = {
      id: node.id,
      label: node.data.label,
      wav: node.data.wavFile || null,
      type:
        node.data.type === "gather"
          ? "gather"
          : node.data.type === "back"
          ? "back"
          : "other",
      menuName: node.data.menuName || node.id,
      ext: node.data.ext || null, // ✅ transfer/skill id
    };

    if (node.data.wavFile && node.data.type === "gather") {
      const promptVar =
        node.data.promptVar ||
        (node.data.menuName?.toUpperCase() || node.data.type.toUpperCase()) +
          "_PROMPT";
      promptVars.push({ var: promptVar, file: node.data.wavFile });
      nodeMap[node.id].promptVar = promptVar;
    }
  });

  // Build menu config dynamically
  const menuConfig = {};
  nodes.forEach((node) => {
    if (nodeMap[node.id].type === "gather") {
      const menuName = nodeMap[node.id].menuName || node.id;
      const promptVar = nodeMap[node.id].promptVar || "MAIN_PROMPT";
      
      menuConfig[menuName] = { prompt: promptVar, actions: {} };

      edges
        .filter((e) => e.source === node.id)
        .forEach((edge) => {
          const targetNode = nodeMap[edge.target];
          let actionType = "transfer";
          let actionTarget = targetNode?.ext || edge.target;

          if (targetNode?.type === "gather") {
            actionType = "submenu";
            actionTarget = targetNode.menuName;
          }

          // ✅ Back node handling added here
          if (targetNode?.type === "back" || edge.label?.toLowerCase().includes("back")) {
            actionType = "back";
            // find parent gather menu for this back node
            const parentEdge = edges.find((e2) => e2.target === node.id);
            actionTarget = parentEdge
              ? nodeMap[parentEdge.source]?.menuName || "main"
              : "main";
          }

          const key = edge.label ? edge.label.replace("Press ", "").trim() : "?";
          menuConfig[menuName].actions[key] = { [actionType]: actionTarget };
        });
    }
  });

  const pyMenuConfigStr = JSON.stringify(menuConfig, null, 4)
    .replace(/"(\w+_PROMPT)"/g, "$1")
    .replaceAll('"', "'");

  const promptDeclarations = promptVars
    .map((p) => `${p.var} = PROMPT_PATH + "${p.file}"`)
    .join("\n");

  // ✅ Generate final Python file dynamically
  const pythonTemplate = `
import requests
from datetime import datetime

API_ENDPOINT = "http://192.168.9.152:8000/api/call-logs"

# ---------------- PROMPTS ----------------
PROMPT_PATH = "/usr/local/freeswitch/sounds/"
WELCOME_PROMPT = PROMPT_PATH + "${welcomeFile}"
THANK_YOU_PROMPT = PROMPT_PATH + "${thankYouFile}"
TRANSFER_PROMPT = PROMPT_PATH + "${transferFile}"
${promptDeclarations}

# ---------------- API HELPER ----------------
def insert_call_log(data):
    try:
        payload = {
            "session_id": data['session_id'],
            "ani": data['ani'],
            "dnis": data['dnis'],
            "call_start": data['call_start'].isoformat(),
            "call_end": data['call_end'].isoformat(),
            "duration": data['duration'],
            "dtmf_pressed": data['dtmf_pressed']
        }
        response = requests.post(API_ENDPOINT, json=payload)
        if response.status_code in [200, 201]:
            print("✅ Call log stored via API successfully.")
        else:
            print(f"❌ API call failed: {response.status_code} {response.text}")
    except Exception as e:
        print(f"❌ Error calling API: {e}")

# ---------------- MENU CONFIG ----------------
menu_config = ${pyMenuConfigStr}

# ---------------- MENU HANDLER ----------------
def get_digit_with_retries(session, prompt, max_retries=3):
    retries = 0
    while retries < max_retries:
        digit = session.playAndGetDigits(1, 1, 1, 8000, "#", prompt, THANK_YOU_PROMPT, "[0-9]")
        print(f"🎯 Digit received: {digit}")
        if digit:
            return digit
        retries += 1
    session.streamFile(THANK_YOU_PROMPT)
    session.hangup()
    return None

def run_menu(session, menu_name):
    menu = menu_config.get(menu_name)
    if not menu:
        session.streamFile(THANK_YOU_PROMPT)
        session.hangup()
        return "NA"

    digit = get_digit_with_retries(session, menu['prompt'])
    if not digit:
        return "NA"

    action = menu['actions'].get(digit)
    if not action:
        session.streamFile(THANK_YOU_PROMPT)
        session.hangup()
        return digit

    if 'transfer' in action:
        session.streamFile(TRANSFER_PROMPT)
        session.transfer(action['transfer'], "XML", "default")
        return digit
    elif 'submenu' in action:
        return run_menu(session, action['submenu'])
    elif 'back' in action:
        return run_menu(session, action['back'])
    else:
        session.streamFile(THANK_YOU_PROMPT)
        session.hangup()
        return digit

# ---------------- MAIN HANDLER ----------------
def handler(session, args):
    session.answer()
    start_time = datetime.now()
    session.streamFile(WELCOME_PROMPT)
    main_digit = run_menu(session, 'main')
    if not main_digit:
        main_digit = "NA"
    end_time = datetime.now()
    duration = (end_time - start_time).seconds

    call_data = {
        "session_id": session.get_uuid(),
        "ani": session.getVariable("caller_id_number"),
        "dnis": session.getVariable("destination_number"),
        "call_start": start_time,
        "call_end": end_time,
        "duration": duration,
        "dtmf_pressed": main_digit
    }
    insert_call_log(call_data)
`;

  const blob = new Blob([pythonTemplate], { type: "text/x-python" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ivr_apipython.py";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};