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
        const inventory = state.inventory.getItemList();
        
        // 👇 所有物品入库（无壳结构修改：直接遍历找 null）
        for (let i = 0; i < customer.bag.length; i++) {
            const item = customer.bag[i];
            let added = false;
            for (let j = 0; j < inventory.length; j++) {
                if (inventory[j] === null) {
                    inventory[j] = item;
                    added = true;
                    break;
                }
            }
            if (!added) {
                inventory.push(item); // 如果满了，直接往后塞
            }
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

        customer.state = 'done';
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

        leaveCustomer(PlayerID, customer);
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
    const inventory = state.inventory.getItemList();
    
    // 👇 入库（无壳结构修改）
    let added = false;
    for (let i = 0; i < inventory.length; i++) {
        if (inventory[i] === null) {
            inventory[i] = item;
            added = true;
            break;
        }
    }
    if (!added) {
        inventory.push(item);
    }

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
        customer.state = 'done';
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
        leaveCustomer(PlayerID, customer);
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
export function onPlayerSell(event: { PlayerID: PlayerID; uid: string; itemUid: string }): void {
    const PlayerID = event.PlayerID;

    const customer = findCustomerByUid(PlayerID, event.uid);
    if (!customer) {
        print(`[出售] 找不到顾客：${event.uid}`);
        return;
    }

    const state = getPlayerState(PlayerID);
    const inventory = state.inventory.getItemList();
    
    // 👇 按 itemUid 找库存物品索引（无壳结构修改）
    let foundIndex = -1;
    for (let i = 0; i < inventory.length; i++) {
        if (inventory[i] && inventory[i].uid === event.itemUid) {
            foundIndex = i;
            break;
        }
    }

    if (foundIndex === -1) {
        CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            reason: '物品已不在库存',
        });
        return;
    }

    const slotItem = inventory[foundIndex] as InventoryItem;

    // 【关键】在清空库存之前，把需要的字段都存下来
    const itemDefId = slotItem.defId;
    const itemCondition = slotItem.condition;
    const baseValue = calculateBaseValue(slotItem);
    const price = Math.floor(baseValue * 0.7);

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

    if (heroState.cash < price) {
        CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
            PlayerID: PlayerID,
            uid: customer.uid,
            accepted: 0,
            reason: `顾客资金不足（还差 ${price - heroState.cash} 银）`,
        });
        return;
    }

    // 扣顾客钱
    const cashBefore = heroState.cash;
    heroState.cash -= price;
    print(`[出售] 顾客 ${customer.defId} 现金：${cashBefore} → ${heroState.cash}`);

    // 👇 物品从库存移除（无壳结构修改：直接设为 null）
    inventory[foundIndex] = null;
    
    // 清空已售出的选中状态（如果有的话）
    state.selectedSellItem = null;

    state.cash += price;
    
    // 好感度 +1
    const factionRel = state.factionRelations[customer.faction];
    if (factionRel) {
        factionRel.favor += 1;
        print(`[好感度] 卖出 派系 ${customer.faction}：${factionRel.favor - 1} → ${factionRel.favor}`);
    }

    const heroRel = getHeroRelation(state, customer.defId);
    heroRel.favor += 1;
    print(`[好感度] 卖出 英雄 ${customer.defId}：${heroRel.favor - 1} → ${heroRel.favor}`);

    // 重新匹配候选（给客户端刷新用）
    const newCandidates: any[] = [];
    for (let i = 0; i < inventory.length; i++) {
        const item = inventory[i];
        if (!item) continue; // 👈 直接判断 null
        const def = getItemDef(item.defId);
        if (!def) continue;
        if (customer.buyInterest.indexOf(def.type) < 0) continue;
        const bv = calculateBaseValue(item);
        const of = Math.floor(bv * 0.7);
        if (of > heroState.cash) continue;
        newCandidates.push({
            uid: item.uid,
            defId: item.defId,
            type: def.type,
            condition: item.condition,
            price: of,
        });
    }
    newCandidates.sort((a, b) => b.price - a.price);
    const topNew = newCandidates.slice(0, 10);

    // 序列化
    const parts: string[] = [];
    for (let i = 0; i < topNew.length; i++) {
        const c = topNew[i];
        parts.push(`{"uid":"${c.uid}","defId":"${c.defId}","type":"${c.type}","condition":${c.condition},"price":${c.price}}`);
    }
    const remainingJson = `[${parts.join(',')}]`;

    syncPlayerState(PlayerID);

    CustomGameEventManager.Send_ServerToAllClients('tc_sell_result', {
        PlayerID: PlayerID,
        uid: customer.uid,
        accepted: 1,
        price: price,
        itemDefId: itemDefId,
        remainingCandidates: remainingJson,
    });

    print(`[出售] 玩家 ${PlayerID} 卖出 ${itemDefId}，价格 ${price}`);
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
        
        // 将找到的物品存入玩家数据（前端 TradePanel 需要 .item 属性，所以这里保留外壳）
        if (targetItem) {
            playerData.selectedSellItem = { item: targetItem, count: 1 } as any;
        } else {
            playerData.selectedSellItem = null;
        }
        
        // 同步数据给客户端（触发 NetTable 更新）
        syncPlayerState(PlayerID); 
    });

    // 2. 监听：玩家移除选中物品 / 关闭面板
    CustomGameEventManager.RegisterListener("tc_clear_sell_item", (userId: EntityIndex, event: any) => {
        const PlayerID = (event.PlayerID !== undefined ? event.PlayerID : userId) as PlayerID;
        const playerData = getPlayerState(PlayerID);
        if (playerData) {
            playerData.selectedSellItem = null;
            syncPlayerState(PlayerID);
        }
    });
}