/** The case from the brief and the supplier directory, exactly as given. */
import type { DirectoryEntry, Intake, Iso } from "@/core/types";

/** MOCK: the simulated clock starts here. Monday 4 January 2027, 9:00 in Chicago. */
export const DEMO_START: Iso = "2027-01-04T15:00:00.000Z";

/** The one case the demo works. */
export const DEMO_CASE_ID = "eleanor";

/** Copied from data/suppliers.csv; a test checks the two stay identical. */
const ROWS: [string, string, string][] = [
  ["Lakeshore Home Medical Equipment", "(312) 555-0142", "1820 N Clark St, Chicago, IL 60614"],
  ["Windy City Mobility & DME", "(312) 555-0177", "435 W Erie St, Chicago, IL 60654"],
  ["Prairie State Medical Supply", "(773) 555-0211", "3344 N Western Ave, Chicago, IL 60618"],
  ["Northside CarePlus Equipment", "(773) 555-0288", "5215 N Clark St, Chicago, IL 60640"],
  ["ChicagoLand Durable Medical", "(312) 555-0301", "900 S Wabash Ave, Chicago, IL 60605"],
  ["Roosevelt Medical Supply Co", "(312) 555-0319", "1147 W Roosevelt Rd, Chicago, IL 60608"],
  ["Halsted Home Health Supply", "(773) 555-0356", "2870 N Halsted St, Chicago, IL 60657"],
  ["Midwest Mobility Solutions", "(847) 555-0402", "6601 W Touhy Ave, Niles, IL 60714"],
  ["Belmont Medical Equipment", "(773) 555-0447", "3400 W Belmont Ave, Chicago, IL 60618"],
  ["Lincoln Park DME Services", "(312) 555-0468", "2401 N Lincoln Ave, Chicago, IL 60614"],
  ["South Loop Medical Supply", "(312) 555-0490", "1530 S State St, Chicago, IL 60605"],
  ["Evanston Home Medical", "(847) 555-0533", "1700 Central St, Evanston, IL 60201"],
];

export const DIRECTORY: DirectoryEntry[] = ROWS.map(([name, phone, address], i) => ({
  id: `s${String(i + 1).padStart(2, "0")}`,
  name,
  phone,
  address,
  zip: address.slice(-5),
}));

export const ELEANOR: Intake = {
  patient: {
    name: "Eleanor Martinez",
    age: 72,
    address: "4821 N Damen Ave, Apt 2B, Chicago, IL 60625",
    zip: "60625",
    phone: "(773) 555-0100", // not in the brief; a placeholder so she can be "called"
    coverage: "Original Medicare (Part B), no supplemental plan",
    hasSupplemental: false,
    // Assumed collected at intake. Without these the system will not contact anyone.
    consent: { aiCalls: true, sms: true, hipaaAuthorization: true },
  },
  equipment: { description: "Standard manual wheelchair", hcpcs: "K0001" },
  pcp: { name: "Dr. Sarah Chen", practice: "Sunrise Family Medicine", phone: "(312) 555-0198" },
  status: "PCP visit completed 3 days ago, verbal order noted in chart, written order not yet submitted",
};
