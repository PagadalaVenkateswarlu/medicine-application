import { useState } from 'react'
import './ClinicalFlowMap.css'

const defaultNodes = [
  { id: 'identity', title: 'Identity & Consent Gate', detail: 'Verified identity and explicit consent', status: 'passed' },
  { id: 'recalls', title: 'CDSCO Recall & Schedule X', detail: 'Recall, schedule, and dispensing rules', status: 'passed' },
  { id: 'clinical', title: 'Renal & LASA / Interaction', detail: 'eGFR, interactions, and look-alike/sound-alike checks', status: 'warning' },
  { id: 'pharmacist', title: 'Store Stock & Pharmacist Sign-Off', detail: 'Verified stock and responsible pharmacist review', status: 'active' },
]

export default function ClinicalFlowMap({ nodes = defaultNodes, context = 'customer' }) {
  const [activeNode, setActiveNode] = useState(nodes[0]?.id)
  const selected = nodes.find((node) => node.id === activeNode) || nodes[0]

  return (
    <section className="clinical-flow-map" aria-labelledby={`clinical-flow-map-${context}`}>
      <div className="clinical-flow-map-heading">
        <div>
          <span>CLINICAL SAFETY PIPELINE</span>
          <h3 id={`clinical-flow-map-${context}`}>{context === 'owner' ? 'Store review flow' : 'Customer safety flow'}</h3>
        </div>
        {selected && <b className={`clinical-flow-status is-${selected.status}`}>{selected.status}</b>}
      </div>
      <div className="clinical-flow-map-rail" role="list">
        {nodes.map((node, index) => (
          <div className="clinical-flow-map-step" role="listitem" key={node.id}>
            {index > 0 && <span className="clinical-flow-map-link" aria-hidden="true" />}
            <button
              type="button"
              className={`clinical-flow-map-node is-${node.status}`}
              aria-pressed={activeNode === node.id}
              onClick={() => setActiveNode(node.id)}
            >
              <span>{index + 1}</span>
              <strong>{node.title}</strong>
              <small>{node.detail}</small>
            </button>
          </div>
        ))}
      </div>
      {selected && (
        <p className="clinical-flow-map-detail" role="status">
          <strong>{selected.title}</strong> · {selected.detail}
        </p>
      )}
    </section>
  )
}
