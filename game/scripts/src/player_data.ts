
// game/scripts/src/player_data.ts
import { Faction, ALL_FACTIONS } from "./modules/factions";
import { Inventory } from "./modules/inventory";
import { TradeBag } from "./modules/TradeBag";
/** 【玩家私有】玩家和某个英雄的关系 */
export interface HeroRelation {
    favor: number;
    unlocked: boolean;
    tags: string[];
    lastSeenDay: number;
    tradeCount: number;
    totalTradeAmount: number;
}

/** 【玩家私有】玩家和某个派系的关系 */
export interface FactionRelation {
    favor: number;
    level: number;
    unlocked: boolean;
}

export interface PlayerData {
    PlayerID: PlayerID;
    day: number;
    phase: 'morning' | 'afternoon' | 'evening' | 'night' | 'deepNight';
    cash: number;
    rent: number;
    selectedSellItem?: TradeBag;
    factionRelations: Record<Faction, FactionRelation>;
    heroRelations: Record<string, HeroRelation>;

    inventory: Inventory;
    displayCase: (InventoryItem | null)[];
    employees: Employee[];
    currentCustomerQueue: CustomerInstance[];
    events: any[];
    counterOccupiedBy: string;
    todaySpawned: boolean;
    dayEnded: boolean;
}



function createEmptyDisplayCase(size: number): (InventoryItem | null)[] {
    const slots: (InventoryItem | null)[] = [];
    for (let i = 0; i < size; i++) slots.push(null);
    return slots;
}

function createDefaultFactionRelations(): Record<Faction, FactionRelation> {
    return {
        'strength':     { favor: 0, level: 0, unlocked: false },
        'intelligence': { favor: 0, level: 0, unlocked: false },
        'agility':      { favor: 0, level: 0, unlocked: false },
        'universal':    { favor: 0, level: 0, unlocked: false },
    };
}

export function createDefaultPlayerData(playerID: PlayerID): PlayerData {
//const inventory = testdata(); 

    return {
        PlayerID: playerID,
        day: 1,
        phase: 'morning',
        cash: 50000,
        rent: 10,
        factionRelations: createDefaultFactionRelations(),
        heroRelations: {},
        inventory: new Inventory('player_inventory', playerID, 48),
        displayCase: createEmptyDisplayCase(6),
        employees: [],
        currentCustomerQueue: [],
        events: [],
        counterOccupiedBy: '',
        todaySpawned: false,
        dayEnded: false,
        selectedSellItem: new TradeBag(),
    };
}

/** 获取或创建英雄关系 */
export function getHeroRelation(state: PlayerData, heroName: string): HeroRelation {
    if (!state.heroRelations[heroName]) {
        state.heroRelations[heroName] = {
            favor: 0,
            unlocked: false,
            tags: [],
            lastSeenDay: state.day,
            tradeCount: 0,
            totalTradeAmount: 0,
        };
    }
    return state.heroRelations[heroName];
}

