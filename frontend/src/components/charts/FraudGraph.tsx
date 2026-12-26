import cytoscape from 'cytoscape';
import { Maximize2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/hooks/useTheme';
import type { GraphResult } from '@/lib/api';
import { cn } from '@/lib/utils';

const KIND_META: Record<string, { color: string; label: string }> = {
  entry: { color: '#10b981', label: 'Report' },
  domain: { color: '#f59e0b', label: 'Domain' },
  upi: { color: '#f97316', label: 'UPI ID' },
  phone: { color: '#ef4444', label: 'Phone' },
  email: { color: '#38bdf8', label: 'Email' },
  crypto_wallet: { color: '#a3a3a3', label: 'Wallet' },
  ip: { color: '#94a3b8', label: 'IP' },
};

type LayoutName = 'cose' | 'breadthfirst' | 'circle' | 'concentric';

const LAYOUTS: { id: LayoutName; label: string }[] = [
  { id: 'cose', label: 'Force' },
  { id: 'breadthfirst', label: 'Hierarchy' },
  { id: 'concentric', label: 'Concentric' },
  { id: 'circle', label: 'Circle' },
];

interface SelectedNode {
  id: string;
  label: string;
  kind: string;
  neighbors: { id: string; label: string; kind: string }[];
}

/** Interactive, evidence-only graph: report nodes connect to entities they actually share. */
export function FraudGraph({ graph }: { graph: GraphResult }) {
  const ref = useRef<HTMLDivElement>(null);
  const cyRef = useRef<cytoscape.Core | null>(null);
  const theme = useTheme();
  const [layout, setLayout] = useState<LayoutName>('cose');
  const [hiddenKinds, setHiddenKinds] = useState<Set<string>>(() => new Set());
  const [selected, setSelected] = useState<SelectedNode | null>(null);

  const presentKinds = useMemo(() => {
    const s = new Set<string>();
    for (const el of graph.elements) {
      if (el.data.kind && !el.data.source) s.add(el.data.kind);
    }
    return Array.from(s);
  }, [graph.elements]);

  const focusNode = (cy: cytoscape.Core, nodeId: string) => {
    const node = cy.$id(nodeId);
    if (!node.length) return;
    const neighborhood = node.closedNeighborhood();
    cy.elements().removeClass('dimmed focused');
    cy.elements().not(neighborhood).addClass('dimmed');
    node.addClass('focused');
    const neighbors = node.neighborhood('node').map((n) => ({
      id: n.id(),
      label: String(n.data('label') ?? n.id()),
      kind: String(n.data('kind') ?? 'other'),
    }));
    setSelected({
      id: node.id(),
      label: String(node.data('label') ?? node.id()),
      kind: String(node.data('kind') ?? 'other'),
      neighbors,
    });
  };

  useEffect(() => {
    if (!ref.current || !graph.elements.length) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const dark = theme === 'dark';
    const labelColor = dark ? '#e5e5e5' : '#0f1f1a';
    const edgeColor = dark ? '#525252' : '#94a3b8';

    const cy = cytoscape({
      container: ref.current,
      elements: graph.elements as cytoscape.ElementDefinition[],
      style: [
        {
          selector: 'node',
          style: {
            label: 'data(label)',
            'font-size': 9,
            color: labelColor,
            'background-color': (el: cytoscape.NodeSingular) =>
              KIND_META[el.data('kind') as string]?.color ?? '#737373',
            shape: (el: cytoscape.NodeSingular) =>
              el.data('kind') === 'entry' ? 'round-rectangle' : 'ellipse',
            width: (el: cytoscape.NodeSingular) => (el.data('kind') === 'entry' ? 22 : 18),
            height: (el: cytoscape.NodeSingular) => (el.data('kind') === 'entry' ? 22 : 18),
            'border-width': 1.5,
            'border-color': dark ? '#0b1411' : '#ffffff',
            'transition-property': 'opacity, border-width, border-color',
            'transition-duration': 180,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 1.2,
            'line-color': edgeColor,
            opacity: 0.7,
            'transition-property': 'opacity, line-color, width',
            'transition-duration': 180,
          },
        },
        {
          selector: '.dimmed',
          style: { opacity: 0.14 },
        },
        {
          selector: 'node.focused',
          style: {
            'border-width': 3,
            'border-color': '#10b981',
          },
        },
        {
          selector: '.hidden-kind',
          style: { display: 'none' },
        },
      ],
      layout: { name: layout, animate: !reduced, padding: 28 },
    });

    cyRef.current = cy;
    cy.on('tap', 'node', (evt) => focusNode(cy, evt.target.id()));
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        cy.elements().removeClass('dimmed focused');
        setSelected(null);
      }
    });

    return () => {
      cyRef.current = null;
      cy.destroy();
    };
  }, [graph, layout, theme]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.nodes().forEach((n) => {
      const kind = String(n.data('kind') ?? '');
      if (hiddenKinds.has(kind)) n.addClass('hidden-kind');
      else n.removeClass('hidden-kind');
    });
    cy.edges().forEach((e) => {
      if (e.source().hasClass('hidden-kind') || e.target().hasClass('hidden-kind')) {
        e.addClass('hidden-kind');
      } else {
        e.removeClass('hidden-kind');
      }
    });
  }, [hiddenKinds]);

  const toggleKind = (kind: string) =>
    setHiddenKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const resetView = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().removeClass('dimmed focused');
    setSelected(null);
    cy.fit(undefined, 28);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Graph layout" className="flex flex-wrap items-center gap-1">
          {LAYOUTS.map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setLayout(l.id)}
              aria-pressed={layout === l.id}
              className={cn(
                'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                layout === l.id
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Zoom in"
            onClick={() => {
              const cy = cyRef.current;
              if (cy)
                cy.zoom({
                  level: cy.zoom() * 1.25,
                  renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                });
            }}
          >
            <ZoomIn aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Zoom out"
            onClick={() => {
              const cy = cyRef.current;
              if (cy)
                cy.zoom({
                  level: cy.zoom() * 0.8,
                  renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                });
            }}
          >
            <ZoomOut aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Fit graph to view"
            onClick={() => cyRef.current?.fit(undefined, 28)}
          >
            <Maximize2 aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Reset selection"
            onClick={resetView}
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {presentKinds.length > 0 && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter node types"
        >
          {presentKinds.map((kind) => {
            const meta = KIND_META[kind] ?? { color: '#737373', label: kind };
            const hidden = hiddenKinds.has(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggleKind(kind)}
                aria-pressed={!hidden}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] transition-opacity',
                  hidden
                    ? 'border-border opacity-40'
                    : 'border-border bg-secondary text-foreground',
                )}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: meta.color }}
                />
                {meta.label}
              </button>
            );
          })}
        </div>
      )}

      <div className={cn('grid gap-3', selected && 'lg:grid-cols-[1fr_260px]')}>
        <div
          ref={ref}
          role="img"
          aria-label={`Fraud graph with ${graph.stats.nodes ?? 0} nodes and ${graph.stats.clusters ?? 0} clusters`}
          className="h-[420px] w-full rounded-md border bg-background"
        />
        {selected && (
          <aside className="space-y-3 rounded-md border bg-background p-4 text-sm">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  {KIND_META[selected.kind]?.label ?? selected.kind}
                </p>
                <p className="mt-0.5 break-all font-mono text-xs font-semibold">{selected.label}</p>
              </div>
              <button
                type="button"
                onClick={resetView}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Clear
              </button>
            </div>
            <div>
              <p className="mb-1.5 text-xs text-muted-foreground">
                Connected nodes ({selected.neighbors.length})
              </p>
              {selected.neighbors.length === 0 ? (
                <p className="text-xs text-muted-foreground">No direct links.</p>
              ) : (
                <ul className="max-h-64 space-y-1 overflow-auto">
                  {selected.neighbors.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => cyRef.current && focusNode(cyRef.current, n.id)}
                        className="flex w-full items-center gap-2 rounded border border-border/70 px-2 py-1 text-left font-mono text-[11px] hover:border-primary/50 hover:bg-secondary"
                      >
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: KIND_META[n.kind]?.color ?? '#737373' }}
                        />
                        <span className="truncate">{n.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
