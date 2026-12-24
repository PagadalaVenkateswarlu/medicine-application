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

export const storeWorkspaceGroups = [
  {
    id: 'today',
    label: 'Today',
    description: 'Dashboard, live orders, and alerts that need attention now',
    icon: 'grid',
    items: [['Overview', 'grid'], ['Online orders', 'globe'], ['Notifications', 'inbox'], ['Calendar', 'calendar']],
  },
  {
    id: 'sales',
    label: 'Counter & Sales',
    description: 'Record sales, print bills, and look up customers',
    icon: 'receipt',
    items: [['Sales', 'trend'], ['Bills', 'receipt'], ['Purchases', 'cart'], ['Customer chat', 'chat'], ['Customer history', 'users']],
  },
  {
    id: 'inventory',
    label: 'Inventory & Stock',
    description: 'Stock levels, out-of-stock items, suppliers, and batch imports',
    icon: 'box',
    items: [['Inventory', 'box'], ['Out of stock', 'alert'], ['New medicines', 'bookmark'], ['Connections', 'link'], ['Smart import', 'grid']],
  },
  {
    id: 'insights',
    label: 'Reports & AI',
    description: 'Analytics, reports, demand forecasts, and AI insights',
    icon: 'chart',
    items: [['Analytics', 'chart'], ['Reports', 'chart'], ['AI insights', 'spark'], ['Feature status', 'spark']],
  },
  {
    id: 'store',
    label: 'Store Settings',
    description: 'Shop profile, team access, and privacy controls',
    icon: 'store',
    items: [['Profile', 'store'], ['Team access', 'users'], ['Privacy & data', 'users']],
  },
]

export const storeFeedbackWorkspaceGroup = {
  id: 'feedback',
  label: 'Feedback',
  description: 'Share feedback about this pharmacy workspace',
  icon: 'chat',
  items: [['Share feedback', 'chat']],
}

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
