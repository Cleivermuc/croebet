import { getGameDefinition, gameOptionsSchema, type GameDefinition, type GameOptions, type SettingField } from "@croebet/shared";

export type GamePreferences = {
  count: number;
  options: GameOptions;
  casual: boolean;
  entry: number;
};

export type SavedSettingList = {
  id: string;
  name: string;
  items: string[];
};

export const savedListLimit = 20;
export const savedListNameMax = 32;
export const savedListKey = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function savedListsStorageKey(game: string, fieldKey: string, userId: string) {
  return `croebet:${game}:lists:${fieldKey}:${userId}`;
}

export function readSavedLists(
  game: string,
  fieldKey: string,
  userId: string,
  rules: Pick<NonNullable<SettingField["list"]>, "item" | "min" | "max" | "key">,
  storage?: Storage,
): SavedSettingList[] {
  try {
    const source = storage ?? window.localStorage;
    const raw = source.getItem(savedListsStorageKey(game, fieldKey, userId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const keyOf = rules.key ?? ((value: string) => value.toLocaleLowerCase());
    const valid: SavedSettingList[] = [];
    const seenNames = new Set<string>();
    for (const entry of parsed) {
      if (valid.length >= savedListLimit) break;
      if (!entry || typeof entry !== "object") continue;
      const { id, name, items } = entry as Record<string, unknown>;
      if (typeof id !== "string" || !id || typeof name !== "string") continue;
      const trimmedName = name.trim();
      if (!trimmedName || trimmedName.length > savedListNameMax) continue;
      const nameKey = savedListKey(trimmedName);
      if (seenNames.has(nameKey)) continue;
      if (!Array.isArray(items) || items.length < rules.min || items.length > rules.max) continue;
      const validatedItems: string[] = [];
      const seenItems = new Set<string>();
      let ok = true;
      for (const item of items) {
        const result = rules.item.safeParse(item);
        if (!result.success) { ok = false; break; }
        const itemKey = keyOf(result.data);
        if (seenItems.has(itemKey)) { ok = false; break; }
        seenItems.add(itemKey);
        validatedItems.push(result.data);
      }
      if (!ok) continue;
      seenNames.add(nameKey);
      valid.push({ id, name: trimmedName, items: validatedItems });
    }
    return valid;
  } catch {
    return [];
  }
}

export function saveSavedLists(
  game: string,
  fieldKey: string,
  userId: string,
  lists: SavedSettingList[],
  storage: Storage = window.localStorage,
) {
  storage.setItem(savedListsStorageKey(game, fieldKey, userId), JSON.stringify(lists.slice(0, savedListLimit)));
}

export function defaultGamePreferences(definition: GameDefinition): GamePreferences {
  return {
    count: definition.minPlayers,
    options: gameOptionsSchema.parse(definition.defaults),
    casual: definition.casual?.only === true,
    entry: 0,
  };
}

export function readGamePreferences(game: string, userId: string, storage?: Storage): GamePreferences {
  const definition = getGameDefinition(game);
  if (!definition) throw Error("Jogo não registrado.");
  const fallback = defaultGamePreferences(definition);
  try {
    const source = storage ?? window.localStorage;
    const key = `croebet:${game}:setup`;
    const accountSetup = source.getItem(`${key}:${userId}`);
    const raw = accountSetup ?? source.getItem(key);
    if (!raw) return fallback;

    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== "object") return fallback;
    const rawOptions = "options" in saved ? saved.options : Object.fromEntries(Object.entries(saved).filter(([key]) => key !== "count"));
    const options = gameOptionsSchema.parse(definition.options.parse(rawOptions));
    const count = "count" in saved ? Number(saved.count) : NaN;
    if (!Number.isInteger(count) || count < definition.minPlayers || count > definition.maxPlayers(options)) return fallback;

    const casual = fallback.casual || (!!accountSetup && !!definition.casual && "casual" in saved && saved.casual === true);
    const entry = accountSetup && definition.croins && !definition.beta && "entry" in saved
      && typeof saved.entry === "number" && Number.isSafeInteger(saved.entry) && saved.entry > 0 ? saved.entry : 0;
    return { count, options, casual, entry };
  } catch {
    return fallback;
  }
}

export function saveGamePreferences(game: string, userId: string, preferences: GamePreferences, storage: Storage = window.localStorage) {
  const definition = getGameDefinition(game);
  if (!definition) throw Error("Jogo não registrado.");
  const { count, casual, entry } = preferences;
  const options = gameOptionsSchema.parse(definition.options.parse(preferences.options));
  if (!Number.isInteger(count) || count < definition.minPlayers || count > definition.maxPlayers(options)) throw Error("Quantidade inválida.");
  storage.setItem(`croebet:${game}:setup:${userId}`, JSON.stringify({ count, options, casual, entry }));
}
