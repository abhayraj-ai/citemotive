// Local disposable harness only; excluded from the application route graph.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SharedReport } from "../app/ui/shared-report";
import "../app/globals.css";
createRoot(document.getElementById("root")!).render(<StrictMode><div className="fixture-banner">SYNTHETIC ACCESS TEST — invented data only</div><SharedReport reportId={window.location.pathname.split("/").at(-1)!}/></StrictMode>);
