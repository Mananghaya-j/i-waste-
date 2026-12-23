import { useState } from 'react'
import ServicePageLayout from '../layouts/ServicePageLayout.jsx'
import TreeRequestForm from './TreeRequestForm.jsx'
import WaterwayRequestForm from './WaterwayRequestForm.jsx'

export default function ServicesPage() {
  const [serviceType, setServiceType] = useState('tree')

  return (
    <ServicePageLayout
      module="MODULE 4"
      title="Tree maintenance & waterway cleaning"
      description="Request help with a tree on your land or report a public drainage and waterway concern."
      showBack
      showModuleTabs={false}
    >
      <div className="service-type-tabs" aria-label="Module 4 request type">
        <button type="button" aria-pressed={serviceType === 'tree'} onClick={() => setServiceType('tree')}>
          <strong>Tree maintenance</strong><span>Cutting, pruning, or hazards</span>
        </button>
        <button type="button" aria-pressed={serviceType === 'waterway'} onClick={() => setServiceType('waterway')}>
          <strong>Waterway cleaning</strong><span>Canals, drainage, and clogs</span>
        </button>
      </div>
      {serviceType === 'tree' ? <TreeRequestForm /> : <WaterwayRequestForm />}
    </ServicePageLayout>
  )
}
