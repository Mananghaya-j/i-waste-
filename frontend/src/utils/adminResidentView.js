const VIEW_KEY = 'iwaste-admin-resident-view'

export function isAdminResidentView() {
  return window.sessionStorage.getItem(VIEW_KEY) === 'true'
}

export function enterResidentView() {
  window.sessionStorage.setItem(VIEW_KEY, 'true')
}

export function enterAdminView() {
  window.sessionStorage.removeItem(VIEW_KEY)
}
