import { canonicalCompany } from "@/lib/company";
import { isValidSaPhone } from "@/lib/phone";
import { hasSubmitted, onlyCerts, onlyStatements } from "@/lib/statements";

interface StatTrainee {
  national_id: string;
  company_name: string;
  phone: string | null;
  national_id_file_path: string | null;
  source?: string | null;
  certificates: { file_path: string }[] | null;
}

interface StatRoster {
  national_id: string;
  company: string;
  phone: string | null;
}

export interface CompanyNumbers {
  company: string;
  roster: number;
  sent: number; // من القائمة
  notSent: number; // من القائمة
  outside: number; // أرسل وليس في أي قائمة
  certs: number;
  statements: number;
  ids: number;
  phones: number;
  sentWithPhone: number; // أرسل وله جوال صالح
}

function numbersFor(
  company: string,
  rosterIds: Set<string>,
  outsideIds: string[],
  byId: Map<string, StatTrainee>,
  phonesOf: Map<string, (string | null)[]>
): CompanyNumbers {
  const n: CompanyNumbers = {
    company,
    roster: rosterIds.size,
    sent: 0,
    notSent: 0,
    outside: 0,
    certs: 0,
    statements: 0,
    ids: 0,
    phones: 0,
    sentWithPhone: 0,
  };
  for (const id of [...rosterIds, ...outsideIds]) {
    const t = byId.get(id);
    const inRoster = rosterIds.has(id);
    const sent = Boolean(t && hasSubmitted(t));
    if (inRoster) {
      if (sent) n.sent++;
      else n.notSent++;
    } else if (sent) n.outside++;
    n.certs += onlyCerts(t?.certificates).length;
    n.statements += onlyStatements(t?.certificates).length;
    if (t?.national_id_file_path) n.ids++;
    if ([...(phonesOf.get(id) || []), t?.phone].some((p) => isValidSaPhone(p))) {
      n.phones++;
      if (sent) n.sentWithPhone++;
    }
  }
  return n;
}

/** أرقام كل شركة والإجمالي. الإجمالي يحسب كل رقم هوية مرة واحدة. */
export function companyNumbers(trainees: StatTrainee[], roster: StatRoster[]) {
  const byId = new Map(trainees.map((t) => [t.national_id, t]));
  const rosterBy = new Map<string, Set<string>>();
  const phonesOf = new Map<string, (string | null)[]>();
  for (const r of roster) {
    if (!rosterBy.has(r.company)) rosterBy.set(r.company, new Set());
    rosterBy.get(r.company)!.add(r.national_id);
    phonesOf.set(r.national_id, [...(phonesOf.get(r.national_id) || []), r.phone]);
  }
  const outsideBy = new Map<string, string[]>();
  for (const t of trainees) {
    if (phonesOf.has(t.national_id)) continue;
    const c = canonicalCompany(t.company_name);
    outsideBy.set(c, [...(outsideBy.get(c) || []), t.national_id]);
  }
  const names = [...new Set([...rosterBy.keys(), ...outsideBy.keys()])];
  const companies = names.map((c) =>
    numbersFor(c, rosterBy.get(c) || new Set(), outsideBy.get(c) || [], byId, phonesOf)
  );
  const total = numbersFor(
    "الإجمالي",
    new Set(phonesOf.keys()),
    [...outsideBy.values()].flat(),
    byId,
    phonesOf
  );
  return { companies, total };
}
