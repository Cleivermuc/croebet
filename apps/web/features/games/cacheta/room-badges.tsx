import { gameSettingBadges, getGameDefinition } from "@croebet/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

/** Badges do cartão da sala de Cacheta no lobby: vidas informativas e regras em modal. */
export function CachetaRoomBadges({ options }: { options: unknown }) {
  const definition = getGameDefinition("cacheta")!;
  const badges = gameSettingBadges(definition, options);
  const lives = badges.find(badge => badge.key === "lives");
  // As vidas ficam fora das regras para não duplicar a informação no badge de +N.
  const rules = badges.filter(badge => badge.key !== "lives").map(badge => {
    const field = definition.settings.find(item => item.key === badge.key);
    return {
      key: badge.key,
      label: field?.type === "select" ? `${field.label}: ${badge.label}` : badge.label,
    };
  });

  return (
    <>
      {lives && <Badge variant="secondary">{lives.label}</Badge>}
      <Dialog>
        <DialogTrigger asChild>
          <Button
            variant="secondary"
            size="sm"
            className="rounded-full"
            onClick={event => event.stopPropagation()}
          >
            {rules.length > 0 ? `+${rules.length} regras` : "Sem regras"}
          </Button>
        </DialogTrigger>
        <DialogContent
          aria-describedby={undefined}
          className="max-h-[85dvh] w-[min(34rem,calc(100%-2rem))] overflow-y-auto"
        >
          <DialogTitle>Regras da sala</DialogTitle>
          {rules.length > 0 ? (
            <ul className="mt-4 divide-y divide-contrast/6 text-sm">
              {rules.map(rule => <li key={rule.key} className="py-2">{rule.label}</li>)}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted">Nenhuma regra ativa além da configuração padrão.</p>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
