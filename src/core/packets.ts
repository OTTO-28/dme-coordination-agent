/**
 * The paperwork we send. Built by code from the case file, so the billing
 * code and patient details on the order are right before a human ever sees it.
 */
import { NOTE_CRITERIA } from "./facts";
import { CRITERION_TEXT } from "./rules/order";
import { isoDate } from "./time";
import { HCPCS, type CaseState, type Iso, type PacketKind } from "./types";

export function buildPacket(
  s: CaseState,
  packet: PacketKind,
  details: Record<string, unknown>,
  now: Iso,
) {
  const { patient, pcp, equipment } = s.intake;

  if (packet === "supplier_handoff")
    return {
      title: "DME order hand-off",
      to: details.supplierName,
      patient: { name: patient.name, address: patient.address, phone: patient.phone, coverage: patient.coverage },
      item: { description: equipment.description, hcpcs: HCPCS, quantity: 1 },
      attached: { signedOrder: details.orderDocumentId, visitNote: details.noteDocumentId },
      ask: [
        `Confirm you will supply and bill ${HCPCS}, not a substitute.`,
        "Confirm you accept Medicare assignment for all 13 rental months.",
        "Give a delivery date.",
      ],
    };

  return {
    title:
      packet === "order_correction"
        ? "Correction needed: Standard Written Order"
        : "Request for signature: Standard Written Order",
    to: { practice: pcp.practice, attention: details.attention, fax: details.faxNumber },
    // Pre-filled so the doctor only has to check and sign.
    standardWrittenOrder: {
      beneficiaryName: patient.name,
      orderDate: isoDate(now),
      itemDescription: "Standard manual wheelchair",
      hcpcs: HCPCS,
      quantity: 1,
      practitionerName: pcp.name,
      signature: "REQUIRED: handwritten or electronic, entered by the practitioner. Stamps are not accepted.",
    },
    alsoNeeded: {
      what: "The visit note from the recent appointment",
      mustShow: NOTE_CRITERIA.map((c) => CRITERION_TEXT[c]),
    },
    problemsFound: { order: details.defects ?? [], visitNote: details.missing ?? [] },
    authorisation: "Patient's signed HIPAA authorisation is attached.",
    returnTo: "Fax back to this number, or sign online with the link on the cover page.",
  };
}
