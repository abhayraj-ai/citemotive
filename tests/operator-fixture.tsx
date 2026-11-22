// Browser-only fixture entry. Not imported by any application route or build.
import { createRoot } from "react-dom/client";
import { OperatorWorkspace } from "../app/ui/operator-workspace";
import "../app/globals.css";
createRoot(document.getElementById("root")!).render(<><div className="fixture-banner">SYNTHETIC TEST WORKSPACE — isolated disposable data, not a hosted identity or real customer</div><main className="shell operator-main"><h1 style={{fontSize:32}}>Citemotive delivery test</h1><OperatorWorkspace/></main></>);
