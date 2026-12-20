Date checked: 2026-12-19. Web research only; vendor-sourced numbers are labelled as such.

# Research report: getting a signed manual-wheelchair order from a small PCP office to a DME supplier (US, Dec 2026)

## 1. How DME orders move today
- Fax and phone dominate. The only figures I found are vendor or trade numbers: Parachute Health says about 80% of DME orders are still faxed, and an old informal HL7 workgroup survey said over 90% go by fax or verbal exchange. There is no independent audited figure.
  - https://blog.parachutehealth.com/outdated-dme-ordering-delays-patient-care
  - https://build.fhir.org/ig/HL7/dme-orders/background.html
  - https://aahomecare.org/ePrescribing
- For context on the physician side, ONC's 2019 survey found 35% of office-based physicians used only fax, mail or e-fax to share records outside their organisation. https://healthit.gov/sites/default/files/2022-07/Interoperability_Among_Office-Based_Physicians_in_2019.pdf
- Who originates the paperwork: for non-power-mobility items the supplier usually pre-fills the Standard Written Order (SWO) and faxes it to the physician for signature. The DME MAC FAQs say the supplier may prepare the SWO for the treating practitioner's signature. CMS's wording is broader: "someone other than the treating practitioner may complete certain required elements," but the practitioner must sign, and stamps are not allowed.
  - https://www.cms.gov/medicare-coverage-database/view/article.aspx?articleId=55426
  - https://med.noridianmedicare.com/web/jadme/education/national-dme-mac-education/frequently-asked-questions-final-rule-cms-1713-f-standard-written-orders
  - https://cgsmedicare.com/jc/help/faqs/current/swo.html
- SWO elements: beneficiary name or MBI, order date, item description, quantity if applicable, practitioner name or NPI, practitioner signature. It must reach the supplier before claim submission, or before delivery for items on the face-to-face / written-order-prior-to-delivery list (105 items as of Oct 28, 2026). https://cms.gov/data-research/monitoring-programs/medicare-fee-service-compliance-programs/medical-review-and-education/dmepos-order-requirements
- A signed order alone is not enough. Medical necessity must be supported by the physician's own chart notes; supplier-prepared statements and attestations "by themselves do not provide sufficient documentation" (same A55426 article). The system has to chase two artifacts: the signed SWO and the visit note.
- Signature turnaround on faxed orders averages 4.92 days (Parachute's own figure). https://www.parachutehealth.com/blog/experience-signature-workflow-flexibility-with-parachute-methods/

## 2. E-ordering networks
- **Parachute Health** is the largest. It claims 220k+ clinicians and about 3,000 supplier locations, is free to clinicians, and is embedded in Epic (since 2017), athenahealth Marketplace (2024) and PointClickCare, with a Brightree link on the supplier side.
  - https://www.parachutehealth.com/health-systems
  - https://prnewswire.com/news-releases/parachute-health-joins-athenahealths-marketplace-program-to-simplify-dme-eprescribing-at-the-point-of-care-302288580.html
  - https://www.brightree.com/integrations/parachute-eprescribe/
- Parachute orders are created by a named clinician or care-team user at a facility. The physician can sign from a text or email link without an account, after confirming identity and NPI. This is a pattern worth copying.
- **DMEscripts** is free to prescribers, charges suppliers per order, and is open to any supplier. https://dmescripts.com/
- Others named in trade press: GoScripts, eOrders Plus, Tomorrow Health, Brightree's own ePrescribe. https://www.vgm.com/communities/why-hasnt-eprescribing-of-dme-taken-off/
- Public APIs: I found none for Parachute or DMEscripts. Parachute lists "Supplier APIs" that appear partner-only.
- Third-party use: no source describes a non-clinician, non-supplier advocate as a permitted ordering user on any of these networks. It would need a direct conversation with the vendor.
- Standards: the HL7 Post-Acute Orders (DME Orders) FHIR guide is still a draft in "limited use in test environments," and CMS closed its pilots in January 2021. I found no CMS mandate for DME e-ordering; the NCPDP SCRIPT mandate is Part D drugs only.
  - https://www.cms.gov/data-research/computer-data-systems/emdi/post-acute-fhir-order-and-referrals
  - https://build.fhir.org/ig/HL7/dme-orders/index.html
  - https://www.cms.gov/medicare/e-health/eprescribing/eprescribing-standards-and-requirements

## 3. EHR / FHIR integration
- Patient-authorised access is read-only. ONC's certified API criterion is "limited to API-enabled read services," and US Core scopes for ServiceRequest are read/search.
  - https://www.healthit.gov/sites/default/files/page2/2020-03/APICertificationCriterion.pdf
  - https://hl7.org/fhir/us/core/scopes.html
- What it can read: with the patient logging in to that practice's portal via OAuth, an app can generally pull US Core data including clinical notes (DocumentReference), so the encounter note is plausibly retrievable. Whether a DME order appears as ServiceRequest or DeviceRequest depends on the EHR and is not guaranteed.
- What it cannot do: create or sign an order. No patient-scoped write for orders exists. Provider-side writes require the practice to install and authorise an app and a clinician to sign.
- TEFCA individual access is live but narrow. The patient must pass IAL2 identity proofing (CLEAR or ID.me), and Epic sites also require MyChart login. There is no mechanism yet to verify a proxy's authority, so an advocate cannot query as the patient.
  - https://open.epic.com/Home/Interoperate/TEFCA/IAS
  - https://www.healthcaredive.com/news/Tokens-trust-and-TEFCA-Navigating-IAS-and-HIPAA-risk/879744/
  - https://www.aha.org/news/headline/2026-07-02-updated-tefca-recognized-coordinating-entity-procedures-retains-provider-verification-third-party-data
- Aggregators: Health Gorilla, Particle and Metriport sell mostly treatment-purpose queries, which a non-provider advocate may not use. Particle says individual-access requests are "not supported by all health information networks." Flexpa and 1upHealth wrap the same patient-consented read APIs and payer claims.
  - https://www.particlehealth.com/faq
  - https://www.flexpa.com/data-access-comparison
- Misuse of treatment purpose carries real enforcement risk: Epic sued Health Gorilla customers and disputed Particle's queries through Carequality. https://www.healthcaredive.com/news/health-gorilla-dropped-epic-lawsuit-aehr-misuse/885969/
- Net: FHIR is an optional enrichment (confirm the visit note exists, pre-fill the SWO). It is not a route to an order.

## 4. Browser automation / RPA
- RPA against EHRs exists where the data holder's own customer authorises it. In Real Time Medical Systems v. PointClickCare (4th Cir., March 2025, 131 F.4th 205) the court upheld an injunction against blocking bots that used nursing-facility customers' credentials, treating the CAPTCHAs as likely information blocking. https://www.fiercehealthcare.com/health-tech/real-time-medical-systems-scores-win-information-blocking-lawsuit-against and https://www.mwe.com/?p=317041
- That does not transfer here. The advocate has no relationship with the PCP, the PCP would need a business associate agreement to grant EHR access, and no small office will hand over credentials. Treat it as a non-starter.
- Patient-portal bots with the patient's credentials: portal terms commonly ban automated access and credential sharing. Examples: MSK bars software that would "scrape, spider or crawl"; Contra Costa says automated systems "may not be used." MFA and per-EHR portal variety add practical breakage.
  - https://mskcc.org/privacy/web-site-privacy-practices/msk-mychart-terms-and-conditions
  - https://mychart.cchealth.org/mychart/en-US/TermsConditionsFull.html
- Sanctioned alternatives: formal proxy access (the proxy uses their own login), or the patient sending the portal message themselves with text the system drafts. A patient-sent message is a legitimate nudge but lands in the same staff queue, so it is not a reliable primary channel. https://www.uhhospitals.org/mychart/terms-and-conditions/proxy
- I found no ONC guidance specifically on screen scraping with patient-shared credentials.

## 5. Programmatic fax with a BAA
- **Documo (mFax):** states a BAA is included on every plan; REST API; inbound faxes covered, with a `fax.received` webhook (HMAC-signed, per a third-party review). https://www.documo.com/hipaa-compliant-fax/ and https://mfax.to/blog/best-fax-api/
- **Sinch Fax API (formerly Phaxio):** BAA self-signed via DocuSign in the dashboard at no charge; a HIPAA mode disables document storage; callbacks log sent and received faxes; HTTPS webhooks required. https://developers.sinch.com/docs/fax/hipaa
- **Telnyx:** Programmable Fax with inbound-fax webhooks; BAA offered only to customers who meet commercial thresholds and follow its HIPAA architecture guide.
  - https://developers.telnyx.com/docs/programmable-fax/receive-a-fax-api
  - https://support.telnyx.com/en/articles/3347891-hipaa-baas-and-the-conduit-exception
- **WestFax:** says BAA available, HITRUST r2 and SOC 2 Type II, inbound and outbound webhooks. https://westfax.com/hipaa/ and https://westfax.com/api
- **iFax:** markets a HIPAA fax API with BAA, sandbox and webhooks. https://www.ifaxapp.com/healthcare/setup-cloud-fax-api/
- **SRFax:** the API is polling-based (`Get_Fax_Inbox`); I could not confirm BAA terms or inbound webhooks. https://www.srfax.com/?p=307
- Twilio's fax API was shut down in 2021. Fax.Plus requires its Enterprise plan for HIPAA. https://www.fax.plus/fax-api/hipaa-fax-api

## 6. HIPAA mechanics
- **PCP to supplier directly:** this is a treatment disclosure under 45 CFR 164.506 and needs no patient authorisation. HHS treats provider-to-device-company and prescription-confirmation disclosures the same way. This is the cleanest path: the advocate never needs to hold the order. https://www.hhs.gov/hipaa/for-professionals/faq/490/when-may-a-covered-health-care-provider-disclose-protected-health-information-without-authorization/index.html
- **PCP to advocate:** needs a patient-signed HIPAA authorisation (45 CFR 164.508) naming the advocate, the information, the purpose and an expiry. Collect it by e-signature at intake and fax it ahead of the call. https://www.ecfr.gov/current/title-45/section-164.508
- **Right of access as an alternative:** the patient can direct a copy to a third party, but after Ciox v. Azar that is enforceable only for EHR copies, and the 30-day clock is too slow. https://www.hhs.gov/hipaa/court-order-right-of-access/index.html
- **Personal representative:** requires legal authority such as a healthcare power of attorney. An advocacy company normally is not one, so do not rely on it.
- **Practical unlock on calls:** 164.510(b) lets the office share relevant information with a person the patient identifies as involved in their care, so a three-way call with the patient on the line gets verbal agreement.
- The advocate is neither a covered entity nor (by default) a business associate. It becomes a business associate only if it contracts with the supplier or PCP.

## 7. AI voice calls: Illinois and federal
- **Recording (Illinois):** 720 ILCS 5/14-2 makes it a felony to record a "private conversation" "in a surreptitious manner" without consent of all parties. Announce recording at the start of every call and stop recording if the person objects. https://codes.findlaw.com/il/chapter-720-criminal-offenses/il-st-sect-720-5-14-2/ and https://www.rcfp.org/reporters-recording-guide/illinois/
- **AI voice under the TCPA:** the FCC's February 2024 ruling (FCC 24-17) treats AI-generated voices as "artificial." Calls to the patient's mobile or home line need prior express consent; oral or written is enough for non-marketing calls. Capture and log it at intake. https://docs.fcc.gov/public/attachments/FCC-24-17A4.pdf and https://www.law.cornell.edu/uscode/text/47/227
- **Calls to offices:** the statute covers mobile, residential, emergency and patient-room lines. An ordinary business landline at a PCP or supplier is not covered, but a staff mobile number would be.
- **Identification:** every artificial-voice message must state the caller's identity at the start and give a phone number or address (47 USC 227(d)(3)).
- **AI disclosure:** there is no federal rule; the FCC's August 2024 proposal is not final. I found no enacted Illinois bot-disclosure law (HB 3021 and SB 2995 stalled). Disclose anyway; it also makes the recording non-surreptitious. https://www.retellai.com/blog/state-ai-disclosure-laws-voice-agents
- **Illinois autodialer act:** playing a prerecorded message via autodialer without consent is a violation (815 ILCS 305/30(b)). I could not confirm whether it reaches non-solicitation calls. https://ilga.gov/legislation/ilcs/documents/081503050K30.htm
- **BIPA:** there is a wave of Illinois class actions (Walmart, Otter.ai, Fireflies) over AI tools creating voiceprints or speaker identification without written consent. Ordinary recording is distinguished from voiceprinting; switch off speaker-ID features or obtain a written release. https://www.americanbar.org/groups/litigation/resources/newsletters/class-actions-derivative-suits/voiceprints-ai-bipa-new-trends-biometric-privacy-litigation/
- **SMS and revocation:** honour STOP. The FCC's revised consent-revocation rules took effect Nov 25, 2026. https://www.bhfs.com/insight/new-tcpa-revocation-of-consent-rules-take-effect-on-november-25/

## Bottom line: channels for the PCP order, in priority order
1. **Voice call plus fax.** The agent calls the PCP office, then faxes a pre-filled SWO packet with the patient's HIPAA authorisation as cover. The signed order is faxed straight to the supplier, with the advocate's own fax number as cc/return so an inbound-fax webhook can validate the SWO elements and track status. This matches how offices already work and is squarely within CMS rules.
2. **E-sign link to the office by text or email**, offered on the call as a faster option alongside fax. It mirrors Parachute's no-account signing; the practitioner must sign personally.
3. **Patient-in-the-loop nudges.** The patient sends a system-drafted portal message or joins a three-way call. This is the strongest lever and carries no authorisation friction.
4. **E-ordering network, opportunistically.** If the chosen supplier and the PCP are both already on Parachute or DMEscripts, ask the supplier to route it there. The advocate cannot originate it.
5. **Patient-authorised FHIR read**, as optional enrichment only: confirm the visit note exists and pre-fill the order.
6. **Do not build:** RPA into the PCP's EHR, credentialed portal bots, or treatment-purpose network queries. Keep a human-escalation fallback.

## Could not verify
- An independent (non-vendor) share of DME orders by fax; the 80% and 90% figures are vendor or informal.
- Whether a third-party advocate can be onboarded as an ordering user on Parachute or DMEscripts, and whether either has a partner API open to one. Parachute's site blocked direct fetches.
- Whether K0001 (standard manual wheelchair) is on the current face-to-face / written-order-prior-to-delivery list; the CMS page gives counts, not codes.
- The exact current text of Program Integrity Manual ch. 5 §5.2.3; the PDF would not parse, so I relied on the CMS article and MAC FAQs. Whether an advocate (rather than supplier) pre-filling the SWO raises any compliance concern needs counsel.
- These points are from background knowledge, not confirmed this session: CMS acceptance of electronic signatures on SWOs; US Core's clinical-notes requirement; that USCDI v3 does not require DME orders to be exposed.
- athenahealth's or Epic's provider-side order-write endpoints.
- How many small independent PCP offices actually respond to TEFCA individual-access queries.
- SRFax BAA and webhook support; Telnyx's commercial threshold for a BAA; whether mfax.to is Documo's own site.
- Whether the Illinois Automatic Telephone Dialers Act covers non-solicitation AI calls; the "private conversation" definition comes from Public Act 98-1142 reporting (ilga.gov timed out).
- SMS consent specifics (Facebook v. Duguid, carrier 10DLC opt-in rules) were not sourced this session.
- HHS.gov HIPAA pages returned 403 to direct fetch; the HIPAA points rest on search excerpts and the regulation citations.
