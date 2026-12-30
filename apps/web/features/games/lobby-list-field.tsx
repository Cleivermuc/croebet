"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Check, ChevronRight, GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";
import type { SettingField } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { randomUUID } from "@/lib/uuid";
import { cn } from "@/lib/utils";
import {
  readSavedLists,
  saveSavedLists,
  savedListKey,
  savedListLimit,
  savedListNameMax,
  type SavedSettingList,
} from "./setup-storage";

type Idea = { name: string; by: string };

/** Edits a `list` setting inside a modal with add, inline edit, remove, reorder, and saved lists. */
export function LobbyListField({ label, rules, items, ideas, storage, disabled = false, onSave }: {
  label: string;
  rules: NonNullable<SettingField["list"]>;
  items: string[];
  ideas: Idea[];
  storage?: { gameId: string; fieldKey: string; userId: string };
  disabled?: boolean;
  onSave: (items: string[], remainingIdeas: Idea[]) => void;
}) {
  const errorId = useId();
  const editErrorId = useId();
  const presetErrorId = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(items);
  const [handledIdeas, setHandledIdeas] = useState<Set<string>>(() => new Set());
  const [input, setInput] = useState("");
  const [error, setError] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editError, setEditError] = useState("");
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [savedLists, setSavedLists] = useState<SavedSettingList[]>([]);
  const [presetName, setPresetName] = useState("");
  const [presetStatus, setPresetStatus] = useState<{ kind: "error" | "ok"; message: string } | null>(null);

  const keyOf = rules.key ?? ((value: string) => value.toLocaleLowerCase());
  const full = draft.length >= rules.max;
  const atMin = draft.length <= rules.min;
  const visibleIdeas = ideas.filter(idea => !handledIdeas.has(idea.name));

  function openDialog() {
    setDraft(items);
    setHandledIdeas(new Set());
    setInput("");
    setError("");
    setEditingIndex(null);
    setEditValue("");
    setEditError("");
    setDragIndex(null);
    setDropIndex(null);
    setPresetName("");
    setPresetStatus(null);
    setSavedLists(storage ? readSavedLists(storage.gameId, storage.fieldKey, storage.userId, rules) : []);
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

  function startEdit(index: number) {
    setEditingIndex(index);
    setEditValue(draft[index]);
    setEditError("");
    setError("");
  }

  function cancelEdit() {
    setEditingIndex(null);
    setEditValue("");
    setEditError("");
  }

  function confirmEdit() {
    if (editingIndex === null) return;
    const parsed = rules.item.safeParse(editValue);
    if (!parsed.success) return setEditError(parsed.error.issues[0].message);
    if (draft.some((item, itemIndex) => itemIndex !== editingIndex && keyOf(item) === keyOf(parsed.data))) {
      return setEditError("Esse item já está na lista.");
    }
    setDraft(current => current.map((item, itemIndex) => itemIndex === editingIndex ? parsed.data : item));
    cancelEdit();
  }

  function remove(index: number) {
    if (draft.length <= rules.min) return;
    if (editingIndex === index) cancelEdit();
    else if (editingIndex !== null && index < editingIndex) setEditingIndex(editingIndex - 1);
    setDraft(current => current.filter((_, itemIndex) => itemIndex !== index));
    setError("");
  }

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= draft.length || editingIndex !== null) return;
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

  function savePreset() {
    if (!storage) return;
    if (editingIndex !== null) return setPresetStatus({ kind: "error", message: "Confirme ou cancele a edição antes de salvar a lista." });
    const trimmed = presetName.trim();
    if (!trimmed) return setPresetStatus({ kind: "error", message: "Informe um nome para a lista." });
    if (trimmed.length > savedListNameMax) return setPresetStatus({ kind: "error", message: `Use até ${savedListNameMax} caracteres.` });
    if (draft.length < rules.min || draft.length > rules.max) return;
    const existingIndex = savedLists.findIndex(list => savedListKey(list.name) === savedListKey(trimmed));
    if (existingIndex === -1 && savedLists.length >= savedListLimit) {
      return setPresetStatus({ kind: "error", message: `Você atingiu o limite de ${savedListLimit} listas salvas.` });
    }
    const next = existingIndex >= 0
      ? savedLists.map((list, index) => index === existingIndex ? { ...list, name: trimmed, items: [...draft] } : list)
      : [...savedLists, { id: randomUUID(), name: trimmed, items: [...draft] }];
    try {
      saveSavedLists(storage.gameId, storage.fieldKey, storage.userId, next);
      setSavedLists(next);
      setPresetName("");
      setPresetStatus({ kind: "ok", message: existingIndex >= 0 ? `Lista "${trimmed}" atualizada.` : `Lista "${trimmed}" salva.` });
    } catch {
      setPresetStatus({ kind: "error", message: "Não foi possível salvar neste navegador." });
    }
  }

  function applyPreset(list: SavedSettingList) {
    cancelEdit();
    setDraft([...list.items]);
    setError("");
    setPresetStatus({ kind: "ok", message: `Lista "${list.name}" carregada.` });
  }

  function deletePreset(list: SavedSettingList) {
    if (!storage) return;
    const next = savedLists.filter(entry => entry.id !== list.id);
    try {
      saveSavedLists(storage.gameId, storage.fieldKey, storage.userId, next);
      setSavedLists(next);
      setPresetStatus(null);
    } catch {
      setPresetStatus({ kind: "error", message: "Não foi possível remover neste navegador." });
    }
  }

  function save() {
    if (draft.length < rules.min || draft.length > rules.max || editingIndex !== null) return;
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
        className="w-[min(30rem,calc(100%-2rem))]"
        footer={
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted tabular-nums">
              {draft.length} de {rules.max}
              {full ? " · Máximo" : atMin ? ` · Mínimo de ${rules.min}` : ""}
            </p>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>Cancelar</Button>
              <Button
                variant="tertiary"
                disabled={disabled || editingIndex !== null || draft.length < rules.min || draft.length > rules.max}
                onClick={save}
              >
                Salvar
              </Button>
            </div>
          </div>
        }
      >
        <DialogTitle>{label}</DialogTitle>
        <DialogDescription>Adicione, edite, remova ou escolha a ordem da lista.</DialogDescription>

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
            {draft.map((item, index) => {
              const isEditing = editingIndex === index;
              const canDrag = draft.length > 1 && editingIndex === null;
              return (
                <li
                  key={item}
                  draggable={canDrag}
                  onDragStart={event => {
                    if (!canDrag) return;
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
                    "rounded-panel bg-contrast/6 py-1.5 pr-1.5 pl-2 text-sm transition-shadow",
                    canDrag && "cursor-grab active:cursor-grabbing",
                    dragIndex === index && "opacity-45",
                    dropIndex === index && dragIndex !== null && dragIndex !== index && "ring-2 ring-brand/60",
                  )}
                >
                  {isEditing ? (
                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-4 shrink-0 text-center text-xs text-muted tabular-nums" aria-hidden="true">{index + 1}</span>
                        <Input
                          autoFocus
                          className="h-9 flex-1"
                          value={editValue}
                          maxLength={rules.length}
                          aria-label={`Editar nome de ${item}`}
                          aria-invalid={!!editError || undefined}
                          aria-describedby={editErrorId}
                          onChange={event => { setEditValue(event.target.value); setEditError(""); }}
                          onKeyDown={event => {
                            if (event.key === "Enter") { event.preventDefault(); confirmEdit(); }
                            else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); cancelEdit(); }
                          }}
                        />
                        <Button
                          variant="tertiary"
                          size="icon-sm"
                          className="rounded-panel"
                          aria-label="Confirmar edição"
                          onClick={confirmEdit}
                        >
                          <Check className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-panel"
                          aria-label="Cancelar edição"
                          onClick={cancelEdit}
                        >
                          <X className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                      <p id={editErrorId} aria-live="polite" className="pl-5 text-xs text-destructive empty:hidden">{editError}</p>
                    </div>
                  ) : (
                    <div className="flex min-w-0 items-center gap-1">
                      <GripVertical className="size-4 shrink-0 text-muted" aria-hidden="true" />
                      <span className="w-4 shrink-0 text-center text-xs text-muted tabular-nums" aria-hidden="true">{index + 1}</span>
                      <span className="min-w-0 flex-1 font-medium wrap-anywhere">{item}</span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="rounded-panel"
                        aria-label={`Editar ${item}`}
                        onClick={() => startEdit(index)}
                      >
                        <Pencil className="size-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="rounded-panel"
                        aria-label={`Mover ${item} para cima`}
                        disabled={index === 0 || editingIndex !== null}
                        onClick={() => move(index, index - 1)}
                      >
                        <ArrowUp className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="rounded-panel"
                        aria-label={`Mover ${item} para baixo`}
                        disabled={index === draft.length - 1 || editingIndex !== null}
                        onClick={() => move(index, index + 1)}
                      >
                        <ArrowDown className="size-4" aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="rounded-panel"
                        aria-label={`Remover ${item}`}
                        disabled={atMin}
                        onClick={() => remove(index)}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          {storage && (
            <section className="grid gap-3 border-t border-contrast/6 pt-4" aria-label="Listas salvas">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold">Listas salvas</h3>
                <span className="text-xs text-muted">Salvas neste navegador</span>
              </div>
              <div className="grid gap-1.5">
                <div className="flex gap-2">
                  <Input
                    aria-label="Nome da lista"
                    placeholder="Ex.: Clássico, Difícil..."
                    maxLength={savedListNameMax}
                    value={presetName}
                    aria-invalid={presetStatus?.kind === "error" || undefined}
                    aria-describedby={presetErrorId}
                    onChange={event => { setPresetName(event.target.value); setPresetStatus(null); }}
                    onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); savePreset(); } }}
                  />
                  <Button variant="secondary" className="shrink-0" onClick={savePreset}>
                    <Bookmark className="size-4" aria-hidden="true" />
                    Salvar lista
                  </Button>
                </div>
                <p
                  id={presetErrorId}
                  aria-live="polite"
                  className={cn(
                    "text-xs empty:hidden",
                    presetStatus?.kind === "error" ? "text-destructive" : "text-tertiary",
                  )}
                >
                  {presetStatus?.message ?? ""}
                </p>
              </div>
              {savedLists.length > 0 && (
                <ul className="grid gap-1.5">
                  {savedLists.map(list => (
                    <li key={list.id} className="flex min-w-0 items-center gap-2 rounded-panel bg-contrast/6 py-1.5 pr-1.5 pl-3 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{list.name}</span>
                        <span className="block text-xs text-muted">{list.items.length} {label.toLocaleLowerCase()}</span>
                      </span>
                      <Button variant="secondary" size="sm" aria-label={`Usar lista ${list.name}`} onClick={() => applyPreset(list)}>
                        Usar
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="rounded-panel" aria-label={`Excluir lista ${list.name}`} onClick={() => deletePreset(list)}>
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {visibleIdeas.length > 0 && (
            <section className="grid gap-2 border-t border-contrast/6 pt-4" aria-label="Sugestões da sala">
              <h3 className="text-sm font-semibold">Sugestões da sala</h3>
              <ul className="grid gap-2">
                {visibleIdeas.map(idea => (
                  <li
                    key={idea.name}
                    className="flex min-w-0 flex-wrap items-center gap-2 rounded-panel bg-contrast/6 p-2 pl-3 text-sm"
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
