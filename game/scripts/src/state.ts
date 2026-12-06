// game/scripts/src/modules/state.ts
import { PlayerData, createDefaultPlayerData } from "./player_data";
import { calculateBaseValue } from "./valuation";
import { getItemDef } from "./items";
import { getHeroState } from "./modules/heroRegistry";
/** 所有玩家的状态字典 */
const playerStates: Record<number, PlayerData> = {};


/** 手动序列化 bag */
function serializeBag(bag: any[]): string {
    if (!bag || bag.length === 0) return "[]";
    
    const parts: string[] = [];
    for (let i = 0; i < bag.length; i++) {
        const item = bag[i];
        const def = getItemDef(item.defId);
        const type = def ? def.type : 'unknown';
        const iconKey = def ? def.iconKey : 'item_unknown';
        const identified = item.isIdentified ? 'true' : 'false';
        
        // 注意：如果这里计算价格报错，可以先不传 price，让客户端算。
        // 但如果客户端需要 price，可以像下面这样写（前提是 valuation.ts 不会导致循环依赖）：
        // const price = calculateBaseValue(item); 
        
        parts.push(`{"uid":"${item.uid}","defId":"${item.defId}","iconKey":"${iconKey}","type":"${type}","condition":${item.condition},"isIdentified":${identified}}`);
    }
    return `[${parts.join(',')}]`;
}
/** 初始化所有已连接玩家 */
export function initAllPlayers(): void {
    const count: number = PlayerResource.GetPlayerCount();
    print(`[初始化] 玩家总数=${count}`);   // 【加日志】

    for (let i = 0 as PlayerID; i < count; i++) {
        const valid = PlayerResource.IsValidPlayerID(i);
        print(`[初始化] 槽位 ${i} 有效=${valid}`);   // 【加日志】
        if (valid) {
            playerStates[i] = createDefaultPlayerData(i);
            playerStates[i].inventory.testdata();
        }
    }
    print(`[暮色柜台] 初始化了 ${Object.keys(playerStates).length} 个玩家`);
}

/** 取某个玩家的状态（不存在则创建） */
export function getPlayerState(playerID: PlayerID): PlayerData {
    if (!playerStates[playerID]) {
        playerStates[playerID] = createDefaultPlayerData(playerID);
    }
    return playerStates[playerID];
}

/** 删除玩家状态 */
export function removePlayerState(playerID: number): void {
    delete playerStates[playerID];
}

/** 遍历所有玩家 */
export function getAllPlayerStates(): PlayerData[] {
    return Object.values(playerStates);
}

/** 把玩家关键状态同步到 NetTable，客户端用来显示金币和日期 */
export function syncPlayerState(playerID: PlayerID): void {
    const state = getPlayerState(playerID);
    
    // 获取当前正在柜台前（atCounter）的顾客
    const currentCustomer = state.currentCustomerQueue.find(c => c.state === 'atCounter');
        print(`[同步NetTable] 玩家${playerID} 队列长度=${state.currentCustomerQueue.length}, 找到的顾客=${currentCustomer ? currentCustomer.uid : 'null'}`);
    let customerDataStr = 'null';
    if (currentCustomer) {
        // 将顾客数据序列化（复用你之前的序列化逻辑）
        const bagList = serializeBag(currentCustomer.bag);
        customerDataStr = `{"uid":"${currentCustomer.uid}","defId":"${currentCustomer.defId}","buyInterest":"${(currentCustomer.buyInterest[0] || '').trim()}","customerCash":${getHeroState(currentCustomer.defId)?.cash || 0},"bagList":${bagList}}`;
    }

    CustomNetTables.SetTableValue('tc_player', `player_${playerID}`, {
        currentCustomer: customerDataStr,
        day: state.day,
        phase: state.phase,
        cash: state.cash,
        rent: state.rent,
        factionRelations: state.factionRelations,    
        heroRelations: state.heroRelations,       
        inventory: state.inventory.getItemList(),  
        selectedSellItem: state.selectedSellItem.GetItems(), 
    });
}

export function setPlayerState(playerID: number, data: PlayerData): void {
    playerStates[playerID] = data;
}