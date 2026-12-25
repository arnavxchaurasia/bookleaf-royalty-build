export enum AnomalyCode {
  OVER_PAYMENT = "OVER_PAYMENT",
  PENDING_MISMATCH = "PENDING_MISMATCH",
  UNRECOGNIZED_STATUS = "UNRECOGNIZED_STATUS",
  MISSING_REFERENCE_DATE = "MISSING_REFERENCE_DATE",
}

export interface Anomaly {
  readonly code: AnomalyCode;
  readonly message: string;
  readonly bookKey?: string;
}
