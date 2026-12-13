export const customerPageCategories = [
  {
    id: 'discover',
    label: 'Discover',
    mobileLabel: 'Discover',
    icon: 'discover',
    pages: [
      { page: 'home', label: 'Home', mobileLabel: 'Home' },
      { page: 'quick-order', label: 'Quick order', mobileLabel: 'Quick order' },
      { page: 'pharmacies', label: 'Pharmacy directory', mobileLabel: 'Pharmacies' },
    ],
  },
  {
    id: 'orders',
    label: 'Orders & Pay',
    mobileLabel: 'Orders',
    icon: 'orders',
    pages: [
      { page: 'requests', label: 'Orders and bills', mobileLabel: 'Orders' },
    ],
  },
  {
    id: 'cabinet',
    label: 'My Cabinet',
    mobileLabel: 'Cabinet',
    icon: 'cabinet',
    pages: [
      { page: 'cabinet', label: 'Medicine cabinet', mobileLabel: 'Cabinet' },
    ],
  },
  {
    id: 'care',
    label: 'Care & AI Hub',
    mobileLabel: 'Care',
    icon: 'care',
    pages: [
      { page: 'care', label: 'Health and cabinet', mobileLabel: 'Health Hub' },
    ],
  },
  {
    id: 'account',
    label: 'Account & Privacy',
    mobileLabel: 'Account',
    icon: 'account',
    pages: [
      { page: 'account', label: 'Account overview', mobileLabel: 'Account' },
    ],
  },
]

export const customerPageTabs = customerPageCategories.flatMap(({ id: category, pages }) =>
  pages.map((page) => ({ ...page, category }))
)

export const customerNavigationPageIds = new Set(customerPageTabs.map(({ page }) => page))

export function getCustomerCategoryForPage(page) {
  const resolvedPage = page === 'diagnostic-category' ? 'care' : page
  return customerPageCategories.find((category) =>
    category.pages.some(({ page: categoryPage }) => categoryPage === resolvedPage))
    || customerPageCategories[0]
}
