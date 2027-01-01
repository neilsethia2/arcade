import type { TableRules } from "../engine";
import { galaxyRules } from "../rules/galaxy";
import { monsterRules } from "../rules/monster";
import { sharkRules } from "../rules/shark";
import { GALAXY } from "./galaxy";
import { MONSTER } from "./monster";
import { SHARK_BAY } from "./shark";
import type { TableDef, TableId } from "./types";

/** Every table in the cabinet, in the order the picker shows them. */
export const TABLES: Array<{ table: TableDef; rules: TableRules; board: string }> = [
  { table: GALAXY, rules: galaxyRules, board: "score" },
  { table: MONSTER, rules: monsterRules, board: "monster" },
  { table: SHARK_BAY, rules: sharkRules, board: "shark" },
];

export function tableEntry(id: TableId) {
  return TABLES.find((entry) => entry.table.id === id) ?? TABLES[0];
}
