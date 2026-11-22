// Explicit local demo: no existing database or readiness flag is changed.
import { fileURLToPath } from "node:url";
import { stopLocalDemo } from "./local-demo-plugin.mjs";
process.env.CITEMOTIVE_LOCAL_DEMO="1";
if(process.argv.includes("--lose-next-audit-ack"))process.env.CITEMOTIVE_DEMO_LOSE_ACK="1";
process.argv=[process.execPath,fileURLToPath(new URL("./run-framework.mjs",import.meta.url)),"dev","--hostname","127.0.0.1","--port","5174"];
await import("./run-framework.mjs");
// This entrypoint owns only this local preview process and its temporary DB.
let stopping=false;
for(const signal of ["SIGINT","SIGTERM"]){process.removeAllListeners(signal);process.once(signal,()=>{if(stopping)return;stopping=true;void stopLocalDemo().then(()=>process.exit(0),()=>process.exit(1));});}
