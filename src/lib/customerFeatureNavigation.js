export const customerPageCategories = [
  {
    id: 'shop',
    label: 'Shop',
    mobileLabel: 'Shop',
    icon: 'shop',
    pages: [
      { page: 'home', label: 'Home', mobileLabel: 'Home' },
      { page: 'quick-order', label: 'Quick order', mobileLabel: 'Quick order' },
      { page: 'pharmacies', label: 'Pharmacy directory', mobileLabel: 'Pharmacies' },
    ],
  },
  {
    id: 'cabinet',
    label: 'Cabinet & SOS',
    mobileLabel: 'Cabinet',
    icon: 'cabinet',
    pages: [
      { page: 'cabinet', label: 'Medicine cabinet', mobileLabel: 'Cabinet' },
    ],
  },
  {
    id: 'care',
    label: 'Care & Records',
    mobileLabel: 'Care',
    icon: 'care',
    pages: [
      { page: 'care', label: 'Health and cabinet', mobileLabel: 'Health Hub' },
    ],
  },
  {
    id: 'account',
    label: 'Orders & Privacy',
    mobileLabel: 'Account',
    icon: 'account',
    pages: [
      { page: 'account', label: 'Account overview', mobileLabel: 'Account' },
      { page: 'requests', label: 'Orders and bills', mobileLabel: 'Orders' },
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
