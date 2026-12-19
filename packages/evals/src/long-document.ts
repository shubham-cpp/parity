/** Ordinary policy conditions. None of them gives or changes a value that the evals ask about. */
const clauses = [
  'Duties after a loss. You must give us prompt notice of the loss, describe the property involved and take all reasonable steps to protect it from further damage. Keep a record of your expenses for this purpose.',
  'Examination of books and records. We may examine and audit your books and records as they relate to this policy at any time during the policy period and up to three years afterward.',
  'Inspections and surveys. We have the right to make inspections at any time, to give you reports on the conditions we find and to recommend changes. We do not warrant that conditions are safe or healthful.',
  'Transfer of rights of recovery. If any person to or for whom we make payment has rights to recover damages from another, those rights are transferred to us to the extent of our payment.',
  'Appraisal. If we and you disagree on the amount of loss, either may make written demand for an appraisal. Each party will select a competent and impartial appraiser, and the two appraisers will select an umpire.',
  'Legal action against us. No one may bring a legal action against us unless there has been full compliance with all of the terms of this policy and the action is brought within two years.',
  'Vacancy. If the premises have been vacant for more than 60 consecutive days before a loss occurs, we will reduce the amount we would otherwise pay by 15 percent.',
  'Example only. A shop has a loss of $60,250, a limit of $60,000 and a deductible of $250. The deductible is taken from the loss first, and the shop is paid $60,000. These figures do not describe your policy.',
  'Concealment, misrepresentation or fraud. This policy is void in any case of fraud by you as it relates to this policy, or if you intentionally conceal a material fact.',
  'Other insurance. If there is other insurance covering the same loss, we will pay only for the amount of covered loss in excess of the amount due from that other insurance.',
  'Cancellation. The first named insured may cancel this policy by mailing advance written notice. We may cancel by giving notice 10 days before the effective date if premium has not been paid, or 60 days before for any other reason.',
  'Liberalization. If we adopt any revision that would broaden this policy without additional premium within 45 days before or during the policy period, the broadened cover will immediately apply.',
  'Mortgageholders. The term mortgageholder includes trustee. We will pay for covered loss to each mortgageholder shown, in their order of precedence, as interests may appear.',
  'War and military action. We will not pay for loss caused directly or indirectly by war, including undeclared or civil war, or by warlike action of a military force.',
  'Ordinance or law. We will not pay for the cost of enforcing any law that regulates the construction, use or repair of any building, or requires tearing it down.',
  'Protective safeguards. You must maintain the automatic sprinkler system and the central station alarm in complete working order, and tell us without delay of any impairment lasting more than 48 hours.',
  'Coverage territory. The coverage territory is the United States of America, its territories and possessions, Puerto Rico and Canada.',
  'Bankruptcy. Bankruptcy or insolvency of the insured, or of the estate of the insured, will not relieve us of our obligations under this policy.',
  'Separation of insureds. This insurance applies as if each named insured were the only named insured, and separately to each insured against whom a claim is made.',
  'Premiums. The first named insured is responsible for the payment of all premiums and will be the payee for any return premiums we pay. The minimum retained premium is $250.',
];

/** A policy of this many pages, with the given text on the given pages and conditions on the rest. */
export function longDocument(pageCount: number, given: Record<number, string>): string[] {
  return Array.from({ length: pageCount }, (_, index) => {
    const page = index + 1;
    const body =
      given[page] ??
      Array.from({ length: 6 }, (_unused, line) => {
        const clause = clauses[(index * 7 + line) % clauses.length] ?? '';
        return `${page}.${line + 1} ${clause}`;
      }).join('\n');
    return `Redfern Mutual Businessowners Policy RM-4471-22\n${body}\nForm RM 00 ${10 + (index % 80)} 01 25. Page ${page} of ${pageCount}`;
  });
}
