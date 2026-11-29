import cytoscape from 'cytoscape';
import { useEffect, useRef } from 'react';
import type { GraphResult } from '@/lib/api';

const KIND_COLOR: Record<string, string> = {
  entry: '#10b981',
  domain: '#f59e0b',
  upi: '#f97316',
  phone: '#ef4444',
  email: '#38bdf8',
  crypto_wallet: '#a3a3a3',
  ip: '#a3a3a3',
};

/** Evidence-only graph: report nodes connect to entities they actually share. */
export function FraudGraph({ graph }: { graph: GraphResult }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current || !graph.elements.length) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const cy = cytoscape({
      container: ref.current,
      elements: graph.elements as cytoscape.ElementDefinition[],
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'font-size': 9,
            color: '#e5e5e5',
            'background-color': (el: cytoscape.NodeSingular) =>
              KIND_COLOR[el.data('kind') as string] ?? '#737373',
            shape: (el: cytoscape.NodeSingular) =>
              el.data('kind') === 'entry' ? 'round-rectangle' : 'ellipse',
            width: 18,
            height: 18,
          },
        },
        { selector: 'edge', style: { width: 1, 'line-color': '#525252' } },
      ],
      layout: { name: 'cose', animate: !reduced },
    });
    return () => cy.destroy();
  }, [graph]);
  return (
    <div
      ref={ref}
      role="img"
      aria-label={`Fraud graph with ${graph.stats.nodes ?? 0} nodes and ${graph.stats.clusters ?? 0} clusters`}
      className="h-80 w-full rounded-md border bg-background"
    />
  );
}
