import type { Mermaid } from 'mermaid'
import { useEffect, useId, useRef, useState } from 'react'

type MermaidState =
  | { status: 'pending' }
  | { status: 'rendered'; svg: string }
  | { status: 'error' }

let mermaidPromise: Promise<Mermaid> | undefined

function loadMermaid() {
  mermaidPromise ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'neutral',
      flowchart: { htmlLabels: false },
    })
    return mermaid
  })
  return mermaidPromise
}

function MermaidSource({ definition, error }: { definition: string; error: boolean }) {
  return (
    <div className="mermaid-diagram" data-state={error ? 'error' : 'pending'}>
      {error ? (
        <div className="mermaid-diagram__error" role="status">
          Diagram could not be rendered.
        </div>
      ) : null}
      <pre>
        <code className="language-mermaid">{definition}</code>
      </pre>
    </div>
  )
}

export function MermaidDiagram({ definition }: { definition: string }) {
  const reactId = useId().replaceAll(':', '')
  const [state, setState] = useState<MermaidState>({ status: 'pending' })
  const svgContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    setState({ status: 'pending' })

    void loadMermaid()
      .then((mermaid) => mermaid.render(`mermaid-${reactId}`, definition))
      .then(({ svg }) => {
        if (!cancelled) setState({ status: 'rendered', svg })
      })
      .catch(() => {
        if (!cancelled) setState({ status: 'error' })
      })

    return () => {
      cancelled = true
    }
  }, [definition, reactId])

  useEffect(() => {
    const container = svgContainerRef.current
    if (!container || state.status !== 'rendered') return

    const document = new DOMParser().parseFromString(state.svg, 'image/svg+xml')
    const svg = document.documentElement
    if (svg.nodeName.toLowerCase() !== 'svg' || document.querySelector('parsererror')) {
      setState({ status: 'error' })
      return
    }

    container.replaceChildren(window.document.importNode(svg, true))
    return () => {
      container.replaceChildren()
    }
  }, [state])

  if (state.status !== 'rendered') {
    return <MermaidSource definition={definition} error={state.status === 'error'} />
  }

  return (
    <div className="mermaid-diagram" data-state="rendered">
      <div
        aria-label="Mermaid diagram"
        className="mermaid-diagram__svg"
        ref={svgContainerRef}
        role="img"
      />
    </div>
  )
}
