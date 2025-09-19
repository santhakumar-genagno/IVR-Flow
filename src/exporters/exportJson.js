export const exportJson = (data) => {
  const dataStr = JSON.stringify(data, null, 2); // pretty JSON
  const blob = new Blob([dataStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "ivr_flow.json"; // filename
  a.click();

  URL.revokeObjectURL(url); // cleanup
};

