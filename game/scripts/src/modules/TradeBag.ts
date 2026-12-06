// game/scripts/src/modules/tradeBag.ts

class TradeBag {
    private __items: InventoryItem[]; // 售卖区物品列表

    constructor() {
        this.__items = [];
    }

    /**
     * 添加物品到售卖区（自动去重）
     * @returns 是否添加成功
     */
    public AddItem(item: InventoryItem): boolean {
        if (!item || !item.uid) return false;
        
        // 防止同一个物品被拖入两次
        const exists = this.__items.some(i => i.uid === item.uid);
        if (exists) return false;

        this.__items.push(item);
        return true;
    }

    /**
     * 根据 UID 移除物品（比如玩家点击面板上的“移除”按钮）
     * @returns 是否移除成功
     */
    public RemoveItemByUid(uid: string): boolean {
        const initialLen = this.__items.length;
        this.__items = this.__items.filter(i => i.uid !== uid);
        return this.__items.length < initialLen;
    }

    /**
     * 清空售卖区所有物品
     */
    public ClearAll(): void {
        this.__items = [];
    }

    /**
     * 获取当前售卖区的所有物品
     */
    public GetItems(): InventoryItem[] {
        return this.__items;
    }

    /**
     * 获取售卖区物品总数
     */
    public GetCount(): number {
        return this.__items.length;
    }

    /**
     * 计算售卖区所有物品的预估总价
     * @param multiplier 折扣系数（如 0.9折）
     */
    public GetTotalPrice(multiplier: number = 1.0): number {
        if (this.__items.length === 0) return 0;
        let total = 0;
        for (let i = 0; i < this.__items.length; i++) {
            total += this.__items[i].price;
        }
        return Math.max(1, Math.floor(total * multiplier));
    }
}

export { TradeBag };