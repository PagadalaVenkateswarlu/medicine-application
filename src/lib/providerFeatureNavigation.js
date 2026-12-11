export const customerTabs = [
  ['roadmap_coverage', 'Full feature roadmap'],
  ['p1_rule_lab', 'P1 safety lab'],
  ['p2_rule_lab', 'P2 care lab'],
  ['p3_rule_lab', 'P3 ecosystem lab'],
  ['teleconsultation', 'Consultations'],
  ['lab_request', 'Labs'],
  ['health_record', 'Health records'],
  ['payment_request', 'Payments'],
  ['delivery_tracking', 'Delivery'],
  ['mobile_apps', 'Mobile app'],
  ['marketplace_demo', 'Full marketplace demo'],
  ['marketplace_safety', 'Marketplace safety tests'],
  ['ai_expansion', 'AI safety'],
  ['ai_workbench', 'AI module lab'],
]

export const storeTabs = [
  ['roadmap_coverage', 'Full feature roadmap'],
  ['p1_rule_lab', 'P1 safety lab'],
  ['p2_rule_lab', 'P2 care lab'],
  ['p3_rule_lab', 'P3 ecosystem lab'],
  ['pharmacy_os', 'Pharmacy OS'],
  ['teleconsultation', 'Consultations'],
  ['lab_request', 'Labs'],
  ['payment_request', 'Payments'],
  ['subscription', 'Subscriptions'],
  ['delivery_tracking', 'Delivery'],
  ['compliance', 'Compliance'],
  ['readiness_lab', 'Readiness lab'],
  ['medicine_share', 'Medicine share'],
  ['mobile_apps', 'Mobile app'],
  ['marketplace_demo', 'Full marketplace demo'],
  ['marketplace_safety', 'Marketplace safety tests'],
  ['ai_expansion', 'AI safety'],
  ['ai_workbench', 'AI module lab'],
]

export const featureCategories = [
  {
    id: 'overview',
    label: 'Overview',
    tabs: ['roadmap_coverage', 'pharmacy_os', 'readiness_lab'],
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    tabs: ['marketplace_demo', 'marketplace_safety', 'medicine_share'],
  },
  {
    id: 'care',
    label: 'Care & health',
    tabs: ['teleconsultation', 'lab_request', 'health_record'],
  },
  {
    id: 'services',
    label: 'Orders & services',
    tabs: ['payment_request', 'subscription', 'delivery_tracking'],
  },
  {
    id: 'safety',
    label: 'Safety & operations',
    tabs: ['p1_rule_lab', 'p2_rule_lab', 'p3_rule_lab', 'compliance'],
  },
  {
    id: 'ai_mobile',
    label: 'AI & mobile',
    tabs: ['ai_expansion', 'ai_workbench', 'mobile_apps'],
  },
]

export function getFeatureCategories(tabs) {
  const availableIds = new Set(tabs.map(([id]) => id))
  return featureCategories
    .map((category) => ({
      ...category,
      tabs: category.tabs.filter((id) => availableIds.has(id)),
    }))
    .filter((category) => category.tabs.length > 0)
}
