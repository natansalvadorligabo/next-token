import "./styles.css";

// Picks the page for the URL: #diagnostics opens the speed check (issue #4), anything else the app.
// Each page starts its own model worker, so switching between them reloads.
const isDiagnostics = (): boolean => window.location.hash === "#diagnostics";
const openedDiagnostics = isDiagnostics();

window.addEventListener("hashchange", () => {
  if (isDiagnostics() !== openedDiagnostics) window.location.reload();
});

if (openedDiagnostics) void import("./diagnostics/diagnostics-page");
else void import("./main");
