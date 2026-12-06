// game/scripts/src/modules/customerAI.ts
import { getPlayerState ,syncPlayerState} from "./state";
import { tryServeNextCustomer } from "./modules/queueManager";
import { calculateBaseValue } from "./valuation";
import { getItemDef } from "./items";
import { getHeroState } from "./modules/heroRegistry";

/** 计算两点二维距离 */
function dist2D(a: Vector, b: Vector): number {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
}

// 序列化候选列表
function serializeCandidates(candidates: any[]): string {
    const parts: string[] = [];
    for (let i = 0; i < candidates.length; i++) {
        const c = candidates[i];
        parts.push(`{"uid":"${c.uid}","defId":"${c.defId}","type":"${c.type}","condition":${c.condition},"price":${c.price}}`);
    }
    return `[${parts.join(',')}]`;
}

export function startCustomerAI(customer: CustomerInstance): void {
    Timers.CreateTimer((): number | undefined => {
        // 已离开或已完成，停止定时器
        if (customer.state === 'leaving' || customer.state === 'done') return;

        // 取实体句柄
        const handle = EntIndexToHScript(customer.entityIndex) as CBaseEntity | undefined;
        if (!handle || !handle.IsBaseNPC()) {
            return 0.25;   // 实体无效时继续重试，不是 -1
        }
        const npc: CDOTA_BaseNPC = handle;
        const origin: Vector = npc.GetOrigin();

        switch (customer.state) {
        case 'walking': {
            const counterEnt = Entities.FindByName(null, 'tc_counter_point');
            if (counterEnt) {
                const counterPos = counterEnt.GetAbsOrigin();
                if (dist2D(origin, counterPos) < 64) {
                    customer.state = 'atCounter';

                    const item = customer.bag[0];
                    let customerOffer = 0;
                    if (item) {
                        const baseValue = calculateBaseValue(item);
                        customerOffer = Math.floor(baseValue * 0.9);
                    }
                    customer.offerPrice = customerOffer;
                    customer.activeSellIndex = 0;

                    const buyInterestStr = customer.buyInterest[0] ?? '';
                    const bagJson = customer.bag; // customer.bag 本身就是 InventoryItem[]

                    // 读顾客资金
                    const heroState = getHeroState(customer.defId);
                    const customerCash = heroState ? heroState.cash : 0;

                    // 收集所有候选（👈 修改了遍历方式，去除 .item）
                    const state = getPlayerState(customer.PlayerID);
                    const candidates: any[] = [];
                    const inventory = state.inventory.getItemList();
                    for (let i = 0; i < inventory.length; i++) {
                        const slotItem = inventory[i]; // 👈 现在直接就是物品对象
                        if (!slotItem) continue;       // 👈 直接判断 null
                        
                        const def = getItemDef(slotItem.defId);
                        if (!def) continue;
                        if (customer.buyInterest.indexOf(def.type) < 0) continue;

                        const baseValue = calculateBaseValue(slotItem);
                        const offer = Math.floor(baseValue * 0.7);
                        if (offer > customerCash) continue;

                        candidates.push({
                            uid: slotItem.uid,
                            defId: slotItem.defId,
                            type: def.type,
                            condition: slotItem.condition,
                            price: offer,
                        });
                    }

                    // 按价格从高到低排序，取前 10
                    candidates.sort((a, b) => b.price - a.price);
                    const topCandidates = candidates.slice(0, 10);

                    const candidatesJson = serializeCandidates(topCandidates);

                    print(`[购买匹配] 玩家 ${customer.PlayerID} 候选 ${topCandidates.length} 件`);

                    CustomGameEventManager.Send_ServerToAllClients('tc_customer_arrived', {
                        PlayerID: customer.PlayerID,
                        uid: customer.uid,
                        defId: customer.defId,
                        itemDefId: item?.defId ?? '',
                        condition: item?.condition ?? 0,
                        isIdentified: item?.isIdentified ? 1 : 0,
                        buyInterest: buyInterestStr,
                        offerPrice: customerOffer,
                        bagList: bagJson,
                        buyCandidates: candidatesJson,   
                        customerCash: customerCash,
                    });
                    syncPlayerState(customer.PlayerID); 
                    break;
                }
            }

                // 2. 判断是否到达等待区
                const waitEnt = Entities.FindByName(null, 'tc_wait_point');
                if (waitEnt) {
                    const waitPos = waitEnt.GetAbsOrigin();
                    if (dist2D(origin, waitPos) < 100) {
                        if (!customer.hasTriedQueue) {
                            customer.hasTriedQueue = true;
                            print(`[暮色柜台] 顾客 ${customer.uid} 到达等待区，尝试推进队列`);
                            tryServeNextCustomer(customer.PlayerID);   
                        }
                    }
                }
                break;
            }

            case 'atCounter':
                break;

            case 'negotiating':
                break;

            default:
                break;
        }

        return 0.25;
    });
}

/**
 * 玩家响应（成交/拒绝）
 */
export function onPlayerRespond(
    PlayerID: PlayerID,
    customerUid: string,
    accepted: boolean
): void {
    const state = getPlayerState(PlayerID);   
    const cust = state.currentCustomerQueue.find(c => c.uid === customerUid);
    if (!cust) return;

    if (accepted) {
        cust.state = 'done';
    } else {
        cust.state = 'leaving';
        const handle = EntIndexToHScript(cust.entityIndex) as CBaseEntity | undefined;
        if (handle && handle.IsBaseNPC()) {
            const npc: CDOTA_BaseNPC = handle;
            npc.MoveToPosition(Vector(-200, 0, 128));
        }
    }
}