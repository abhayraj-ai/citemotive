// Disposable browser harness, never imported by production routes.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PublicAuditView } from "../app/ui/public-audit";
import { InquiryForm } from "../app/ui/inquiry-form";
import "../app/globals.css";
const id=new URLSearchParams(window.location.search).get("auditId")??undefined;
createRoot(document.getElementById("root")!).render(<StrictMode><div className="fixture-banner">SYNTHETIC JOURNEY TEST — invented data; no real customer, scan, email or payment</div>{window.location.pathname==="/inquire"?<main className="shell content-main"><h1>Synthetic pilot inquiry</h1><InquiryForm ready auditId={id}/></main>:<PublicAuditView auditId={window.location.pathname.split("/").at(-1)!}/>}</StrictMode>);
