# Medicare rules for a K0001 standard manual wheelchair (Part B, Chicago IL)

Date checked: 2026-12-19. Scope: Original Medicare Part B, no Medigap, Chicago IL (DME MAC Jurisdiction B = CGS).

Method notes: Most facts come from primary CMS/CGS documents that were read directly. Noridian was unreachable (DNS failure) and eCFR/federalregister.gov blocked automated access, so govinfo was used for the CFR and Federal Register text. CGS pages were fetched with curl because the fetch tool failed on their certificate.

## 1. Standard Written Order (SWO)

- **Elements:** 42 CFR 410.38(d)(1) requires six: (A) beneficiary name or MBI, (B) general description of the item, (C) quantity to be dispensed if applicable, (D) order date, (E) treating practitioner name or NPI, (F) treating practitioner signature.
- **Description:** CGS says it may be a general description ("wheelchair"), a HCPCS code, a HCPCS narrative, or a brand/model number. Separately billed options and accessories should be listed individually, preferably on the same SWO.
- **Who signs:** The "treating practitioner", meaning a physician (SSA 1861(r)(1)), PA, NP or CNS. Signature and date stamps are not allowed (narrow disability exception), and corrections must be initialed/signed and dated by the practitioner.
- **Verbal order:** CGS FAQ (revised 12.01.2025): "For items that do not require a WOPD, a supplier may dispense an item without a written order. However, a SWO must be communicated to the supplier prior to claim submission." State law may be stricter.
- **Who prepares:** CGS FAQ: "For items other than power mobility devices, the supplier may prepare the SWO for the treating practitioner's signature." In practice the supplier drafts and the PCP signs.
- **Order date:** CGS says it should ideally reflect when the order was first communicated to the supplier.
- **New order:** A new order is needed for every purchase or initial rental, any change to the order, a replacement, or a supplier change where the old order cannot be obtained.
- Sources:
  - https://www.govinfo.gov/content/pkg/CFR-2025-title42-vol2/xml/CFR-2025-title42-vol2-sec410-38.xml
  - https://www.cms.gov/files/document/se20007.pdf
  - https://www.cgsmedicare.com/jb/help/faqs/current/swo.html
  - https://www.cgsmedicare.com/jb/pubs/pdf/chpt3.pdf (JB Supplier Manual ch. 3, Fall 2026)
  - https://www.cms.gov/medicare-coverage-database/details/article-details.aspx?articleId=55426

## 2. Face-to-face / WOPD list

- **K0001 is not on the list.** The current CMS list PDF (effective 10/28/2026) was read and K0001 does not appear.
- **Its neighbours now are.** The 30 July 2026 Federal Register notice (91 FR 47972) added K0002, K0003, K0004, K0005, K0006, K0007 and E1161, effective 10/28/2026. K0001 is the only one of the K0001–K0007 bases not listed.
- **For K0001:** No Medicare face-to-face timing rule and no written order before delivery. The SWO is needed before claim submission, and the medical record must support the coverage criteria.
- **If the supplier dispenses a listed code instead** (for example K0003/K0004 lightweight, or K0006 for a patient over 250 lb): a face-to-face encounter (in person or telehealth) within 6 months before the order date, plus the written order before delivery, become conditions of payment. Policy Article A52497 says delivery before the WOPD is denied "even if a WOPD is subsequently obtained".
- The software should branch on the final HCPCS code, not on "manual wheelchair".
- Sources:
  - https://www.cms.gov/files/document/required-face-face-encounter-written-order-prior-delivery-list.pdf
  - https://cms.gov/data-research/monitoring-programs/medicare-fee-service-compliance-programs/medical-review-and-education/dmepos-order-requirements
  - https://www.govinfo.gov/content/pkg/FR-2026-07-30/html/2026-15446.htm
  - https://www.cms.gov/medicare-coverage-database/view/article.aspx?articleid=52497

## 3. Coverage criteria (LCD L33788, revision effective 10/01/2026; Policy Article A52497 R12, effective 10/01/2026)

- **All of A–E must be met:**
  - A: a mobility limitation that significantly impairs one or more mobility-related activities of daily living (toileting, feeding, dressing, grooming, bathing) in customary locations in the home.
  - B: the limitation is not sufficiently resolved by an appropriately fitted cane or walker.
  - C: the home provides adequate access, maneuvering space and surfaces.
  - D: the wheelchair will significantly improve participation in those activities and will be used regularly in the home.
  - E: the beneficiary has not expressed unwillingness to use it.
- **Plus F or G:** F is sufficient upper-extremity function and physical/mental capability to self-propel safely; G is a caregiver who is available, willing and able to help.
- **K0001 itself:** No additional code-specific criteria. The coding definition is weight over 36 lb, seat height 19 in or more, weight capacity 250 lb or less.
- **Outside-only use:** A chair used only outside the home is non-covered.
- **What the supplier needs from the physician:** contemporaneous medical records (visit notes, not a form) showing those criteria. A55426 says supplier-prepared statements and physician attestations by themselves are insufficient.
- **Home assessment:** A supplier responsibility. It may be done on site or indirectly from information given by the beneficiary or designee, and must be documented.
- Sources:
  - https://www.cms.gov/medicare-coverage-database/view/lcd.aspx?lcdid=33788
  - https://www.cms.gov/medicare-coverage-database/view/article.aspx?articleid=52497
  - https://www.cgsmedicare.com/jb/checklists/mwc.pdf (CGS checklist, revised 2 Oct 2026)

## 4. Payment category, modifiers, prior authorization

- **Capped rental:** Paid monthly for up to 13 months of continuous use. Months 1–3 are about 10% of the purchase price, months 4–13 about 7.5%. Title must transfer to the beneficiary on the first day after the 13th paid month (CGS JB Supplier Manual ch. 5, Fall 2026, citing Claims Processing Manual ch. 20 §30.5).
- **Modifiers:** RR (rental) with KH (month 1), KI (months 2–3) or KJ (month 4 onward). KX goes on the base only if all coverage criteria are met. GA is used with a signed ABN and GZ without one when a medical-necessity denial is expected; GY for outside-home-only use; EY if there is no order. A52497: "Claim lines billed without a KX, GA, GY, or GZ modifier will be rejected as missing information."
- **Prior authorization:** Not required for K0001. The Required Prior Authorization List (updated 29 July 2026) has one manual wheelchair code, K0005, effective 10/28/2026.
- Sources:
  - https://www.cgsmedicare.com/jb/pubs/pdf/chpt5.pdf
  - https://www.cms.gov/medicare-coverage-database/view/article.aspx?articleid=52497
  - https://www.cms.gov/research-statistics-data-and-systems/monitoring-programs/medicare-ffs-compliance-programs/dmepos/downloads/dmepos_pa_required-prior-authorization-list.pdf

## 5. Patient cost and assignment

- **Deductible:** $283 for 2026 and $292 for 2027 (CMS fact sheet, 17 Nov 2026). After that the patient pays 20% of the Medicare-approved amount. With no Medigap, that 20% is out of pocket on each monthly rental payment (inference from the capped-rental structure).
- **Assignment:** Yes, an enrolled but non-participating supplier can decline assignment and charge more. CMS's letter to the NAIC (9 Aug 2022) says the physician limiting charge "does not apply to DME" and such a supplier "is permitted to charge its full customary charge". Medicare.gov adds that the patient may have to pay the full cost up front and wait for reimbursement.
- **Questions for the supplier:**
  - "Are you enrolled in Medicare and a participating supplier?"
  - "If not, will you accept assignment on this claim for all 13 rental months?"
  - "So the patient will owe only any unmet Part B deductible plus 20% of the Medicare-approved amount?"
- Sources:
  - https://www.cms.gov/newsroom/fact-sheets/2027-medicare-parts-b-premiums-deductibles
  - https://www.medicare.gov/coverage/wheelchairs-scooters
  - https://content.naic.org/sites/default/files/inline-files/CMS%20Response%20to%20DME%20Letter.pdf

## 6. Competitive Bidding Program

- **Current status:** CMS states: "There's a temporary gap period for the DMEPOS CBP from January 1, 2024 - December 31, 2027." No contracts are in force, so the program does not restrict which enrolled suppliers can furnish a K0001 in Chicago today. Former bidding areas are paid at fee-schedule amounts adjusted from the old single payment amounts.
- **Round 2028:** Starts 1 Jan 2028 and covers CGMs/insulin pumps, urological supplies, ostomy supplies, hydrophilic catheters, and off-the-shelf back, knee and upper-extremity braces, through a nationwide remote item delivery program. Standard manual wheelchairs are not in it.
- **Timeline (search snippet only):** Registration opened 1 Dec 2026 and the bid window runs 5 Jan to 10 Mar 2027. The CBIC timeline page returned a 404 when fetched directly.
- Sources:
  - https://www.cms.gov/DMEPOScompetitivebid
  - https://www.cms.gov/newsroom/fact-sheets/durable-medical-equipment-prosthetics-orthotics-supplies-competitive-bidding-program-updates
  - https://dmeposcompetitivebid.cms.gov/node/765 (snippet only)
  - https://www.dlapiper.com/en/insights/publications/2025/12/cms-dmepos-competitive-bidding-program-redux (secondary)

## 7. Denial reasons and error data

- **CERT (CMS, 2025 reporting period):** Manual wheelchair improper payment rate 22.1%, about $21M projected. Of that, 68.8% was insufficient documentation, 0.4% no documentation, 0.4% incorrect coding and 30.4% other.
- **CGS Jurisdiction B prepay review, 1 July – 30 Sept 2026:** 33.63% error rate for K0001–K0004. The top reasons were all medical-record gaps, not order defects:
  - records do not show self-propel ability or an available caregiver;
  - records lack sufficient information on the beneficiary's condition;
  - records do not show that a cane or walker is insufficient.
- **Order-related risks:** No wheelchair-specific rate was found for these. The same CGS report lists them for other product categories: "SWO is missing a description of the item", "does not contain a valid SWO", "SWO is illegible", "claim is billed for greater quantity than the order indicates", "code on the claim is not correct for the item billed".
- **Rule-based order traps:**
  - Stamped signature or date.
  - Uninitialed corrections.
  - SWO obtained after claim submission.
  - For K0002–K0007, delivery before the written order or no face-to-face within 6 months.
  - Missing KX/GA/GY/GZ.
  - Billing K0001 for a patient over 250 lb.
- Sources:
  - https://www.cms.gov/training-education/medicare-learning-networkr-mln/compliance/medicare-provider-compliance-tips/manual-wheelchairs (modified 12/04/2026)
  - https://www.cgsmedicare.com/jb/mr/reports.html
  - https://www.cgsmedicare.com/jb/checklists/mwc.pdf

## 8. medicare.gov/coverage/wheelchairs-scooters

- Part B covers wheelchairs and scooters as DME when medically necessary; the patient pays 20% of the approved amount after the deductible.
- Doctors and suppliers must be enrolled in Medicare. Participating suppliers must accept assignment; non-participating ones need not and may charge more. For rentals, the supplier should accept assignment for all rental months or the patient may pay in full up front.
- Equipment may be rented, bought, or owned after a set number of rental payments.
- The face-to-face exam and prior authorization language on the page is framed around power wheelchairs and scooters.
- The page gives no dollar figures, does not mention competitive bidding, and has no separate manual wheelchair section. This comes from two summarised fetches, not a verbatim copy.
- Source: https://www.medicare.gov/coverage/wheelchairs-scooters

## Things I could not verify

- **K0001 fee schedule amount:** The 2026/2027 Illinois DMEPOS fee schedule amount was not obtained, so there is no verified dollar estimate of the patient's 20%. (Resolved in the Follow-up below.)
- **K0001 capped-rental flag:** Not checked in the CMS fee schedule file itself. It rests on a secondary HCPCS listing plus the CGS manual, which uses standard wheelchairs as its capped-rental examples. (Resolved in the Follow-up below.)
- **Live eCFR text of 42 CFR 410.38:** The govinfo 2025 annual edition was used. The CMS order-requirements page (modified 07/31/2026) is consistent with it.
- **Gap-period supplier rule:** The explicit sentence that "any Medicare-enrolled DMEPOS supplier may furnish any DMEPOS item" comes from a CMS transmittal about the earlier 2019–2020 gap. The current CMS page implies it but does not state it, and the gap fact sheet has been withdrawn.
- **Noridian:** No Noridian page could be read (it serves Jurisdictions A and D, not Illinois). The CGS written-order and prior-authorization lookup tools were not run for K0001; the CMS list PDFs are the authority relied on.
- **Illinois state law:** Whether Illinois requires a written order before dispensing DME was not researched. CGS flags that state rules can be stricter than Medicare's.
- **Podiatrist-signed orders:** The regulation's physician definition cites 1861(r)(1) (MD/DO). How the MACs treat podiatrists was not confirmed; this is irrelevant for a PCP order.
- **Wheelchair-specific order-defect rates:** No source breaks out how often manual wheelchair claims fail on the order itself (wrong code, missing element, date). The 0.4% incorrect-coding share and the CGS top-three list suggest these are a minority.
- **L33788 revision changes:** What the 10/01/2026 LCD revision changed was not reviewed. The related article's changes concerned E0150 walker/transport-chair combinations.

---

## Follow-up (checked 2026-12-19)

### A. Medicare fee schedule amount for K0001-RR, Chicago ZIP 60625

Read from the official CMS DMEPOS fee schedule public use files (Medicare, not Medicaid):

- DME27-A, January 2027: https://www.cms.gov/files/zip/dme27.zip (landing page https://www.cms.gov/medicare/payment/fee-schedules/dmepos/dmepos-fee-schedule/dme27)
- DME26-D, October 2026: https://www.cms.gov/files/zip/dme26-d.zip (landing page https://www.cms.gov/medicare/payment/fee-schedules/dmepos/dmepos-fee-schedule/dme26-d)

**The amount that applies to 60625 is the "former competitive bidding area" amount, not the Illinois statewide amount.**

| | Oct 2026 file (CY 2026) | Jan 2027 file (CY 2027) | File and column |
|---|---|---|---|
| **Chicago former CBA, months 1–3** | **$34.27** | **$35.44** | `Former CBA Fee Schedule File - OCT2026.csv` / `- JAN2027.csv`, row HCPCS=K0001, Mod=RR, CATG=CR, column `Chicago, IL` |
| Chicago former CBA, months 4–13 (75%, computed) | $25.70 | $26.58 | not in the file; see below |
| Illinois statewide non-rural (not applicable to 60625) | $29.59 | $30.62 | `DMEPOS_OCT.csv` / `DMEPOS27_JAN.csv`, row K0001 RR, column `IL (NR)` |
| Illinois statewide rural (not applicable to 60625) | $53.64 | $55.14 | same files, column `IL (R)` |

- **Why the former-CBA column applies:** `Former CBA ZIP Code File - JAN2027.csv` (and the OCT2026 file) contains the row `IL,60625,"Chicago, IL","Chicago-Naperville-Arlington Heights, IL"`. CMS's October 2026 update article (MM14619) says the former CBA ZIP Code file "contains the CBA ZIP Codes suppliers use to price claims for an item provided in a CBA", and that amounts in former CBAs are based on the old single payment amounts increased yearly by CPI-U (42 CFR 414.210(g)(10)). https://www.cms.gov/files/document/mm14619-dmepos-fee-schedule-october-2026-quarterly-update.pdf
- **Rural vs non-rural:** Illinois does have both. 60625 is not in `DME Rural Zip Code Quarter 4 2026.csv` or `DME Rural Zip Code Quarter 1 2027.csv` (686 Illinois ZIPs are), so it is non-rural; in any case the former-CBA amount takes its place.
- **Other Illinois former CBAs** (Jan 2027, same row): Aurora $31.54, East St. Louis $31.34, Lake County $29.53.
- **Payment category confirmed:** the K0001 row carries CATG = `CR` (Capped Rental) in both files. Only an RR row exists; there is no purchase (NU/UE) row.
- **Months 4–13:** The file holds a single RR amount, which is the months 1–3 rate. The 75% figures above are computed from the rule in the CGS JB Supplier Manual ch. 5 (Fall 2026): "the payment is reduced by 25% beginning in the fourth month of rental". The claims system's rounding could differ by a cent. https://www.cgsmedicare.com/jb/pubs/pdf/chpt5.pdf
- **What the patient owes (computed, assigned claim):**
  - 2027 rates: 20% is $7.09 a month for months 1–3 and $5.32 a month for months 4–13. Total allowed over 13 months is $372.12, of which 20% is $74.42.
  - 2026 rates: $6.85 and $5.14 a month.
  - Any unmet Part B deductible ($292 in 2027) comes first: until it is met she owes the full allowed amount, not 20%. If she has met none of it, the wheelchair alone would not clear the deductible until about month 10.
  - Medicare pays 80% of the lesser of the supplier's charge or the fee schedule amount (MM14619), so a lower supplier charge lowers her share.
- **Not verified:** MM14619 says pricing uses "the ZIP Code associated with the address used for pricing a DMEPOS claim". That this is the beneficiary's permanent residence rather than the supplier's location is the standard rule as I understand it, but I did not find that sentence in a document I read. The CGS fee schedule lookup tool was not run; the CMS files are the source of record. A January 2027 CMS update article confirming the 2027 CPI-U factor was not found; the 2027 figures come straight from the posted DME27-A file (files dated 15 Dec 2026).

### B. Electronic signature on a Standard Written Order

**Yes, an electronic signature by the treating practitioner is acceptable**, with conditions.

- **Governing manual text:** Medicare Program Integrity Manual (Pub. 100-08) ch. 3 §3.3.2.4. The live chapter shows this section at **Rev. 13008, issued 12-18-24, effective 01-17-25** (Transmittal 12633, effective 06-10-24, is the revision shown on the neighbouring §3.3.2.5, not on §3.3.2.4). Subsection B, "Electronic Signatures", reads: "Providers using electronic systems shall recognize there is a potential for misuse or abuse with alternate signature methods. For example, providers need a system and software products that are protected against modification, etc., and should apply adequate administrative procedures that correspond to recognized standards and laws. The individual whose name is on the alternate signature method and the provider bear the responsibility for the authenticity of the information for which an attestation has been provided." https://www.cms.gov/regulations-and-guidance/guidance/manuals/downloads/pim83c03.pdf
- **The PIM does not contain a one-line "electronic signatures are accepted" sentence.** The explicit statement is in the DME MACs' joint guidance (CGS and Noridian, "Signature Requirements"): "The method used should be a handwritten or electronic signature. Stamped signatures are typically not acceptable". https://www.cgsmedicare.com/jb/education/pdf/dme_joint_signature_requirements.pdf
- **What an electronic signature should contain (same joint guidance):** "This type of signature should contain the date, time stamp, an indication the document is being signed electronically, the practitioner's name, and preferably a professional designation."
- **Who must apply it (same guidance, "Signature on Orders"):** "The signature of the prescribing practitioner, personally entered by that individual, is a required SWO element." Office staff clicking on the doctor's behalf does not meet this.
- **Electronic and faxed orders as documents:** CGS JB Supplier Manual ch. 3 (Fall 2026): "DME MACs and UPICs may encounter faxed, copied, and electronic orders in supplier files. These documents are accepted by the DME MACs and UPICs." https://www.cgsmedicare.com/jb/pubs/pdf/chpt3.pdf
- **CMS fact sheet (MLN905364, July 2025):** "Systems and software products must include protections against modification, and you should apply administrative safeguards that meet all standards and laws." https://www.cms.gov/files/document/mln905364-complying-medicare-signature-requirements.pdf
- **Date:** PIM §3.3.2.4.E only requires that the documentation show when the item was ordered. The SWO separately requires an order date as its own element, so the e-sign page should capture both the order date and the signing timestamp.
- **A missing signature on an order probably cannot be fixed afterwards.** MLN905364 (July 2025): "We accept a signature attestation for all medical documentation except orders when required." The older first page of the CGS/Noridian joint document (June 2024) says reviewers "shall accept signature attestations" for "medical records and orders". These conflict; treat the stricter, newer CMS wording as the rule.
- **Not verified:** No CMS or CGS text names an approved e-signature technology or an identity-proofing standard, and the exact phrase "Electronically signed by" does not appear in the PIM; the requirement found is "an indication the document is being signed electronically". Illinois state rules on electronic prescriptions for DME were not checked.
- **Practical reading for an e-sign page:** have the practitioner personally perform the signing action; record name and credential, date and time, and an "electronically signed" notation; make the signed document tamper-evident (for example a content hash plus an audit trail); and keep the signed copy unmodified.
