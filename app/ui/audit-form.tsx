import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function AuditForm(){return <div className="audit-form"><p className="field-help">Live website audits are not open yet. Explore the included fictional example to see the checks and their evidence.</p><Button asChild className="primary-cta"><Link href="/demo">Run the example checks <ArrowRight size={18}/></Link></Button></div>;}
