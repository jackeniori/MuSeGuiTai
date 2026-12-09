// content/panorama/src/hud/trade/components/BagList.tsx
import React from 'react';
import { BagItem } from '../types';

interface BagListProps {
    bag: BagItem[];
    selectedIndex: number;
    buyAllMode: boolean;
    onSelect: (index: number) => void;
    onToggleAll: () => void;
}

/** 单件 / 全买的折扣 */
const DISCOUNT_SINGLE = 0.9;
const DISCOUNT_ALL = 0.8;

export function BagList({
    bag,
    selectedIndex,
    buyAllMode,
    onSelect,
    onToggleAll,
}: BagListProps): React.ReactElement {
    // 保证传入的是数组
    const safeBag: BagItem[] = Array.isArray(bag) ? bag : [];
    const discount: number = buyAllMode ? DISCOUNT_ALL : DISCOUNT_SINGLE;

    // 合计价（按当前折扣预估）
    let totalPrice = 0;
    for (let i = 0; i < safeBag.length; i++) {
        totalPrice += Math.floor((Number(safeBag[i] && safeBag[i].price) || 0) * discount);
    }

    return (
        <Panel
            style={{
                width: '360px',
                marginTop: '8px',
                backgroundColor: '#2a2a2a',
                flowChildren: 'down',
                padding: '8px',
            }}
        >
            {/* 标题行：数量 / 全选 / 合计 */}
            <Panel style={{ width: '100%', height: '30px', flowChildren: 'right' }}>
                <Label
                    hittest={false}
                    text={`顾客物品（${String(safeBag.length)} 件）`}
                    style={{ color: '#FFD700', fontSize: '14px', marginRight: '12px', verticalAlign: 'center' }}
                />
                <Button onactivate={onToggleAll} style={{ marginRight: '12px' }}>
                    <Label text={buyAllMode ? '取消全选' : '全选'} hittest={false} />
                </Button>
                <Label
                    hittest={false}
                    text={`合计约 ${String(totalPrice)} 银`}
                    style={{ color: '#4CAF50', fontSize: '14px', verticalAlign: 'center' }}
                />
            </Panel>

            {/* 物品图标网格 */}
            <Panel style={{ width: '100%', marginTop: '8px', flowChildren: 'right' }}>
                {safeBag.map((item: BagItem | undefined, idx: number): React.ReactElement | null => {
                    if (!item) return null;

                    const selected: boolean = buyAllMode || idx === selectedIndex;
                    const price: number = Math.floor((Number(item.price) || 0) * discount);

                    return (
                        <Panel
                            key={`bag_item_${item.uid || idx}`}
                            style={{
                                width: '104px',
                                height: '92px',
                                marginRight: '8px',
                                backgroundColor: selected ? '#1a3a1a' : '#0a0a0a',
                                border: selected ? '2px solid #FFD700' : '1px solid #555',
                                flowChildren: 'down',
                                horizontalAlign: 'center',
                            }}
                            // 单击选择该物品（父组件会切回单件模式）
                            onactivate={(): void => onSelect(idx)}
                        >
                            <DOTAItemImage
                                hittest={false}
                                itemname={item.iconKey || 'item_unknown'}
                                style={{ width: '56px', height: '56px', marginTop: '6px' }}
                            />
                            <Label
                                hittest={false}
                                text={`${String(price)} 银`}
                                style={{
                                    width: '100%',
                                    textAlign: 'center',
                                    fontSize: '12px',
                                    color: selected ? '#FFD700' : '#AAAAAA',
                                }}
                            />
                        </Panel>
                    );
                })}

                {safeBag.length === 0 ? (
                    <Label
                        hittest={false}
                        text="顾客没有携带物品"
                        style={{ color: '#888888', fontSize: '14px' }}
                    />
                ) : null}
            </Panel>
        </Panel>
    );
}
