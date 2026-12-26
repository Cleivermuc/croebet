"use client";

import { useState } from "react";
import type { Lobby } from "@croebet/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { randomUUID } from "@/lib/uuid";
import { suggestLobbyIdea } from "./match-api";

export function LobbyIdeaDialog({ code, label, disabled, onLobbyChange }: {
  code: string; label: string; disabled: boolean; onLobbyChange: (lobby: Lobby) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(name: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const lobby = await suggestLobbyIdea(code, name, randomUUID());
      if (lobby.status === "lobby") onLobbyChange(lobby);
      setOpen(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível enviar a sugestão.");
    } finally {
      setBusy(false);
    }
  }
  return <Dialog open={open} onOpenChange={next => { if (!busy) { setOpen(next); setError(""); } }}>
    <DialogTrigger asChild><Button variant="ghost" disabled={disabled}>{label}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined}>
      <DialogTitle>{label}</DialogTitle>
      <form className="mt-5 grid gap-4" onSubmit={event => {
        event.preventDefault();
        void submit(String(new FormData(event.currentTarget).get("name")));
      }}>
        <Field>Sua ideia<Input name="name" required maxLength={24} pattern=".*\S.*" autoComplete="off" /></Field>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" loading={busy} className="w-full bg-tertiary text-white">Enviar ao host</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
