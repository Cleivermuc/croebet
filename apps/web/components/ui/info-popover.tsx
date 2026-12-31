"use client";

import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type InfoPopoverProps = {
  /** Rótulo da opção; usado no nome acessível do botão e no título do popover. */
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
  className?: string;
};

export function InfoPopover({ label, open, onOpenChange, children, className }: InfoPopoverProps) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const content = contentRef.current;
    if (!trigger || !content) return;
    const triggerRect = trigger.getBoundingClientRect();
    const contentRect = content.getBoundingClientRect();
    const margin = 12;
    const gap = 8;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const sideLeft = triggerRect.left - gap - contentRect.width;
    let left: number;
    let top: number;
    if (sideLeft >= margin) {
      // Deixa a coluna de ícones livre para trocar de explicação com um clique.
      left = sideLeft;
      top = Math.min(
        Math.max(triggerRect.top, margin),
        Math.max(margin, viewportHeight - margin - contentRect.height),
      );
    } else {
      left = Math.min(
        Math.max(triggerRect.left + triggerRect.width / 2 - contentRect.width / 2, margin),
        Math.max(margin, viewportWidth - margin - contentRect.width),
      );
      top = triggerRect.bottom + gap;
      if (top + contentRect.height > viewportHeight - margin) {
        const above = triggerRect.top - gap - contentRect.height;
        top = above >= margin
          ? above
          : Math.max(margin, viewportHeight - margin - contentRect.height);
      }
    }
    content.style.top = `${top}px`;
    content.style.left = `${left}px`;
    content.style.visibility = "visible";
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updatePosition);
    if (contentRef.current) observer?.observe(contentRef.current);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const close = () => onOpenChange(false);
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (triggerRef.current?.contains(target) || contentRef.current?.contains(target)) return;
      // Outro ícone de informação troca a explicação pelo próprio clique.
      if (target.closest('[data-slot="info-popover-trigger"]')) return;
      close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Fecha só a explicação, sem acionar o fechamento do diálogo de configurações.
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [open, onOpenChange]);

  return (
    <>
      <Button
        ref={triggerRef}
        variant="flat"
        size="icon-sm"
        data-slot="info-popover-trigger"
        aria-label={`Informação sobre ${label}`}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-describedby={open ? id : undefined}
        onClick={() => onOpenChange(!open)}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </Button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={contentRef}
          id={id}
          role="tooltip"
          data-slot="info-popover"
          className={cn(
            "pointer-events-auto fixed z-[70] w-72 max-w-[calc(100vw-1.5rem)] rounded-panel border border-contrast/12 bg-surface px-3 py-2.5 text-xs shadow-xl ring-1 ring-black/20",
            className,
          )}
          style={{ top: 0, left: 0, visibility: "hidden" }}
        >
          <p className="font-semibold text-foreground">{label}</p>
          <p className="mt-1 leading-relaxed text-muted">{children}</p>
        </div>,
        document.body,
      )}
    </>
  );
}
