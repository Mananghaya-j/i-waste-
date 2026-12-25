const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const MAX_DOCX_SIZE = 10 * 1024 * 1024

function normalizeHeader(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
}

function cellText(cell) {
  return (cell?.textContent || '').replace(/\s+/g, ' ').trim()
}

export async function readDocxRouteRows(file) {
  if (!file || !file.name?.toLowerCase().endsWith('.docx')) {
    throw new Error('Choose a .docx Word document.')
  }
  if (file.size <= 0 || file.size > MAX_DOCX_SIZE) {
    throw new Error('The Word document must be between 1 byte and 10 MB.')
  }
  if (file.type && ![DOCX_MIME, 'application/zip', 'application/octet-stream'].includes(file.type)) {
    throw new Error('The selected file is not a supported Word document.')
  }

  const arrayBuffer = await file.arrayBuffer()
  const signature = new Uint8Array(arrayBuffer, 0, Math.min(2, arrayBuffer.byteLength))
  if (signature.length !== 2 || signature[0] !== 0x50 || signature[1] !== 0x4b) {
    throw new Error('The selected file is not a valid .docx document.')
  }

  let mammoth
  try {
    const module = await import('mammoth/mammoth.browser.js')
    mammoth = module.default || module
  } catch (error) {
    throw new Error('The Word document reader could not be loaded. Paste the route text instead.', { cause: error })
  }

  let conversion
  try {
    conversion = await mammoth.convertToHtml({ arrayBuffer })
  } catch (error) {
    throw new Error('The Word document could not be read. Paste the route text instead.', { cause: error })
  }
  if (conversion.messages?.some((message) => message.type === 'error')) {
    throw new Error('The Word document contains content that could not be read. Paste the route text instead.')
  }

  const document = new DOMParser().parseFromString(conversion.value, 'text/html')
  const routes = []
  for (const table of document.querySelectorAll('table')) {
    const rows = [...table.rows]
    const headerRowIndex = rows.findIndex((row) =>
      [...row.cells].some((cell) => normalizeHeader(cellText(cell)).includes('area route')))
    if (headerRowIndex < 0) continue

    const headers = [...rows[headerRowIndex].cells].map((cell) => normalizeHeader(cellText(cell)))
    const routeColumn = headers.findIndex((header) => header.includes('area route'))
    const truckColumn = headers.findIndex((header) =>
      /truck (?:no|number|id)\b/.test(header))
    if (routeColumn < 0) continue

    for (const row of rows.slice(headerRowIndex + 1)) {
      const routeText = cellText(row.cells[routeColumn])
      if (!routeText) continue
      const truckNumber = truckColumn >= 0 ? cellText(row.cells[truckColumn]) : ''
      routes.push({
        id: `${routes.length + 1}`,
        label: truckNumber ? `Truck ${truckNumber}` : `Route ${routes.length + 1}`,
        routeText,
      })
      if (routes.length > 100) {
        throw new Error('This document contains more than 100 route rows. Import one smaller document at a time.')
      }
    }
  }

  if (!routes.length) {
    throw new Error('No AREA ROUTE column was found. Paste the route text instead.')
  }
  return {
    routes,
    hasWarnings: Boolean(conversion.messages?.length),
  }
}
