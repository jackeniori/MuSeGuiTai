// game/scripts/src/modules/dealHandler.ts
import { getPlayerState, syncPlayerState } from "../state";
import { calculateBaseValue } from "../valuation";
import { releaseCounterAndAdvance } from "./queueManager";
import { checkQueueEmpty } from "./dayCycle";
import { getHeroRelation } from "../player_data";
import { getHeroState } from "./heroRegistry";
import { getItemDef } from "../items";

/** 档位配置（multiplier 是相对 accept 的系数） */
interface TierConfig {
    multiplier: number;
    rejectChance: number;
    reputationDelta: number;
}

const TIER_CONFIG: Record<string, TierConfig> = {
    'accept':   { multiplier: 1.0,   rejectChance: 0.0, reputationDelta: 0 },
    'haggle1':  { multiplier: 0.889, rejectChance: 0.3, reputationDelta: -1 },
    'haggle2':  { multiplier: 0.556, rejectChance: 0.7, reputationDelta: -3 },
    'overpay1': { multiplier: 1.333, rejectChance: 0.0, reputationDelta: 2 },
    'overpay2': { multiplier: 1.667, rejectChance: 0.0, reputationDelta: 5 },
};

/** 【新增】基础折扣 */
const BASE_DISCOUNT_SINGLE = 0.9;   // 单件
const BASE_DISCOUNT_ALL = 0.8;      // 全买

function findCustomerByUid(PlayerID: PlayerID, uid: string): CustomerInstance | undefined {
    const state = getPlayerState(PlayerID);
    return state.currentCustomerQueue.find(c => c.uid === uid);
}

/** 手动序列化 bag（服务端 Lua 没有 JSON.stringify） */
function serializeBag(bag: InventoryItem[]): string {
    const parts: string[] = [];
    for (let i = 0; i < bag.length; i++) {
        const item = bag[i];
        const def = getItemDef(item.defId);
        const type = def ? def.type : 'unknown';
        const identified = item.isIdentified ? 'true' : 'false';
        parts.push(`{"uid":"${item.uid}","defId":"${item.defId}","type":"${type}","condition":${item.condition},"isIdentified":${identified}}`);
    }
    return `[${parts.join(',')}]`;
}

/**
 * 处理玩家报价
 * 【新增】buyAll 参数：true 表示全买
 */
export function onPlayerOffer(event: {
    PlayerID: PlayerID;
    uid: string;
    tier: string;
    sellIndex: number;
    buyAll?: boolean;
}): void {
    const PlayerID = event.PlayerID;

    const customer = findCustomerByUid(PlayerID, event.uid);
    if (!customer) {
        print(`[暮色柜台] 找不到顾客：${event.uid}`);
        return;
    }

    const config = TIER_CONFIG[event.tier];
    if (!config) {
        print(`[暮色柜台] 未知档位：${event.tier}`);
        return;
    }

    const isBuyAll = event.buyAll === true;

    // ========== 全买模式 ==========
    if (isBuyAll) {
        if (customer.bag.length === 0) {
            print(`[暮色柜台] bag 已空，无法全买`);
            return;
        }

        // 算总估值
        let totalValue = 0;
        for (let i = 0; i < customer.bag.length; i++) {
            totalValue += calculateBaseValue(customer.bag[i]);
        }

        const price = Math.floor(totalValue * BASE_DISCOUNT_ALL * config.multiplier);

        // 掷骰
        const roll = RandomFloat(0, 1);
        const rejected = roll < config.rejectChance;

        print(`[全买] 档位=${event.tier} 总估值=${totalValue} 出价=${price} 被拒=${rejected}`);

        if (rejected) {
            CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
                PlayerID: PlayerID,
                uid: customer.uid,
                accepted: 0,
                tier: event.tier,
                rejectReason: '价格太低，顾客生气走了',
            });
            customer.state = 'leaving';
            leaveCustomer(PlayerID, customer);
            return;
        }

        // 现金检查
        const state = getPlayerState(PlayerID);
        if (state.cash < price) {
            CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
                PlayerID: PlayerID,
                uid: customer.uid,
                accepted: 0,
                tier: event.tier,
                rejectReason: `现金不足，还差 ${price - state.cash} 银`,
                softReject: 1,
            });
            return;
        }

        state.cash -= price;
        
        // 👇 所有物品入库（无壳结构修改：直接遍历找 null）
        for (let i = 0; i < customer.bag.length; i++) {
            const item = customer.bag[i];
            state.inventory.AddItem(item); 
        }

        // 清空 bag
        customer.bag = [];

        // 好感度
        if (config.reputationDelta !== 0) {
            customer.reputationDelta = config.reputationDelta;
            const factionRel = state.factionRelations[customer.faction];
            factionRel.favor += config.reputationDelta;

            const heroRel = getHeroRelation(state, customer.defId);
            heroRel.favor += config.reputationDelta;
            heroRel.lastSeenDay = state.day;
            heroRel.tradeCount += 1;
            heroRel.totalTradeAmount += price;

            print(`[好感度] 全买 派系 ${customer.faction}：${factionRel.favor - config.reputationDelta} → ${factionRel.favor}`);
        }

        customer.state = 'atCounter';
        syncPlayerState(PlayerID);

        CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 1,
            finalPrice: price,
            tier: event.tier,
            reputationDelta: config.reputationDelta,
            remainingBag: '[]',
            allDone: 1,
        });

        //leaveCustomer(PlayerID, customer);
        return;
    }

    // ========== 单件模式 ==========
    const item = customer.bag[event.sellIndex];
    if (!item) {
        print(`[暮色柜台] 无效 sellIndex：${event.sellIndex}`);
        return;
    }
    const itemDefId = item.defId;
    const baseValue = calculateBaseValue(item);
    const price = Math.floor(baseValue * BASE_DISCOUNT_SINGLE * config.multiplier);

    const roll = RandomFloat(0, 1);
    const rejected = roll < config.rejectChance;

    print(`[报价] 档位=${event.tier} sellIndex=${event.sellIndex} 估值=${baseValue} 出价=${price} 被拒=${rejected}`);

    if (rejected) {
        CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            tier: event.tier,
            rejectReason: '价格太低，顾客生气走了',
        });
        customer.state = 'leaving';
        leaveCustomer(PlayerID, customer);
        return;
    }

    const state = getPlayerState(PlayerID);

    if (state.cash < price) {
        CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            tier: event.tier,
            rejectReason: `现金不足，还差 ${price - state.cash} 银`,
            softReject: 1,
        });
        return;
    }

    state.cash -= price;
    state.inventory.AddItem(item);

    // 从 bag 移除
    customer.bag.splice(event.sellIndex, 1);

    // 好感度
    if (config.reputationDelta !== 0) {
        customer.reputationDelta = config.reputationDelta;
        const factionRel = state.factionRelations[customer.faction];
        factionRel.favor += config.reputationDelta;

        const heroRel = getHeroRelation(state, customer.defId);
        heroRel.favor += config.reputationDelta;
        heroRel.lastSeenDay = state.day;
        heroRel.tradeCount += 1;
        heroRel.totalTradeAmount += price;

        print(`[好感度] 派系 ${customer.faction}：${factionRel.favor - config.reputationDelta} → ${factionRel.favor}`);
    }

    syncPlayerState(PlayerID);

    const allDone = customer.bag.length === 0;

    if (allDone) {
        customer.state = 'atCounter'; 

        CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 1,
            finalPrice: price,
            tier: event.tier,
            reputationDelta: config.reputationDelta,
            sellIndex: event.sellIndex,
            remainingBag: '[]',
            allDone: 1,
        });
        
        syncPlayerState(PlayerID);
    } else {
        CustomGameEventManager.Send_ServerToAllClients('tc_deal_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 1,
            finalPrice: price,
            tier: event.tier,
            reputationDelta: config.reputationDelta,
            sellIndex: event.sellIndex,
            remainingBag: serializeBag(customer.bag),
            allDone: 0,
        });
    }
}

/** 拒绝顾客 */
export function onPlayerRefuse(event: { PlayerID: PlayerID; uid: string }): void {
    const PlayerID = event.PlayerID;
    const customer = findCustomerByUid(PlayerID, event.uid);
    if (!customer) return;

    CustomGameEventManager.Send_ServerToAllClients('tc_customer_left', {
        PlayerID: PlayerID,
        uid: customer.uid,
    });

    leaveCustomer(PlayerID, customer);
}

/** 结束交易 */
export function onEndTrade(event: { PlayerID: PlayerID; uid: string }): void {
    const PlayerID = event.PlayerID;
    const customer = findCustomerByUid(PlayerID, event.uid);
    if (!customer) return;

    CustomGameEventManager.Send_ServerToAllClients('tc_customer_left', {
        PlayerID: PlayerID,
        uid: customer.uid,
    });

    leaveCustomer(PlayerID, customer);
}

/**
 * 玩家卖东西给顾客（按 itemUid）
 */
export function onPlayerSell(event: { PlayerID: PlayerID; uid: string; itemUid?: string }): void {
    const PlayerID = event.PlayerID;

    const customer = findCustomerByUid(PlayerID, event.uid);
    if (!customer) {
        print(`[出售] 找不到顾客：${event.uid}`);
        return;
    }

    const state = getPlayerState(PlayerID);

    // 检查顾客资金
    const heroState = getHeroState(customer.defId);
    if (!heroState) {
        CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            reason: '顾客数据丢失',
        });
        return;
    }

    // 拖进售卖区时物品已经从库存移出，这里只能从售卖区取
    const allItems = state.selectedSellItem.GetItems();
    const sellItems = event.itemUid
        ? allItems.filter(it => it.uid === event.itemUid)
        : allItems.slice();

    if (sellItems.length === 0) {
        CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            reason: '售卖区为空',
        });
        return;
    }

    // 先算总价，避免卖到一半钱不够
    let totalPrice = 0;
    let soldDefIds = '';
    for (let i = 0; i < sellItems.length; i++) {
        totalPrice += Math.floor(calculateBaseValue(sellItems[i]) * 0.7);
        soldDefIds += (i > 0 ? ',' : '') + sellItems[i].defId;
    }

    if (heroState.cash < totalPrice) {
        CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            reason: `顾客资金不足（还差 ${totalPrice - heroState.cash} 银）`,
        });
        return;
    }

    // 扣顾客钱、加玩家钱
    const cashBefore = heroState.cash;
    heroState.cash -= totalPrice;
    state.cash += totalPrice;
    print(`[出售] 顾客 ${customer.defId} 现金：${cashBefore} → ${heroState.cash}`);

    // 从售卖区移除
    for (let i = 0; i < sellItems.length; i++) {
        state.selectedSellItem.RemoveItemByUid(sellItems[i].uid);
    }

    // 好感度：每件 +1
    const factionRel = state.factionRelations[customer.faction];
    if (factionRel) {
        factionRel.favor += sellItems.length;
        print(`[好感度] 卖出 派系 ${customer.faction}：+${sellItems.length}`);
    }

    const heroRel = getHeroRelation(state, customer.defId);
    heroRel.favor += sellItems.length;
    heroRel.lastSeenDay = state.day;
    heroRel.tradeCount += 1;
    heroRel.totalTradeAmount += totalPrice;
    print(`[好感度] 卖出 英雄 ${customer.defId}：+${sellItems.length}`);

    syncPlayerState(PlayerID);

    CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
        PlayerID: PlayerID,
        uid: customer.uid,
        accepted: 1,
        price: totalPrice,
        itemDefId: soldDefIds,
        //soldCount: sellItems.length,
    });

    print(`[出售] 玩家 ${PlayerID} 卖出 ${sellItems.length} 件，总价 ${totalPrice}`);
}


/** 让顾客离开 */
function leaveCustomer(PlayerID: PlayerID, customer: CustomerInstance): void {
    customer.state = 'leaving';
    releaseCounterAndAdvance(PlayerID, customer.uid);

    const handle = EntIndexToHScript(customer.entityIndex) as CBaseEntity | undefined;
    if (handle && handle.IsBaseNPC()) {
        const npc: CDOTA_BaseNPC = handle;
        const spawnEnt = Entities.FindByName(null, 'tc_spawn_point');
        if (spawnEnt) {
            npc.MoveToPosition(spawnEnt.GetAbsOrigin());
        }
        Timers.CreateTimer(3, () => {
            if (npc) npc.RemoveSelf();

            const state = getPlayerState(PlayerID);
            const idx = state.currentCustomerQueue.findIndex(c => c.uid === customer.uid);
            if (idx >= 0) {
                state.currentCustomerQueue.splice(idx, 1);
            }
            checkQueueEmpty(PlayerID);
        });
    }
}

export function initTradeEvents(): void {
    
    // 1. 监听：玩家拖拽物品到交易面板
    CustomGameEventManager.RegisterListener("tc_select_sell_item", (userId: EntityIndex, event: any) => {
        const itemUid = event.itemUid as string;
        // 兼容处理 PlayerID 来源
        const PlayerID = (event.PlayerID !== undefined ? event.PlayerID : userId) as PlayerID;
        const playerData = getPlayerState(PlayerID); 
        
        if (!playerData) return;

        // 在玩家的库存中寻找这个 uid 的物品
        let targetItem: InventoryItem | null = null;
        const inventory = playerData.inventory.getItemList();
        for (let i = 0; i < inventory.length; i++) {
            const item = inventory[i];
            if (item && item.uid === itemUid) {
                targetItem = item;
                break;
            }
        }
        
        // 将找到的物品移入售卖区（并保持与拖拽入口一致：从库存移除）
        if (targetItem) {
            if (playerData.selectedSellItem.AddItem(targetItem)) {
                playerData.inventory.RemoveItemByUid(targetItem.uid);
            }
        }
        
        // 同步数据给客户端（触发 NetTable 更新）
        syncPlayerState(PlayerID); 
    });

    // 2. 监听：玩家移除选中物品 / 关闭面板
    CustomGameEventManager.RegisterListener("tc_clear_sell_item", (userId: EntityIndex, event: any) => {
        const PlayerID = (event.PlayerID !== undefined ? event.PlayerID : userId) as PlayerID;
        const playerData = getPlayerState(PlayerID);
        if (playerData) {
            // 售卖区的物品要放回库存，否则关闭面板后物品就丢了
            const bag = playerData.selectedSellItem.GetItems();
            for (let i = 0; i < bag.length; i++) {
                playerData.inventory.AddItem(bag[i]);
            }
            playerData.selectedSellItem.ClearAll();
            syncPlayerState(PlayerID);
        }
    });

    // 3. 监听：玩家单击售卖区中的单件物品，将其放回库存
    CustomGameEventManager.RegisterListener("tc_remove_sell_item", (userId: EntityIndex, event: any) => {
        const itemUid = event.itemUid as string;
        const PlayerID = (event.PlayerID !== undefined ? event.PlayerID : userId) as PlayerID;
        const playerData = getPlayerState(PlayerID);
        if (!playerData || !itemUid) return;

        // 从售卖区找到该物品
        const bag = playerData.selectedSellItem.GetItems();
        let targetItem: InventoryItem | null = null;
        for (let i = 0; i < bag.length; i++) {
            if (bag[i] && bag[i].uid === itemUid) {
                targetItem = bag[i];
                break;
            }
        }
        if (!targetItem) {
            print(`[交易] 单击放回失败：售卖区找不到 uid=${itemUid}`);
            return;
        }

        // 放回库存（AddItem 内部用 uid === '' 判断空槽）；只有成功放回才从售卖区移除，避免物品丢失
        if (playerData.inventory.AddItem(targetItem)) {
            playerData.selectedSellItem.RemoveItemByUid(targetItem.uid);
            print(`[交易] 单击物品 ${targetItem.defId} 已放回库存`);
        } else {
            print(`[交易] 放回库存失败：库存已满，物品 ${targetItem.defId} 仍留在售卖区`);
        }
        syncPlayerState(PlayerID);
    });
}