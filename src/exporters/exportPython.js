export const exportPython = (nodes, edges) => {
  const nodeMap = {};
  nodes.forEach((node) => {
    nodeMap[node.id] = {
      id: node.id,
      label: node.data.label,
      wav: node.data.wavFile || null,
      type: node.data.type === "gather" ? "gather" : "other",
      menuName: node.data.menuName || node.id,
      ext: node.data.ext || null,
    };
  });

  // Build menu config
  const menuConfig = {};
  nodes.forEach((node) => {
    if (nodeMap[node.id].type === "gather") {
      const menuName = nodeMap[node.id].menuName || node.id;
      const promptVar = menuName.toUpperCase() + "_PROMPT";
      menuConfig[menuName] = { prompt: promptVar, actions: {} };

      edges
        .filter((e) => e.source === node.id)
        .forEach((edge) => {
          const targetNode = nodeMap[edge.target];
          let actionType = "transfer";
          let actionTarget = edge.target;

          if (targetNode.type === "gather") {
            actionType = "submenu";
            actionTarget = targetNode.menuName;
          } else if (targetNode.ext) {
            actionType = "transfer";
            actionTarget = targetNode.ext;
          }

          if (edge.label?.toLowerCase().includes("back")) {
            actionType = "back";
            actionTarget = "main";
          }

          const key = edge.label ? edge.label.replace("Press ", "").trim() : "?";
          menuConfig[menuName].actions[key] = { [actionType]: actionTarget };
        });
    }
  });

  // Convert to Python style string
  const pyMenuConfigStr = JSON.stringify(menuConfig, null, 4)
    .replace(/"(\w+_PROMPT)"/g, "$1")
    .replaceAll('"', "'");

  // Python template
  const pythonTemplate = `
import psycopg2
from datetime import datetime

# ---------------- CONFIG ----------------
# DATABASE_URL = "host=192.168.9.152 dbname=agnocon user=postgres password='Admin@123'"
PROMPT_PATH = "/usr/local/freeswitch/sounds/"
WELCOME_PROMPT = PROMPT_PATH + "welcome.wav"
MAIN_MENU_PROMPT = PROMPT_PATH + "menu.wav"
SALES_MENU_PROMPT = PROMPT_PATH + "sales_menu.wav"
SUPPORT_MENU_PROMPT = PROMPT_PATH + "support_menu.wav"
TRANSFER_PROMPT = PROMPT_PATH + "transfer_sample.wav"
THANK_YOU_PROMPT = PROMPT_PATH + "thankyou.wav"

# ---------------- DB HELPER ----------------
def insert_call_log(data):
    conn = None
    try:
        conn = psycopg2.connect(DATABASE_URL)
        cur = conn.cursor()
        cur.execute("""
        INSERT INTO ivr_calls (session_id, ani, dnis, call_start, call_end, duration, dtmf_pressed)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            data['session_id'], data['ani'], data['dnis'],
            data['call_start'], data['call_end'], data['duration'], data['digit']
        ))
        conn.commit()
        cur.close()
    except Exception as e:
        print(f"? Database error: {e}")
    finally:
        if conn:
            conn.close()

# ---------------- MENU CONFIG ----------------
menu_config = ${pyMenuConfigStr}

# ---------------- MENU HANDLER ----------------
def get_digit_with_retries(session, prompt, max_retries=3):
    retries = 0
    while retries < max_retries:
        digit = session.playAndGetDigits(1, 1, 1, 8000, "#", prompt, THANK_YOU_PROMPT, "[0-9]")
        print(f"?? Digit received: {digit}")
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
        "digit": main_digit
    }
    insert_call_log(call_data)
`;

  // Download
  const blob = new Blob([pythonTemplate], { type: "text/x-python" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ivr_flow.py";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
