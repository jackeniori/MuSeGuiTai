// content/panorama/src/hud/trade/InventoryPanel.tsx
import React, { useState, useEffect, useRef } from 'react';
import { CustomerArrivedData } from './types';
import {useRegisterForUnhandledEvent } from 'react-panorama-x';
import { DraggableWindowTitle } from '../../utils/draggable_window/draggable_window_title';
import { DraggableSlot } from '../../utils/draggable_window/draggable_slot';

// ========== 面板尺寸常量 ==========
const PANEL_WIDTH = 340;
const PANEL_HEIGHT = 460;
const SCREEN_WIDTH = 1920;
const SCREEN_HEIGHT = 1080;
const COLS = 6;
const ROWS = 8;



function InventorySlot({ item, locked, selected, onClick }: SlotProps) {

    const slotRef = useRef<Panel>(null);

    const showTooltip = () => {
        if (!item || !slotRef.current) return;
        const pos = slotRef.current.GetPositionWithinWindow();
        GameUI.global.CustomTooltip?.show(pos.x, pos.y, {
            defId: item.defId,
            type: item.type,
            condition: item.condition,
            price: item.price,
            locked: locked,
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
                border: selected ? '3px solid #FFD700' : '1px solid #555',
            }}
            onactivate={() => {
                if (!locked) onClick();
            }}
            onmouseover={showTooltip}
            onmouseout={hideTooltip}
        >
            <DOTAItemImage hittest={false}
                itemname={item.iconKey}
                style={{ width: '44px', height: '44px' }}
            />
            {locked ? (
                <Label
                    text="🔒"
                    style={{
                        x: '30px',
                        y: '0px',
                        fontSize: '16px',
                    }}
                />
            ) : null}
        </Panel>
    );
}

// ========== 库存面板主组件 ==========
interface InventoryPanelProps {
    visible: boolean; 
    onClose: () => void;
    customer: CustomerArrivedData | null;
    onSelect: (item: InventoryItem) => void;
    selectedUid: string;
}

export function InventoryPanel({ visible, onClose, customer, onSelect, selectedUid }: InventoryPanelProps) {
    if (!visible) return null;
    const playerID = Game.GetLocalPlayerID();
    const [items, setItems] = useState<InventoryItem[]>([]);

    // 数据订阅
    useEffect(() => {
        const readData = (value: any) => {
            if (!value || !value.inventory) return;
            $.Msg('InventoryPanel readData', value.inventory);
            setItems(value.inventory);
        };

        const initial = CustomNetTables.GetTableValue('tc_player', `player_${playerID}`) as any;
        readData(initial);

        const listenerId = CustomNetTables.SubscribeNetTableListener('tc_player', (_t, key, value) => {
            if (key === `player_${playerID}`) {
                
                readData(value);
            }
        });

        return () => CustomNetTables.UnsubscribeNetTableListener(listenerId);
    }, [playerID]);

    // 判断某物品是否不可选
    const isLocked = (item: InventoryItem): boolean => {
        if (!customer) return true;
        if (customer.buyInterest.indexOf(item.type) < 0) return true;
        const price = Math.floor(item.price * 0.7);
        if (price > (customer.customerCash ?? 0)) return true;
        return false;
    };
    //$.Msg('InventoryPanel items', items);
    // 组装 48 个槽位
    //const arr = new Array<InventoryItem | null>(COLS * ROWS).fill(null);
    const slots: (InventoryItem | null)[] = [];
    for (let i = 1; i <= 48; i++) {
        const found = items[i];
        //$.Msg(`InventoryPanel slot ${i}`, found);
        if (found) {slots.push(found || null);}
    }
    //$.Msg('InventoryPanel slots', slots);
    return (
        <DraggableWindowTitle
            id="InventoryPanel"
            title="库存"
            width={PANEL_WIDTH}
            height={PANEL_HEIGHT}
            EndOpacity={'1'}
            rememberPosition={true}
        >
            <Panel style={{ flowChildren: 'down' }}>
                {Array.from({ length: ROWS }).map((_, row) => (
                    <Panel key={row} style={{ flowChildren: 'right', height: '52px' }}>
                        {Array.from({ length: COLS }).map((_, col) => {
                            const slotIndex = row * COLS + col;      // 0..47，发给服务端
                            const dataKey = slotIndex + 1;           // 1..48，读 NetTable
                            const item = items[dataKey];
                            const locked = item ? isLocked(item) : false;
                            const selected = item ? item.uid === selectedUid : false;
                            let disabled = false;
                            if (item) {
                                disabled = !item.uid || item.uid === ''
                            }
                            return (
                                <DraggableSlot
                                    key={slotIndex}
                                    id={`inventory_slot-${slotIndex}`}
                                    disabled={disabled}
                                    onSwap={onSwap}
                                    Tooltip={GameUI.global.CustomTooltip}
                                    style={{
                                        width: '48px',
                                        height: '48px',
                                        margin: '2px',
                                        backgroundColor: '#0a0a0a',
                                        border: '1px solid #333',
                                    }}
                                >
                                    <InventorySlot
                                        item={item}
                                        locked={locked}
                                        selected={selected}
                                        onClick={() => { if (item) onSelect(item); }}
                                    />
                                </DraggableSlot>
                            );
                        })}
                    </Panel>
                ))}
            </Panel>
        </DraggableWindowTitle>
    );
}

function onSwap(PlayerID: PlayerID, sourceData: string, targetData: string) {
    GameEvents.SendCustomGameEventToServer('tc_swap_inventory_item', {
        PlayerID: PlayerID,
        sourceUid: sourceData,
        targetUid: targetData,
    });
}