import type { Question } from './questions.js';

const yesIfAny = [
  { from: 0, answer: false },
  { from: 1, answer: true },
];

/** Questions that more than one carrier may ask. A carrier can also bring its own. */
export const shared = {
  business_type: {
    id: 'business_type',
    text: 'What kind of business is it?',
    type: 'choice',
    options: [
      { value: 'bakery', label: 'Bakery' },
      { value: 'cafe', label: 'Café' },
      { value: 'restaurant', label: 'Restaurant' },
      { value: 'shop', label: 'Shop' },
      { value: 'office', label: 'Office' },
    ],
  },
  years_trading: {
    id: 'years_trading',
    text: 'How many full years has the business been trading?',
    type: 'count',
  },
  annual_sales: {
    id: 'annual_sales',
    text: 'What were total sales in the last 12 months?',
    type: 'money',
  },
  sales_band: {
    id: 'sales_band',
    text: 'Roughly what are annual sales?',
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
    text: 'What would it cost to replace all equipment, furniture and stock?',
    type: 'money',
    hintFrom: 'contents',
  },
  claims_last_3_years: {
    id: 'claims_last_3_years',
    text: 'How many insurance claims has the business made in the last 3 years?',
    type: 'count',
  },
  employees: { id: 'employees', text: 'How many people work for the business?', type: 'count' },
  rents_premises: {
    id: 'rents_premises',
    text: 'Does the business rent all of its premises?',
    type: 'yes_no',
  },
  takes_cards: { id: 'takes_cards', text: 'Does the business take card payments?', type: 'yes_no' },
  sells_alcohol: { id: 'sells_alcohol', text: 'Is alcohol sold or served?', type: 'yes_no' },
  keeps_perishables: {
    id: 'keeps_perishables',
    text: 'Is any stock kept in a fridge or freezer?',
    type: 'yes_no',
    hintFrom: 'spoilage',
    derivedFrom: { question: 'perishable_stock_value', bands: yesIfAny },
  },
  perishable_stock_value: {
    id: 'perishable_stock_value',
    text: 'At the busiest time of year, what is the refrigerated and frozen stock worth?',
    type: 'money',
    hintFrom: 'spoilage',
  },
  refrigeration_contract: {
    id: 'refrigeration_contract',
    text: 'Is there a maintenance contract for the refrigeration equipment?',
    type: 'yes_no',
  },
  staff_drive: {
    id: 'staff_drive',
    text: 'Do staff drive their own or hired vehicles for deliveries or errands?',
    type: 'yes_no',
    hintFrom: 'hired_non_owned_auto',
    derivedFrom: { question: 'staff_trips_per_week', bands: yesIfAny },
  },
  staff_trips_per_week: {
    id: 'staff_trips_per_week',
    text: 'How many trips a week do staff make for work in their own or hired vehicles?',
    type: 'count',
    hintFrom: 'hired_non_owned_auto',
  },
  driver_checks: {
    id: 'driver_checks',
    text: 'Are driving records and personal insurance checked every year?',
    type: 'yes_no',
  },
  relies_on_equipment: {
    id: 'relies_on_equipment',
    text: 'Would work stop if an oven, refrigerator or boiler broke down?',
    type: 'yes_no',
  },
  deep_frying: { id: 'deep_frying', text: 'Is food deep-fried on site?', type: 'yes_no' },
  fire_suppression: {
    id: 'fire_suppression',
    text: 'Is there an automatic fire suppression system over the fryers?',
    type: 'yes_no',
  },
  property_below_ground: {
    id: 'property_below_ground',
    text: 'Is stock or equipment kept in a basement or below ground?',
    type: 'yes_no',
  },
  takes_property_off_site: {
    id: 'takes_property_off_site',
    text: 'Is stock or equipment taken to markets, events or customers?',
    type: 'yes_no',
    hintFrom: 'off_premises_property',
  },
} as const satisfies Record<string, Question>;
