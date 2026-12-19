import type { Business } from '@parity/coverage';
import { derive, type Answers } from './questions.js';
import { shared } from './shared-questions.js';

const foodBusinesses: unknown[] = ['bakery', 'cafe', 'restaurant'];

/** The facts that decide what matters, from a form's answers. Unanswered questions stay unknown. */
export function businessFrom(answers: Answers): Business {
  const { keeps_perishables, staff_drive } = shared;
  const facts = {
    // A shop may or may not sell food, so anything else stays unknown.
    sellsFood: foodBusinesses.includes(answers.business_type) || undefined,
    hasEmployees: typeof answers.employees === 'number' ? answers.employees > 0 : undefined,
    keepsPerishableStock:
      answers.keeps_perishables ??
      derive(keeps_perishables.derivedFrom, answers.perishable_stock_value),
    staffDriveForWork:
      answers.staff_drive ?? derive(staff_drive.derivedFrom, answers.staff_trips_per_week),
    reliesOnEquipment: answers.relies_on_equipment,
    takesPropertyOffSite: answers.takes_property_off_site,
    keepsPropertyBelowGround: answers.property_below_ground,
    takesCardPayments: answers.takes_cards,
  } satisfies Record<keyof Business, unknown>;
  return Object.fromEntries(Object.entries(facts).filter(([, fact]) => typeof fact === 'boolean'));
}
