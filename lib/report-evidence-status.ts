export type EvidenceAvailability={
  checkedAt:string;
  sources:Array<{
    kind:"observation"|"improvement"|"outcome"|"audit_finding";
    id:string;
    findingId?:string;
    status:"available"|"missing"|"expired"|"erasure_pending";
    current:boolean|null;
    rawPayload:"within_retention"|"expired_pending_purge"|"purged"|null;
  }>;
};

export function evidenceStatusLabel(source:EvidenceAvailability["sources"][number]){
  const status={available:"Source retained",missing:"Source unavailable",expired:"Source expired",erasure_pending:"Source unavailable — erasure authorized"}[source.status];
  const history=source.current===false?(source.kind==="improvement"?" · historical revision":" · corrected by later evidence"):"";
  const raw=source.rawPayload==="purged"?" · raw response/citations purged":source.rawPayload==="expired_pending_purge"?" · raw response/citations expired; cleanup pending":source.rawPayload==="within_retention"?" · raw-payload retention window open":"";
  return status+history+raw;
}
