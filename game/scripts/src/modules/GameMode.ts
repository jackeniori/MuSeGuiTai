import { initAllPlayers, getAllPlayerStates, syncPlayerState,getPlayerState } from "../state"; 
import { PlayerData,createDefaultPlayerData } from '../player_data';
import { spawnCustomers } from '../customerSpawn';
import { onPlayerOffer,onPlayerRefuse,onEndTrade, onPlayerSell,initTradeEvents  } from './dealHandler';
import { initHeroRegistry } from "../modules/heroRegistry";
import { onRequestHeroRelations } from "./heroRelationHandler"; 
export class GameMode {
    players: {[key: number]: PlayerData};
    constructor() {
        //  注册监听事件
        initTradeEvents()
        CustomGameEventManager.RegisterListener( "test", Test )  
        CustomGameEventManager.RegisterListener('tc_player_offer', (userId, event) => {
            onPlayerOffer({
                PlayerID: event.PlayerID,
                uid: event.uid,
                tier: event.tier,
                sellIndex: event.sellIndex,
                buyAll: event.buyAll === 1,
            });
        });

        CustomGameEventManager.RegisterListener('tc_end_trade', (userId, event) => {
            onEndTrade({
                PlayerID: event.PlayerID,
                uid: event.uid,
            });
        });
        // 【新增】注册拒绝事件
        CustomGameEventManager.RegisterListener('tc_customer_refused', (userId,event) => {
            print(`[暮色柜台] 收到拒绝：uid=${event.uid}`);
            onPlayerRefuse({
                PlayerID: event.PlayerID,
                uid: event.uid,
            });
        });
        CustomGameEventManager.RegisterListener('tc_player_sell', (userId, event) => {
            onPlayerSell({
                PlayerID: event.PlayerID,
                uid: event.uid,
                itemUid: event.itemUid,
            });
        });
        // 注册英雄关系查询
        CustomGameEventManager.RegisterListener('tc_request_hero_relations', (userId, event) => {
            onRequestHeroRelations({
                PlayerID: event.PlayerID,
            });
        });
        CustomGameEventManager.RegisterListener('tc_swap_inventory_item', (userId, event) => {  
            const sourceUid = event.sourceUid;
            const targetUid = event.targetUid;
            if (!sourceUid || !targetUid) return;
            const {  sourcePanelName, sourceIndex,targetPanelName, targetIndex } = parseSwapUids(sourceUid, targetUid);
            const PlayerData = getPlayerState(event.PlayerID);
            const isInventory = (name: string) => name === 'inventory_slot';
            const isTradeSlot = (name: string) => name === 'trade_sell_slot';
            print(`[暮色柜台] 玩家 ${event.PlayerID} ${sourcePanelName}, ${targetPanelName} 请求交换物品：${sourceIndex} <-> ${targetIndex}`);
            if (sourcePanelName == 'inventory_slot' && targetPanelName == 'inventory_slot') {
                PlayerData.inventory.SwapSlots(sourceIndex, targetIndex);
                syncPlayerState(event.PlayerID); 
            }else if (
                (isInventory(sourcePanelName) && isTradeSlot(targetPanelName)) ||
                (isTradeSlot(sourcePanelName) && isInventory(targetPanelName))
            ) {
                // 注意：事件里的 source 是“落点面板”，target 才是“被拖起来的面板”
                const inventoryList = PlayerData.inventory.getItemList();
                const invIndex = sourcePanelName === 'inventory_slot' ? sourceIndex : targetIndex;
                const item = inventoryList[invIndex];

                const droppedToTrade = isTradeSlot(sourcePanelName) && isInventory(targetPanelName);

                if (droppedToTrade && item && item.uid) {
                    if (PlayerData.selectedSellItem.AddItem(item)) {
                        // 关键：移入售卖区后从库存移除，避免交易面板和库存同时显示
                        PlayerData.inventory.RemoveItemByUid(item.uid);
                        print(`[交易] 物品移入售卖区并从库存移除: ${item.defId}`);
                    }
                } else {
                    print(`[交易] 失败：该格没有物品`);
                }

                syncPlayerState(event.PlayerID);
            }

        });


        //CustomGameEventManager.RegisterListener( "master", Master )  
        //监听事件 
        ListenToGameEvent("npc_spawned", keys => this.OnNpcSpawned(keys), undefined);
        //CustomGameEventManager.RegisterListener<{PlayerID: PlayerID;key:string,button:string,pos?:[number, number, number] }>( "Button", Button )  
        //初始化
        // ========== 【修改】延迟初始化，等游戏开始 ==========
        ListenToGameEvent('game_rules_state_change', () => {
            const state = GameRules.State_Get();
            print(`[初始化] 游戏状态变化：state=${state}`);

            if (state === GameState.GAME_IN_PROGRESS) {
                print('[初始化] 游戏开始，初始化玩家状态');
                initHeroRegistry();
                initAllPlayers();

                for (const player of getAllPlayerStates()) {
                    print(`[初始化] 同步玩家 ${player.PlayerID} 状态到 NetTable`);
                    syncPlayerState(player.PlayerID);
                }

                print('[初始化] 玩家状态初始化完成');

                // 【新增】生成第一批顾客
                for (const PlayerData of getAllPlayerStates()) {
                    Timers.CreateTimer(2, () => {
                        print(`[初始化] 为玩家 ${PlayerData.PlayerID} 生成第一批顾客`);
                        spawnCustomers(PlayerData.PlayerID, 3);
                    });
                }
            }
        }, undefined);
    }
    private OnNpcSpawned(keys: NpcSpawnedEvent) {}
}

function Test(this: void,userId: EntityIndex, event: {
    PlayerID: PlayerID;
    value:string
}){
    let PlayerID = event.PlayerID
    let player = PlayerResource.GetPlayer(PlayerID)
    let hero = player.GetAssignedHero()
    let origin = Vector(hero.GetOrigin().x +300,hero.GetOrigin().y,hero.GetOrigin().z)
    const playerdata = getPlayerState(PlayerID);   // 加 import
    if(event.value=='xianshi'){
        CustomGameEventManager.Send_ServerToPlayer<object>( PlayerResource.GetPlayer(PlayerID), "test",{value: 'xianshi'})
    }else if(event.value=='yincang'){
        CustomGameEventManager.Send_ServerToPlayer<object>( PlayerResource.GetPlayer(PlayerID), "test",{value: 'yincang'})
    }else if(event.value=='guke'){
            const playerData = getPlayerState(PlayerID);
    if (!playerData) return;
    
    // 直接拿背包第一格
    const targetSlot = playerData.inventory[0];
        if (targetSlot && targetSlot.item) {
            print('gukekeke')
            playerData.selectedSellItem = targetSlot;
            syncPlayerState(PlayerID);
        }
    }
 
}


function parseSwapUids(sourceUid: string, targetUid: string): {
    sourcePanelName: string;
    sourceIndex: number;
    targetPanelName: string;
    targetIndex: number;
} {
    const parseOne = (uid: string) => {
        // 如果不含横杠（比如 "trade_sell_slot"），直接返回名字和 -1
        if (!uid.includes('-')) {
            return { panelName: uid, index: -1 };
        }
        
        const parts = uid.split('-');
        const lastPart = parts[parts.length - 1];
        const index = parseInt(lastPart, 10);
        const panelName = parts.slice(0, parts.length - 1).join('-');
        
        // 如果解析出来是 NaN，同样返回 -1
        if (isNaN(index)) {
            return { panelName, index: -1 };
        }
        
        return { panelName, index };
    };

    const s = parseOne(sourceUid);
    const t = parseOne(targetUid);
    print(`[暮色柜台] 解析交换 UIDs: sourceUid=${sourceUid} => ${s.panelName}, ${s.index}; targetUid=${targetUid} => ${t.panelName}, ${t.index}`);
    return {
        sourcePanelName: s.panelName,
        sourceIndex: s.index,
        targetPanelName: t.panelName,
        targetIndex: t.index,
    };
}