// game/scripts/src/modules/inventory.ts
import { getItemDefInventoryItem,getItemDef } from "../items";

class Inventory {
    private __Player_iD: PlayerID;   // 玩家ID
    private __slot_count: number;   // 总格子数
    private __valid_slot_min_index: number; // 最小有效格子索引
    private __valid_slot_max_index: number; // 最大有效格子索引
    private __write_lock: boolean;  // 写入锁
    private __itemlist: InventoryItem[]; // 物品列表

    private __nettable_name: string; // NetTable名称


    /**
     * 构造函数
     * @param bagName 玩家ID
     * @param PlayerID 背包拥有者
     * @param slot_count 总格子数
     * @param min_index 最小有效格子索引(可选)
     * @param max_index 最大有效格子索引(可选)
     */
    constructor(bagName: string, PlayerID: PlayerID, slot_count?: number, min_index?: number, max_index?: number) {
        this.__Player_iD = PlayerID;
        this.__nettable_name = 'bagName' + PlayerID;
        this.__slot_count = slot_count || 48; // 默认48格
        this.__valid_slot_min_index = min_index || 0;
        this.__valid_slot_max_index = max_index || slot_count || 48;
        this.__write_lock = false;

        // 初始化物品列表
        this.__itemlist = [];
        for (let i = 0; i < slot_count; i++) {
            this.__itemlist[i] = {
                uid: '',            // 唯一标识
                defId: '',          // 物品模板ID
                type: '',           // 物品类型（武器/防具/消耗品等）
                condition: 0,      // 当前成色 0~1
                price: 0,         // 当前价值
                isIdentified: 0,   // 是否已鉴定
                iconKey: '',        // 图标资源键
            } // -1表示空槽位
        }
        this.__nettable_name = bagName; // NetTable名称
    }



    public  AddItem(newItem: InventoryItem): boolean {
        const itemlist = this.__itemlist
        for (let i = this.__valid_slot_min_index; i < this.__valid_slot_max_index; i++) {
           const slot = itemlist[i];
            if (!slot || !slot.uid || slot.uid === '') {
                itemlist[i] = newItem;
                return true;
            }
        }
        return false; // 背包已满
    }

    /**
     * 交换两个格子的物品（用于拖拽）
     */
    public  SwapSlots(indexA: number, indexB: number): boolean {
        const itemlist = this.__itemlist
        // 越界校验
        if (indexA < 0 || indexA >= this.__slot_count || indexB < 0 || indexB >= this.__slot_count) {
            return false;
        }
        
        // 交换数据
        const temp = itemlist[indexA];
        itemlist[indexA] = itemlist[indexB];
        itemlist[indexB] = temp;
        return true;
    }

    /**
     * 移除物品（根据物品的 uid）
     */
    public  RemoveItemByUid( uid: string): boolean {
        const itemlist = this.__itemlist
        for (let i = this.__valid_slot_min_index; i < this.__valid_slot_max_index; i++) {
            if (itemlist[i] && itemlist[i].uid === uid) {
                itemlist[i] = {
                uid: '',            // 唯一标识
                defId: '',          // 物品模板ID
                type: '',           // 物品类型（武器/防具/消耗品等）
                condition: 0,      // 当前成色 0~1
                price: 0,         // 当前价值
                isIdentified: 0,   // 是否已鉴定
                iconKey: '',        // 图标资源键
                };
                return true;
            }
        }
        return false;
    }

    /**
     * 整理背包（把物品全部挤到前面，空位留在后面）
     */
    public  SortInventory(): void {
        const itemlist = this.__itemlist;
        const validItems: InventoryItem[] = [];

        // 1. 收集所有有物品的格子
        for (let i = this.__valid_slot_min_index; i < this.__valid_slot_max_index; i++) {
            const currentItem = itemlist[i]; 
            if (currentItem !== null  ) {  
                validItems.push(currentItem);
            }
        }

        // 2. 重新填充
        for (let i = this.__valid_slot_min_index; i < this.__valid_slot_max_index; i++) {
            if (i < validItems.length) {
                itemlist[i] = validItems[i];
            } else {
                itemlist[i] = null;
            }
        }
    }

    public getItemList(): InventoryItem[] {
        return this.__itemlist;
    }

    public testdata() {
        // this.AddItem(getItemDefInventoryItem('iron_sword'));
        // this.AddItem(getItemDefInventoryItem('steel_blade'));
        // this.AddItem(getItemDefInventoryItem('leather_vest'));
        // this.AddItem(getItemDefInventoryItem('chainmail'));
        // this.AddItem(getItemDefInventoryItem('copper_ring'));
        // this.AddItem(getItemDefInventoryItem('silver_amulet'));
        // this.AddItem(getItemDefInventoryItem('healing_potion'));
        // this.AddItem(getItemDefInventoryItem('mana_crystal'));
        // this.AddItem(getItemDefInventoryItem('iron_ore'));
        // this.AddItem(getItemDefInventoryItem('phoenix_feather'));
        for (let i = 0; i < 10; i++) {

            this.AddItem(getItemDefInventoryItem(i));
        }
    }
}

export { Inventory };