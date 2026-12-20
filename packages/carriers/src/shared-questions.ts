import type { Question } from './questions.js';

const yesIfAny = [
  { from: 0, answer: false },
  { from: 1, answer: true },
];

/** The kinds of business that always sell food. A retail store may or may not. */
export const foodBusinesses = ['bakery', 'cafe', 'restaurant'] as const;

/** Questions that more than one carrier may ask. A carrier can also bring its own. */
export const shared = {
  business_type: {
    id: 'business_type',
    chapter: 'business',
    text: 'What kind of business is it?',
    clientText: 'What kind of business do you run?',
    type: 'choice',
    options: [
      { value: 'bakery', label: 'Bakery' },
      { value: 'cafe', label: 'Café' },
      { value: 'restaurant', label: 'Restaurant' },
      { value: 'shop', label: 'Retail store' },
      { value: 'office', label: 'Office' },
    ],
  },
  years_trading: {
    id: 'years_trading',
    chapter: 'business',
    text: 'How many full years has the client been in business?',
    clientText: 'How many full years have you been in business?',
    type: 'count',
  },
  annual_sales: {
    id: 'annual_sales',
    chapter: 'business',
    text: 'What were total sales in the last 12 months?',
    clientText: 'What were your total sales in the last 12 months?',
    type: 'money',
  },
  sales_band: {
    id: 'sales_band',
    chapter: 'business',
    text: 'Roughly what are annual sales?',
    clientText: 'Roughly what are your annual sales?',
    type: 'choice',
    options: [
      { value: 'under_500k', label: 'Under $500,000' },
      { value: '500k_to_1m', label: '$500,000 to $1 million' },
      { value: '1m_to_2m', label: '$1 million to $2 million' },
      { value: '2m_or_more', label: '$2 million or more' },
    ],
    derivedFrom: {
      question: 'annual_sales',
      bands: [
        { from: 0, answer: 'under_500k' },
        { from: 500_000_00, answer: '500k_to_1m' },
        { from: 1_000_000_00, answer: '1m_to_2m' },
        { from: 2_000_000_00, answer: '2m_or_more' },
      ],
    },
  },
  contents_value: {
    id: 'contents_value',
    chapter: 'property',
    text: 'What would it cost to replace all equipment, furniture and inventory?',
    clientText: 'What would it cost to replace all your equipment, furniture and inventory?',
    type: 'money',
    hintFrom: { item: 'contents', isSameAmount: true },
  },
  claims_last_3_years: {
    id: 'claims_last_3_years',
    chapter: 'business',
    text: 'How many insurance claims has the business made in the last 3 years?',
    clientText: 'How many insurance claims have you made in the last 3 years?',
    type: 'count',
  },
  employees: {
    id: 'employees',
    chapter: 'people',
    text: 'How many people work for the business?',
    clientText: 'How many people work for you?',
    type: 'count',
  },
  rents_premises: {
    id: 'rents_premises',
    chapter: 'business',
    text: 'Does the business rent all of its premises?',
    clientText: 'Do you rent all of your premises?',
    type: 'yes_no',
  },
  takes_cards: {
    id: 'takes_cards',
    chapter: 'business',
    text: 'Does the business take card payments?',
    clientText: 'Do you take card payments?',
    type: 'yes_no',
  },
  sells_alcohol: {
    id: 'sells_alcohol',
    chapter: 'food',
    text: 'Is alcohol sold or served?',
    clientText: 'Do you sell or serve alcohol?',
    type: 'yes_no',
  },
  keeps_perishables: {
    id: 'keeps_perishables',
    chapter: 'food',
    text: 'Is any inventory kept in a refrigerator or freezer?',
    clientText: 'Do you keep any inventory in a refrigerator or freezer?',
    type: 'yes_no',
    hintFrom: { item: 'spoilage', isSameAmount: false },
    derivedFrom: { question: 'perishable_stock_value', bands: yesIfAny },
  },
  perishable_stock_value: {
    id: 'perishable_stock_value',
    chapter: 'food',
    text: 'At the busiest time of year, what is the refrigerated and frozen inventory worth?',
    clientText:
      'At your busiest time of year, what is your refrigerated and frozen inventory worth?',
    type: 'money',
    // The limit is what would be paid, and not what the inventory is worth.
    hintFrom: { item: 'spoilage', isSameAmount: false },
  },
  refrigeration_contract: {
    id: 'refrigeration_contract',
    chapter: 'food',
    text: 'Is there a maintenance contract for the refrigeration equipment?',
    clientText: 'Do you have a maintenance contract for your refrigeration equipment?',
    type: 'yes_no',
  },
  staff_drive: {
    id: 'staff_drive',
    chapter: 'people',
    text: 'Do employees drive their own or rented vehicles for deliveries or errands?',
    clientText: 'Do your employees drive their own or rented vehicles for deliveries or errands?',
    type: 'yes_no',
    hintFrom: { item: 'hired_non_owned_auto', isSameAmount: false },
    derivedFrom: { question: 'staff_trips_per_week', bands: yesIfAny },
  },
  staff_trips_per_week: {
    id: 'staff_trips_per_week',
    chapter: 'people',
    text: 'How many trips a week do employees make for work in their own or rented vehicles?',
    clientText:
      'How many trips a week do your employees make for work in their own or rented vehicles?',
    type: 'count',
  },
  driver_checks: {
    id: 'driver_checks',
    chapter: 'people',
    text: 'Are driving records and personal insurance checked every year?',
    clientText: 'Do you check driving records and personal insurance every year?',
    type: 'yes_no',
  },
  relies_on_equipment: {
    id: 'relies_on_equipment',
    chapter: 'food',
    text: 'Would work stop if an oven, refrigerator or boiler broke down?',
    clientText: 'Would your work stop if an oven, refrigerator or boiler broke down?',
    type: 'yes_no',
  },
  deep_frying: {
    id: 'deep_frying',
    chapter: 'food',
    text: 'Is food deep-fried on site?',
    clientText: 'Do you deep-fry food on site?',
    type: 'yes_no',
  },
  fire_suppression: {
    id: 'fire_suppression',
    chapter: 'food',
    text: 'Is there an automatic fire suppression system over the fryers?',
    clientText: 'Do you have an automatic fire suppression system over the fryers?',
    type: 'yes_no',
  },
  property_below_ground: {
    id: 'property_below_ground',
    chapter: 'property',
    text: 'Is inventory or equipment kept in a basement or below ground?',
    clientText: 'Do you keep inventory or equipment in a basement or below ground?',
    type: 'yes_no',
  },
  takes_property_off_site: {
    id: 'takes_property_off_site',
    chapter: 'property',
    text: 'Is inventory or equipment taken to markets, events or customers?',
    clientText: 'Do you take inventory or equipment to markets, events or customers?',
    type: 'yes_no',
    hintFrom: { item: 'off_premises_property', isSameAmount: false },
  },
} as const satisfies Record<string, Question>;
