"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowUp, ChevronRight, GripVertical, Plus, X } from "lucide-react";
import type { SettingField } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Idea = { name: string; by: string };

/** Edits a `list` setting inside a modal with add, remove, and reorder controls. */
export function LobbyListField({ label, rules, items, ideas, disabled = false, onSave }: {
  label: string;
  rules: NonNullable<SettingField["list"]>;
  items: string[];
  ideas: Idea[];
  disabled?: boolean;
  onSave: (items: string[], remainingIdeas: Idea[]) => void;
}) {
  const errorId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(items);
  const [handledIdeas, setHandledIdeas] = useState<Set<string>>(() => new Set());
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const keyOf = rules.key ?? ((value: string) => value.toLocaleLowerCase());
  const full = draft.length >= rules.max;
  const atMin = draft.length <= rules.min;
  const visibleIdeas = ideas.filter(idea => !handledIdeas.has(idea.name));

  function openDialog() {
    setDraft(items);
    setHandledIdeas(new Set());
    setInput("");
    setError("");
    setDragIndex(null);
    setDropIndex(null);
    setOpen(true);
  }

  function add() {
    const parsed = rules.item.safeParse(input);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (draft.some(item => keyOf(item) === keyOf(parsed.data))) return setError("Esse item já está na lista.");
    setDraft(current => [...current, parsed.data]);
    setInput("");
    setError("");
  }

  function remove(index: number) {
    if (draft.length <= rules.min) return;
    setDraft(current => current.filter((_, itemIndex) => itemIndex !== index));
    setError("");
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= draft.length) return;
    setDraft(current => {
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setError("");
  }

  function acceptIdea(name: string) {
    if (full) return;
    setHandledIdeas(current => new Set(current).add(name));
    setDraft(current => current.some(item => keyOf(item) === keyOf(name)) ? current : [...current, name]);
    setError("");
  }

  function dismissIdea(name: string) {
    setHandledIdeas(current => new Set(current).add(name));
    setError("");
  }

  function save() {
    if (draft.length < rules.min || draft.length > rules.max) return;
    onSave(draft, visibleIdeas);
    setOpen(false);
  }

  return <>
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{label}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-muted">
          <span>{items.length} de {rules.max}</span>
          {ideas.length > 0 && (
            <Badge variant="default" size="sm">
              {ideas.length} {ideas.length === 1 ? "sugestão" : "sugestões"}
            </Badge>
          )}
        </p>
      </div>
      <Button
        variant="secondary"
        disabled={disabled}
        aria-label={`Editar ${label.toLocaleLowerCase()}`}
        onClick={openDialog}
      >
        Editar
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </div>

    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="w-[min(28rem,calc(100%-2rem))]"
        footer={
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted tabular-nums">
              {draft.length} de {rules.max}
              {full ? " · Máximo" : atMin ? ` · Mínimo de ${rules.min}` : ""}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button variant="tertiary" disabled={disabled || draft.length < rules.min || draft.length > rules.max} onClick={save}>Salvar</Button>
            </div>
          </div>
        }
      >
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>Adicione, remova ou escolha a ordem da lista.</DialogDescription>

        <div className="mt-5 grid gap-4">
          <div className="grid gap-1.5">
            <div className="flex gap-2">
              <Input
                aria-label={rules.addLabel}
                placeholder={rules.addLabel}
                maxLength={rules.length}
                value={input}
                disabled={full}
                aria-invalid={!!error || undefined}
                aria-describedby={errorId}
                onChange={event => { setInput(event.target.value); setError(""); }}
                onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }}
              />
              <Button variant="secondary" size="icon" aria-label="Adicionar" disabled={full} onClick={add}>
                <Plus className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <p id={errorId} aria-live="polite" className="text-xs text-destructive empty:hidden">{error}</p>
          </div>

          <ol aria-label={`Ordem de ${label.toLocaleLowerCase()}`} className="grid gap-1.5">
            {draft.map((item, index) => (
              <li
                key={item}
                draggable={draft.length > 1}
                onDragStart={event => {
                  setDragIndex(index);
                  setDropIndex(index);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", String(index));
                }}
                onDragOver={event => {
                  if (dragIndex === null) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropIndex !== index) setDropIndex(index);
                }}
                onDragLeave={() => {
                  if (dropIndex === index) setDropIndex(null);
                }}
                onDrop={event => {
                  event.preventDefault();
                  if (dragIndex !== null && dragIndex !== index) move(dragIndex, index);
                  setDragIndex(null);
                  setDropIndex(null);
                }}
                onDragEnd={() => {
                  setDragIndex(null);
                  setDropIndex(null);
                }}
                className={cn(
                  "flex min-w-0 items-center gap-1.5 rounded-xl bg-contrast/6 py-1.5 pr-1.5 pl-2 text-sm transition-shadow",
                  draft.length > 1 && "cursor-grab active:cursor-grabbing",
                  dragIndex === index && "opacity-45",
                  dropIndex === index && dragIndex !== null && dragIndex !== index && "ring-2 ring-brand/60",
                )}
              >
                <GripVertical className="size-4 shrink-0 text-muted" aria-hidden="true" />
                <span className="w-4 shrink-0 text-center text-xs text-muted tabular-nums" aria-hidden="true">{index + 1}</span>
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">{item}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-lg"
                  aria-label={`Mover ${item} para cima`}
                  disabled={index === 0}
                  onClick={() => move(index, index - 1)}
                >
                  <ArrowUp className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-lg"
                  aria-label={`Mover ${item} para baixo`}
                  disabled={index === draft.length - 1}
                  onClick={() => move(index, index + 1)}
                >
                  <ArrowDown className="size-4" aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="rounded-lg"
                  aria-label={`Remover ${item}`}
                  disabled={atMin}
                  onClick={() => remove(index)}
                >
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ol>

          {visibleIdeas.length > 0 && (
            <section className="grid gap-2 border-t border-contrast/6 pt-4" aria-label="Sugestões da sala">
              <h3 className="text-sm font-semibold">Sugestões da sala</h3>
              <ul className="grid gap-2">
                {visibleIdeas.map(idea => (
                  <li
                    key={idea.name}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-contrast/6 p-2 pl-3 text-sm"
                  >
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {idea.name} <span className="text-muted">· {idea.by}</span>
                    </span>
                    <Button variant="ghost" size="sm" aria-label={`Recusar ${idea.name}`} onClick={() => dismissIdea(idea.name)}>
                      Recusar
                    </Button>
                    <Button variant="secondary" size="sm" aria-label={`Aceitar ${idea.name}`} disabled={full} onClick={() => acceptIdea(idea.name)}>
                      Aceitar
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}
