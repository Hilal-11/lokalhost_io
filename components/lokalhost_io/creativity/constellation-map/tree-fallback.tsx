"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { MapData, MapHub, MapLeaf } from "./layout";
import { Badge } from "./popover";

export interface TreeFallbackProps {
  data: MapData;
  icon: React.ReactNode;
  renderPopover?: (node: MapHub | MapLeaf) => React.ReactNode;
  onNodeClick?: (node: MapHub | MapLeaf) => void;
  className?: string;
}

const ring = "outline-none focus-visible:[outline:2px_solid_var(--cm-accent)] focus-visible:[outline-offset:2px]";

/**
 * Phone layout (< 600px): a radial map is unreadable on a narrow screen, so
 * the same data becomes a vertical tree. Hubs are an accordion, leaves are
 * chips, and the popover content shows inline under the selected chip.
 */
export function TreeFallback({ data, icon, renderPopover, onNodeClick, className }: TreeFallbackProps) {
  const [open, setOpen] = React.useState<string | null>(data.hubs[0]?.id ?? null);
  const [selected, setSelected] = React.useState<string | null>(null);

  return (
    <div className={cn("py-2", className)}>
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center">{icon}</span>
        {data.root.href ? (
          <a href={data.root.href} className={cn("rounded-md font-sans text-[26px] font-semibold leading-none tracking-[-0.035em] text-[color:var(--cm-ink)]", ring)}>
            {data.root.label}
          </a>
        ) : (
          <span className={"font-sans text-[26px] font-semibold leading-none tracking-[-0.035em] text-[color:var(--cm-ink)]"}>{data.root.label}</span>
        )}
      </div>

      <ul className="relative ml-[17px] mt-4 border-l border-[color:var(--cm-line)]">
        {data.hubs.map((hub) => {
          const isOpen = open === hub.id;
          const panelId = `cm-tree-${hub.id}`;
          const leaf = hub.leaves.find((l) => l.id === selected);
          return (
            <li key={hub.id} className="relative pl-5">
              {/* connector tick */}
              <span aria-hidden className="absolute left-0 top-[25px] h-px w-3.5 bg-[color:var(--cm-line)]" />
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => {
                  setOpen(isOpen ? null : hub.id);
                  setSelected(null);
                  onNodeClick?.(hub);
                }}
                className={cn("group flex w-full items-center justify-between gap-3 rounded-lg py-2.5 pr-1 text-left", ring)}
              >
                <span className={"font-mono text-[14px] font-medium leading-tight tracking-tight text-[color:var(--cm-ink)]"}>{hub.label}</span>
                <span className="flex items-center gap-2 font-sans text-[12px] text-[color:var(--cm-muted)]">
                  {hub.leaves.length}
                  <svg
                    aria-hidden
                    viewBox="0 0 16 16"
                    className={cn("size-3.5 transition-transform duration-300 motion-reduce:transition-none", isOpen && "rotate-180")}
                  >
                    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
              </button>

              {isOpen && (
                <div id={panelId} className="pb-4 transition-[opacity,translate] duration-300 starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none">
                  {hub.description && <p className="mb-3 font-sans text-[13.5px] leading-[1.5] text-[color:var(--cm-muted)]">{hub.description}</p>}
                  <div className="flex flex-wrap gap-2">
                    {hub.leaves.map((l) => (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={selected === l.id}
                        onClick={() => {
                          setSelected(selected === l.id ? null : l.id);
                          onNodeClick?.(l);
                        }}
                        className={cn(
                          "inline-flex h-8 items-center gap-1.5 rounded-full border bg-[color:var(--cm-card)] px-3 font-mono text-[12px] transition-colors",
                          selected === l.id
                            ? "border-[color:var(--cm-line-active)] text-[color:var(--cm-ink)]"
                            : "border-[color:var(--cm-line)] text-[color:var(--cm-muted)]",
                          ring
                        )}
                      >
                        {l.label}
                        {l.badge && <Badge badge={l.badge} />}
                      </button>
                    ))}
                  </div>

                  {leaf && (
                    <div
                      key={leaf.id}
                      className="mt-3 rounded-[14px] border border-[color:var(--cm-card-border)] bg-[color:var(--cm-card)] p-4 transition-[opacity,translate] duration-200 starting:-translate-y-1 starting:opacity-0 motion-reduce:transition-none"
                    >
                      {renderPopover ? (
                        renderPopover(leaf)
                      ) : (
                        <>
                          <p className="font-sans text-[14px] font-medium text-[color:var(--cm-ink)]">{leaf.label}</p>
                          {leaf.description && <p className="mt-1 font-sans text-[14px] leading-[1.5] text-[color:var(--cm-muted)]">{leaf.description}</p>}
                          {leaf.href && (
                            <a
                              href={leaf.href}
                              className={cn(
                                "mt-3 inline-flex h-8 items-center gap-1.5 rounded-full border border-[color:var(--cm-card-border)] px-3.5 font-sans text-[13px] font-medium text-[color:var(--cm-ink)]",
                                ring
                              )}
                            >
                              Learn more <span aria-hidden>→</span>
                            </a>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
