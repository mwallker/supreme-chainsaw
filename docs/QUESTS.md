# Writing quests

What the player sees of quests is in [GAME-RULES.md](GAME-RULES.md).

Author quests in `js/data/quests.js`. An offer enters the first node, and each node can define an objective, a hint, map markers, and outgoing edges. The host checks edges with the same trigger in order. A guarded success edge can fall through to a recovery edge. Give a choice an `on` ID, a target role, and a label. Write what is said for it in `js/data/dialogues.js`, as a reply that `does` `quest:` and that ID. Without a reply the label is shown. Use `text` for notes and `say` for NPC replies. A `clue` ID records what the party learned. Mark an NPC `vulnerable: true` and give them HP and a status map to let hazards hurt them and emit `site_died`. Set `handoff: true` on a failed node to keep its report objective available. Use `requires` for quest prerequisites and stable IDs for quests and nodes, since saves refer to them.

| Trigger | Target and event data |
|---|---|
| `region_entered` | Region ID. Regions have fine-grid coordinates and a radius in metres. Visits are recorded for the party. |
| `item_collected`, `item_crafted`, `item_equipped` | Item ID. Collection and crafting include the quantity added or made. |
| `skill_cast` | Skill ID. Fires even if the cast misses. |
| `enemy_defeated`, `encounter_alerted`, `encounter_cleared` | Enemy type for a kill and group ID for encounter events. |
| `rested`, `site_died` | Campfire type or quest site role. |
| `container_opened`, `lock_unlocked` | Container type with `entityId` and `site`. Unlocking also includes `method` (`key` or `force`). |
| `item_purchased`, `item_transferred` | Item ID with quantity. A purchase includes `cost` and `merchantId`. A transfer includes `recipientId` and counts what the recipient received. |
| `consumable_used`, `ally_revived` | Item ID for direct use and player class for an ally revived by healing. Both include `recipientId`. |
| `object_destroyed` | Object type with `entityId`, `site`, `x`, `y`, and `damageType`. |
| `surface_reacted` | `oil_ignited`, `poison_ignited`, `water_frozen`, `water_charged`, or `steam_charged`. Quantity counts affected cells. The payload includes `x`, `y`, `element`, and the previous `surface`. |
| `terrain_climbed` | `scaffold` or `ledge`, with landing coordinates and the elevation change `rise`. |
| `player_level_up`, `party_wiped` | Player class with the new `level`, or campaign level ID with the last combat `round`. |

An edge’s `when` array requires every condition. Nest `all`, `any`, or `not` to combine checks.

- `stage: [nodeId, …]` checks which node the quest is at. `none` is a quest that has not begun.
- `flag`, `clue`, `visited`, `alerted`, `cleared`, `siteDead`, `siteOpen`, and `questStatus: [questId, status]` check quest knowledge and progress.
- `phase`, `inCombat`, `partySize`, and `partyDowned` check the time, combat state, and counts of online players.
- `class`, `actorLevel`, `attribute: [name, minimum]`, `hpFraction`, `statusEffect`, and `skillReady` check the acting character.
- `item: [itemId, minimum]`, `equipped: [slot, itemId]`, `weaponCoated`, `freeInventorySlots`, and `recipeKnown` check items, equipment, and party recipes.
- `nearSite: [role, metres]` and `siteContents: [role, itemId, minimum]` check a quest site.
- `questElapsed: 30` checks minutes since acceptance. For older saves, the timer starts at the first load with quest timers available.
- `eventField: ['method', 'key']` checks an event field with strict equality. `minQuantity` checks the quantity supplied by the trigger.

Add custom, side-effect-free checks to a quest definition’s `conditions` object. The callback receives the configured value and `{ state, quest, progress, actor, event }`. A new gameplay trigger can be emitted from the host with `game.questEvent('beacon_lit', 'north_tower', { actor, data: { color: 'blue' } })` and matched by an edge with that name and target.
