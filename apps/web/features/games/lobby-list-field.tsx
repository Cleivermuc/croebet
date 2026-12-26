"use client";

import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import type { SettingField } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Edits a `list` setting. Ideas sent by people in the lobby wait for the host. */
export function LobbyListField({ label, rules, items, ideas, onChange, onAccept, onDismiss }: {
  label: string;
  rules: NonNullable<SettingField["list"]>;
  items: string[];
  ideas: { name: string; by: string }[];
  onChange: (items: string[]) => void;
  onAccept: (name: string) => void;
  onDismiss: (name: string) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const full = items.length >= rules.max;
  function add() {
    const parsed = rules.item.safeParse(draft);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (items.some(item => item.toLocaleLowerCase() === parsed.data.toLocaleLowerCase())) return setError("Esse item já está na lista.");
    setDraft("");
    setError("");
    onChange([...items, parsed.data]);
  }
  return <fieldset className="grid min-w-0 gap-3">
    <legend className="mb-2 text-sm font-semibold">{label} <span className="font-normal text-muted">{items.length} de {rules.max}</span></legend>
    <ul className="flex flex-wrap gap-2">{items.map(item => <li key={item} className="flex max-w-full items-center rounded-full bg-contrast/6 pl-3 text-sm">
      <span className="min-w-0 wrap-anywhere">{item}</span>
      <Button variant="flat" size="icon-sm" className="rounded-full" aria-label={`Remover ${item}`} disabled={items.length <= rules.min}
        onClick={() => onChange(items.filter(current => current !== item))}><X className="size-4" aria-hidden="true" /></Button>
    </li>)}</ul>
    <div className="flex gap-2">
      <Input aria-label={rules.addLabel} placeholder={rules.addLabel} maxLength={rules.length} value={draft} disabled={full}
        aria-invalid={!!error || undefined} aria-describedby={id}
        onChange={event => { setDraft(event.target.value); setError(""); }}
        onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); add(); } }} />
      <Button variant="secondary" size="icon" aria-label="Adicionar" disabled={full} onClick={add}><Plus className="size-4" aria-hidden="true" /></Button>
    </div>
    <p id={id} aria-live="polite" className="text-xs text-prediction-no empty:hidden">{error}</p>
    {ideas.length > 0 && <ul aria-label="Sugestões da sala" className="grid gap-2">{ideas.map(idea => <li key={idea.name}
      className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-contrast/6 p-2 pl-3 text-sm">
      <span className="min-w-0 flex-1 wrap-anywhere">{idea.name} <span className="text-muted">· {idea.by}</span></span>
      <Button variant="ghost" size="sm" aria-label={`Recusar ${idea.name}`} onClick={() => onDismiss(idea.name)}>Recusar</Button>
      <Button variant="secondary" size="sm" aria-label={`Aceitar ${idea.name}`} disabled={full} onClick={() => onAccept(idea.name)}>Aceitar</Button>
    </li>)}</ul>}
  </fieldset>;
}
