import { getGameDefinition } from "@croebet/shared";
import { createMatch } from "../../dist/modules/matches/service.js";

// Recreate lobbies opened before the catalog stopped offering Dev on published games.
let setup = Promise.resolve();
export function createHistoricalDevLobby(pool, actor, session, input) {
  const creation = setup.then(async () => {
    const definition = getGameDefinition(input.game);
    const formerStatus = definition.developmentOnly;
    definition.developmentOnly = true;
    try {
      return await createMatch(pool, actor, session, input);
    } finally {
      definition.developmentOnly = formerStatus;
    }
  });
  setup = creation.catch(() => {});
  return creation;
}
