const footerBreakpoint = window.matchMedia('(max-width: 640px)')
const footerGroups = document.querySelectorAll('.public-site-footer-group')

function syncFooterDisclosure() {
  footerGroups.forEach((group) => {
    group.open = !footerBreakpoint.matches
  })
}

syncFooterDisclosure()
footerBreakpoint.addEventListener('change', syncFooterDisclosure)
