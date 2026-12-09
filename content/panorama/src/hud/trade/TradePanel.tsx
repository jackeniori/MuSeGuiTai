// content/panorama/src/hud/trade/TradePanel.tsx
import React, { useState, useEffect, useMemo, useCallback,useRef } from 'react';
import { CustomerArrivedData, OfferTier, BagItem } from './types';
import { TierButtons } from './components/TierButtons';
import { BagList } from './components/BagList';
import { DraggableSlot } from '../../utils/draggable_window/draggable_slot';

interface TradePanelProps {
    visible: boolean;
    customer: CustomerArrivedData | null;
    selectedInventoryItem: any; // 👈 兼容传入的数组、字典或字符串
    onClose: () => void;
}

export function TradePanel({ visible, customer, selectedInventoryItem, onClose }: TradePanelProps): React.ReactElement | null {
    const [selectedIndex, setSelectedIndex] = useState<number>(0);
    const [buyAllMode, setBuyAllMode] = useState<boolean>(false);
    const [resultText, setResultText] = useState<string>('');
    const [isDragOver, setIsDragOver] = useState<boolean>(false);

    // ================== 1. 万能解包（防崩核心） ==================
    // 无论传入的是 数组 / 字典 / 字符串，一律转为干净的 InventoryItem[]
    const safeSelectedItems: InventoryItem[] = useMemo(() => {
        if (!selectedInventoryItem) return [];
        
        let parsed: any = selectedInventoryItem;
        // 兼容字符串
        if (typeof parsed === 'string') {
            try { parsed = JSON.parse(parsed); } catch (e) { return []; }
        }
        // 兼容数组
        if (Array.isArray(parsed)) {
            return parsed.filter((i: any) => i && i.uid); 
        }
        // 兼容字典
        if (typeof parsed === 'object') {
            const arr: InventoryItem[] = [];
            for (const key in parsed) {
                const item = parsed[key];
                if (item && item.uid) arr.push(item);
            }
            return arr;
        }
        return [];
    }, [selectedInventoryItem]);

    // 解析顾客带来的 bag
    const bag: BagItem[] = useMemo((): BagItem[] => {
        if (!customer || !customer.bagList) return [];
        try {
            const parsed = typeof customer.bagList === 'string' 
                ? JSON.parse(customer.bagList) 
                : customer.bagList;
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            $.Msg('[TradePanel] 解析 bagList 失败:', e);
            return [];
        }
    }, [customer?.bagList]);

    // ================== 2. 监听事件 ==================
    useEffect(() => {
        const handler = (data: any): void => {
            try {
                if (data.accepted) {
                    setResultText(`成交！价格 ${String(data.finalPrice ?? 0)} 银`);
                    setSelectedIndex(0);
                } else {
                    setResultText(String(data.rejectReason || '顾客拒绝'));
                }
            } catch (e) {
                $.Msg('[交易] tc_deal_result 处理失败：', e);
            }
        };
        const subId = GameEvents.Subscribe('tc_deal_result', handler);
        return () => GameEvents.Unsubscribe(subId);
    }, []);

    useEffect(() => {
        const handler = (data: any): void => {
            if (data.accepted === 1) {
                setResultText(`卖出成功！${String(data.itemDefId || '物品')} 卖了 ${String(data.price ?? 0)} 银`);
            } else {
                setResultText(`卖出失败：${String(data.reason || '未知原因')}`);
            }
        };
        const subId = GameEvents.Subscribe('tc_sell_result', handler);
        return () => GameEvents.Unsubscribe(subId);
    }, []);

    useEffect(() => {
        setSelectedIndex(0);
        setResultText('');
        setBuyAllMode(false);
        setIsDragOver(false);
    }, [customer?.uid]);

    // ================== 3. 操作函数 ==================
    const handleRemoveItem = useCallback((uid: string) => {
        (GameEvents.SendCustomGameEventToServer as any)('tc_remove_sell_item', {
            PlayerID: Game.GetLocalPlayerID(),
            itemUid: uid,
        });
    }, []);

    const handleClearAll = useCallback((): void => {
        (GameEvents.SendCustomGameEventToServer as any)('tc_clear_sell_item', {
            PlayerID: Game.GetLocalPlayerID()
        });
    }, []);

    const handleSell = (): void => {
        if (!customer) return;
        if (safeSelectedItems.length === 0) {
            setResultText('售卖区为空，请拖入物品');
            return;
        }
        (GameEvents.SendCustomGameEventToServer as any)('tc_player_sell', {
            PlayerID: Game.GetLocalPlayerID(),
            uid: customer.uid,
        });
    };

    const handleClosePanel = (): void => {
        handleClearAll();
        onClose();
    };

    // ================== 4. 渲染 ==================
    if (!visible) return null;

    if (!customer) {
        return (
            <Panel style={{
                width: '400px', height: '460px', backgroundColor: '#1a1a1a',
                border: '2px solid #555', flowChildren: 'down',
                horizontalAlign: 'center', verticalAlign: 'center', padding: '16px',
            }}>
                <Label text="等待顾客上门..." style={{ color: '#888888', fontSize: '20px', marginTop: '150px' }} hittest={false} />
                <Button onactivate={handleClosePanel} style={{ marginTop: '20px' }}>
                    <Label text="关闭窗口" hittest={false} />
                </Button>
            </Panel>
        );
    }

    const selectedItem: BagItem | undefined = bag[selectedIndex];

    const totalBuyPrice: number = bag.reduce((sum: number, i: BagItem | undefined) => {
        return sum + (Number(i?.price) || 0);
    }, 0);

    const onSwap = (PlayerID: PlayerID, sourceData: string, targetData: string) => {
        (GameEvents.SendCustomGameEventToServer as any)('tc_swap_inventory_item', {
            PlayerID: PlayerID,
            sourceUid: sourceData,
            targetUid: targetData,
        });
    };

    function totalSellPrice(safeSelectedItems: InventoryItem[]): number { 
        // 👇 新增：计算售卖区所有物品的预估总价
        if (safeSelectedItems.length === 0) return 0;
        let sum = 0;
        for (const item of safeSelectedItems) {
            sum += Number(item.price) || 0;
        }
        return sum;
     }

    const isOverBudget: boolean = totalSellPrice(safeSelectedItems) > (Number(customer?.customerCash) || 0);
    return (
        <Panel style={{
            width: '400px', height: '800px', backgroundColor: '#1a1a1a',
            border: '2px solid #FFD700', flowChildren: 'down',
            horizontalAlign: 'center', verticalAlign: 'center', padding: '16px',
        }}>
            {/* 👇 所有 Label 的 text 都严格 String() 转换 */}
            <Label text={`顾客：${String(customer.defId || '未知')}`} style={{ color: '#FFD700', fontSize: '20px' }} hittest={false} />
            <Label text={`想买：${String(customer.buyInterest || '无')}`} style={{ color: '#AAAAAA' }} hittest={false} />
            <Label text={`顾客资金：${String(customer.customerCash ?? 0)} 银`} style={{ color: '#4CAF50' }} hittest={false} />

            <BagList
                bag={bag}
                selectedIndex={selectedIndex}
                buyAllMode={buyAllMode}
                onSelect={(idx: number) => {
                    // 单击某件物品时切回单件模式并高亮
                    setBuyAllMode(false);
                    setSelectedIndex(idx);
                }}
                onToggleAll={() => setBuyAllMode((prev: boolean) => !prev)}
            />

            {/* 👇 售卖区 UI */}
            <DraggableSlot
                id="trade_sell_slot"
                //itemData={null}
                disabled={true}
                onSwap={onSwap}
                Tooltip={GameUI.global.CustomTooltip}
                style={{
                    width: '360px', 
                    height: '150px', 
                    marginTop: '8px', 
                    backgroundColor: safeSelectedItems.length > 0 ? '#1a3a1a' : '#0a0a0a',
                    border: safeSelectedItems.length > 0 ? '2px solid #4CAF50' : '2px dashed #555',
                    padding: '8px', 
                    horizontalAlign: 'center'
                }}
            >
                {safeSelectedItems.length > 0 ? (
                    <Panel style={{ width: '100%', height: '100%', flowChildren: 'down' }}>
                        <Label 
                            text={`准备卖出（共 ${String(safeSelectedItems.length)} 件，合计 ${String(totalSellPrice(safeSelectedItems))} 银）`} 
                            style={{ color: '#4CAF50', fontSize: '14px', marginBottom: '4px' }} 
                            hittest={false} 
                        />
                        {/* 👇 超支时额外提示 */}
                        {isOverBudget ? (
                            <Label 
                                text={`⚠ 顾客只有 ${String(Number(customer?.customerCash) || 0)} 银`} 
                                style={{ 
                                    color: '#FF4444', 
                                    fontSize: '12px', 
                                    marginBottom: '4px',
                                    horizontalAlign: 'center',
                                }} 
                                hittest={false} 
                            />
                        ) : null}
                        {/* 多件列表渲染 */}
                        <Panel style={{ width: '100%', height: '50%', flowChildren: 'right' }}>
                            {safeSelectedItems.map((item, idx) => (
                                        <InventorySlot
                                            item={item} key={item.uid || `empty-${idx}`}
                                            onRemove={handleRemoveItem}
                                        />
                            ))}
                        </Panel>
                        {/* 底部操作按钮 */}
                        <Panel style={{ flowChildren: 'right', marginTop: '6px' }}>
                            <Button onactivate={handleSell} style={{ marginRight: '8px' }}>
                                <Label text="全部卖给他" hittest={false} />
                            </Button>
                            <Button onactivate={handleClearAll}>
                                <Label text="清空" hittest={false} />
                            </Button>
                        </Panel>
                    </Panel>
                ) : (
                    <Label 
                        text="将库存物品拖拽至此处出售" 
                        style={{ color: '#888888', fontSize: '14px', marginTop: '30px' }} 
                        hittest={false} 
                    />
                )}
            </DraggableSlot>

            {/* 结果文字 */}
            {Boolean(resultText) ? (
                <Label 
                    text={String(resultText)} 
                    style={{ color: '#FFD700', marginTop: '8px' }} 
                    hittest={false} 
                />
            ) : null}

            {/* 模式切换 */}
            <Panel style={{
                width: '360px', marginTop: '8px', backgroundColor: '#0a0a0a',
                border: '1px solid #555', padding: '8px',
            }}>
                <Label
                    text={
                        buyAllMode
                            ? `全买模式：${String(bag.length)} 件，总价约 ${String(Math.floor(totalBuyPrice * 0.8))} 银（0.8折）`
                            : selectedItem
                                ? `选中：${String(selectedItem.defId || '未知')}（成色 ${String(Math.round((Number(selectedItem.condition) || 0) * 100))}%）  约 ${String(Math.floor((Number(selectedItem.price) || 0) * 0.9))} 银（0.9折）`
                                : '请选择一件物品'
                    }
                    style={{ color: '#FFD700', fontSize: '14px' }}
                    hittest={false}
                />
            </Panel>

            <Panel style={{ marginTop: '8px', flowChildren: 'right' }}>
                <Button onactivate={() => setBuyAllMode(false)} style={{ marginRight: '8px' }}>
                    <Label text={!buyAllMode ? `● 单件（0.9折）` : `○ 单件（0.9折）`} hittest={false} />
                </Button>
                <Button onactivate={() => setBuyAllMode(true)}>
                    <Label text={buyAllMode ? `● 全买（0.8折，${String(bag.length)}件）` : `○ 全买（0.8折，${String(bag.length)}件）`} hittest={false} />
                </Button>
            </Panel>

            <TierButtons
                onSubmitTier={(tier: OfferTier) => {
                    if (!customer) return;
                    if (bag.length === 0) {
                        setResultText('顾客没有物品可交易');
                        return;
                    }
                    (GameEvents.SendCustomGameEventToServer as any)('tc_player_offer', {
                        PlayerID: Game.GetLocalPlayerID(),
                        uid: customer.uid,
                        tier: tier,
                        sellIndex: selectedIndex,
                        buyAll: buyAllMode ? 1 : 0,
                    });
                }}
                onEndTrade={() => {
                    if (!customer) return;
                    (GameEvents.SendCustomGameEventToServer as any)('tc_end_trade', {
                        PlayerID: Game.GetLocalPlayerID(),
                        uid: customer.uid,
                    });
                    handleClosePanel();
                }}
            />

            <Button onactivate={handleClosePanel} style={{ marginTop: '8px' }}>
                <Label text="关闭" hittest={false} />
            </Button>
        </Panel>
    );
}


function InventorySlot({ item, onRemove }: any) {

    const slotRef = useRef<Panel>(null);

    const showTooltip = () => {
        if (!item || !slotRef.current) return;
        const pos = slotRef.current.GetPositionWithinWindow();
        GameUI.global.CustomTooltip?.show(pos.x, pos.y, {
            defId: item.defId,
            type: item.type,
            condition: item.condition,
            price: item.price,
        });
    };
    const hideTooltip = () => {
        GameUI.global.CustomTooltip?.hide();
    };

    // 空格子
    if ((!item || item.uid == '')) {
        return (
            <Panel 
                style={{
                width: '48px',
                height: '48px',
                margin: '2px',
                backgroundColor: '#0a0a0a',
                border: '1px solid #333',
            }} />
        );
    }
    // 有物品的格子
    return (
        <Panel 
            ref={slotRef}
            style={{
                width: '48px',
                height: '48px',
                margin: '2px',
                backgroundColor: '#2a2a2a',
                border: '1px solid #555',
            }}
            onactivate={() => {
                if (onRemove && item && item.uid) {
                    onRemove(item.uid);
                }
            }}
            onmouseover={showTooltip}
            onmouseout={hideTooltip}
        >
            <DOTAItemImage hittest={false}
                itemname={item.iconKey}
                style={{ width: '44px', height: '44px' }}
            />
        </Panel>
    );
}