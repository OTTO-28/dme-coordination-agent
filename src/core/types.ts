/**
 * Domain types for one DME coordination case.
 *
 * Everything in src/core is pure: no I/O, no clock, no LLM. The case state is
 * rebuilt by folding the event log through `reduce`, and `decide` maps a state
 * plus the current time to the work that should be in flight.
 */
import type {
  NoteCriterion,
  NoteFindings,
  OrderFields,
  PatientCallFacts,
  PcpCallFacts,
  SupplierCallFacts,
} from "./facts";

export type Iso = string;
export type Tri = "yes" | "no" | "unknown";

/** Who produced an event. The UI colours the timeline by this. */
export type Actor = "policy" | "system" | "llm" | "world" | "human";

export const HCPCS = "K0001";

// ── Intake ────────────────────────────────────────────────────────────────

export interface Intake {
  patient: {
    name: string;
    age: number;
    address: string;
    zip: string;
    phone: string;
    coverage: string;
    hasSupplemental: boolean;
    /** Collected at intake; the system refuses to contact without them. */
    consent: { aiCalls: boolean; sms: boolean; hipaaAuthorization: boolean };
  };
  equipment: { description: string; hcpcs: string };
  pcp: { name: string; practice: string; phone: string };
  status: string;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  phone: string;
  address: string;
  zip: string;
}

// ── Parties and calls ─────────────────────────────────────────────────────

export type Party =
  | { kind: "supplier"; id: string }
  | { kind: "pcp" }
  | { kind: "patient" };

export type SupplierPurpose = "qualify" | "schedule_delivery" | "chase_delivery";
export type PcpPurpose = "request_order" | "nudge_order" | "correct_order";
export type PatientPurpose = "intro" | "confirm_delivery";
export type CallPurpose = SupplierPurpose | PcpPurpose | PatientPurpose;

export type Disposition = "answered" | "voicemail" | "no_answer" | "failed";

export interface CallRecord {
  callId: string;
  party: Party;
  purpose: CallPurpose;
  attempt: number;
  startedAt: Iso;
  disposition?: Disposition;
  extracted?: boolean;
}

// ── Tracks ────────────────────────────────────────────────────────────────

export type SupplierStatus =
  | "untried"
  | "in_call"
  | "retry"
  | "qualified"
  | "disqualified"
  | "failed";

export interface SupplierState extends DirectoryEntry {
  distanceKm: number;
  status: SupplierStatus;
  attempts: number;
  nextAttemptAt?: Iso;
  facts: Partial<SupplierCallFacts>;
  /** Why code disqualified or failed this supplier. */
  reason?: string;
}

export type OrderStage =
  | "not_started"
  | "contacting_office"
  | "awaiting_documents"
  | "valid"
  | "needs_correction";

export interface OrderTrack {
  stage: OrderStage;
  inCall: boolean;
  /** Calls placed to the office so far. Keys the next call. */
  calls: number;
  /** Consecutive calls that reached nobody. */
  officeAttempts: number;
  nextOfficeCallAt?: Iso;
  office: { contactName?: string; faxNumber?: string };
  /** Business days the office last said it needs. */
  promisedBusinessDays?: number;
  /** A packet the policy wants sent and that has not gone out yet. */
  packetDue: boolean;
  packetsSent: number;
  nudges: number;
  /** Set when a broken commitment calls for a nudge call. */
  nudgeDue: boolean;
  corrections: number;
  correctionDue: boolean;
  patientLeverUsed: boolean;
  signedOrder?: { documentId: string; fields?: OrderFields; defects?: string[] };
  visitNote?: { documentId: string; findings?: NoteFindings; missing?: NoteCriterion[] };
}

export interface PatientTrack {
  intro: "pending" | "done";
  inCall: boolean;
  /** Calls placed to the patient so far. Keys the next call. */
  calls: number;
  /** Consecutive intro calls that reached nobody. */
  attempts: number;
  nextAttemptAt?: Iso;
  facts: Partial<PatientCallFacts>;
  /** Milestone texts already sent, by kind. */
  sms: { kind: SmsKind; at: Iso; body: string }[];
}

export type HandoffStage =
  | "idle"
  | "packet_sent"
  | "scheduled"
  | "checking_delivery"
  | "chasing"
  | "delivered";

export interface HandoffTrack {
  stage: HandoffStage;
  supplierId?: string;
  inCall: boolean;
  packetsSent: number;
  scheduleAttempts: number;
  chaseAttempts: number;
  confirmAttempts: number;
  nextCallAt?: Iso;
  deliveryDate?: Iso;
  reschedules: number;
  /** Number of suppliers that have failed after hand-off. Keys actions. */
  round: number;
}

export type SmsKind =
  | "case_started"
  | "missed_call"
  | "supplier_found"
  | "order_signed"
  | "please_call_doctor"
  | "delivery_scheduled"
  | "supplier_changed"
  | "delivered";

// ── Commitments and escalations ───────────────────────────────────────────

export type CommitmentKind =
  | "return_signed_order"
  | "deliver_equipment"
  | "call_back";

export interface Commitment {
  id: string;
  by: Party;
  kind: CommitmentKind;
  description: string;
  madeAt: Iso;
  dueAt: Iso;
  status: "open" | "kept" | "broken" | "void";
  sourceCallId?: string;
}

export type EscalationKind =
  | "no_supplier"
  | "pcp_unreachable"
  | "order_stalled"
  | "order_defective"
  | "patient_unreachable"
  | "weight_exceeds_code"
  | "consent_missing"
  | "system_error";

export interface Escalation {
  id: string;
  kind: EscalationKind;
  raisedAt: Iso;
  status: "open" | "resolved";
  brief: {
    summary: string;
    tried: string[];
    decisionNeeded: string;
    options: string[];
  };
  resolution?: { choice: string; at: Iso };
}

// ── Case state ────────────────────────────────────────────────────────────

export interface CaseState {
  caseId: string;
  openedAt: Iso;
  /** Time of the latest event folded in. */
  asOf: Iso;
  status: "open" | "delivered";
  intake: Intake;
  suppliers: Record<string, SupplierState>;
  /** Supplier ids, nearest to the patient first. */
  callOrder: string[];
  primaryId: string | null;
  backupId: string | null;
  order: OrderTrack;
  patient: PatientTrack;
  handoff: HandoffTrack;
  commitments: Commitment[];
  escalations: Escalation[];
  calls: Record<string, CallRecord>;
  /** Effects that failed for good. The policy turns these into an escalation. */
  failedActions: { key: string; error: string }[];
}

// ── Events (facts that happened) ──────────────────────────────────────────

export type CaseEvent =
  | { type: "case.opened"; caseId: string; intake: Intake; directory: DirectoryEntry[] }
  | { type: "call.started"; callId: string; party: Party; purpose: CallPurpose; attempt: number }
  | { type: "call.ended"; callId: string; disposition: Disposition; transcript: string }
  | { type: "call.facts_extracted"; callId: string; facts: SupplierCallFacts | PcpCallFacts | PatientCallFacts; reader?: string }
  | { type: "fax.sent"; to: Party; packet: PacketKind; documentId: string }
  | { type: "document.received"; documentId: string; kind: "signed_order" | "visit_note"; via: "fax" | "esign" }
  | { type: "document.extracted"; documentId: string; kind: "signed_order"; fields: OrderFields; reader?: string }
  | { type: "document.extracted"; documentId: string; kind: "visit_note"; findings: NoteFindings; reader?: string }
  | { type: "sms.sent"; kind: SmsKind; body: string }
  | { type: "commitment.broken"; commitmentId: string }
  | { type: "supplier.failed"; supplierId: string; reason: string }
  | { type: "escalation.raised"; escalation: Escalation }
  | { type: "escalation.resolved"; escalationId: string; choice: string }
  | { type: "delivery.confirmed"; source: "patient" | "supplier" }
  | { type: "system.action_failed"; key: string; error: string };

export type PacketKind = "order_request" | "order_correction" | "supplier_handoff";

/** An event as stored: the fact plus when it happened and who produced it. */
export interface StoredEvent {
  seq: number;
  at: Iso;
  actor: Actor;
  event: CaseEvent;
}

// ── Actions (work the policy wants done) ──────────────────────────────────

export type Action =
  | { kind: "call"; party: Party; purpose: CallPurpose; attempt: number; brief: Record<string, unknown> }
  | { kind: "extract_call"; callId: string }
  | { kind: "send_fax"; to: Party; packet: PacketKind; details: Record<string, unknown> }
  | { kind: "extract_document"; documentId: string; docKind: "signed_order" | "visit_note" }
  | { kind: "send_sms"; sms: SmsKind; facts: Record<string, unknown> }
  | { kind: "wake"; reason: string };

export interface PlannedAction {
  /** Stable identity. The engine inserts each key at most once per case. */
  key: string;
  dueAt: Iso;
  action: Action;
}

export interface Decision {
  /** Decisions the policy records as facts (broken commitments, escalations…). */
  events: CaseEvent[];
  /** The complete set of policy work that should be pending right now. */
  actions: PlannedAction[];
}
