declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    CM_INTAKE_READY?: string;
    CM_INGRESS?: string;
    CM_REQUEST_SECRET?: string;
    CM_PUBLIC_ORIGIN?: string;
    CM_OPERATOR_READY?: string;
    CM_REPORT_ACCESS_READY?: string;
    CM_AUDIT_READ_READY?: string;
  }
}
