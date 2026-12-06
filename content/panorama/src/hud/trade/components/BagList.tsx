// content/panorama/src/hud/trade/components/BagList.tsx
import React from 'react';
import { BagItem } from '../types';

interface BagListProps {
    bag: BagItem[];
    selectedIndex: number;
    buyAllMode: boolean;
    onSelect: (index: number) => void;
}

export function BagList({
    bag,
    selectedIndex,
    buyAllMode,
    onSelect,
}: BagListProps): React.ReactElement {
    // 保证传入的是数组
    const safeBag: BagItem[] = Array.isArray(bag) ? bag : [];

    return (
        <Panel
            style={{
                width: '360px',
                height: '160px',
                marginTop: '8px',
                backgroundColor: '#2a2a2a',
                flowChildren: 'down',
                padding: '8px',
            }}
        >
            {safeBag.map((item: BagItem | undefined, idx: number): React.ReactElement | null => {
                if (!item) return null;

                const isSelected: boolean = idx === selectedIndex && !buyAllMode;

                // 计算成色，强制转为 Number 且兜底
                const condPct: number = Math.round(Number(item.condition ?? 0) * 100);
                const itemName: string = String(item.defId || '未知');
                const itemType: string = String(item.type || 'unknown');

                return (
                    <Panel
                        key={`bag_item_${idx}`}
                        style={{
                            width: '340px',
                            height: '30px',
                            marginBottom: '4px',
                            backgroundColor: isSelected ? '#4A90D9' : '#1a1a1a',
                        }}
                        // ✅ onactivate 必须是 Panel 的顶层属性，不能塞进 style
                        onactivate={(): void => {
                            if (!buyAllMode) onSelect(idx);
                        }}
                    >
                        <Label
                            hittest={false}
                            text={`${isSelected ? '● ' : '○ '}${itemName}  [${itemType}]  成色 ${condPct}%`}
                            style={{
                                color: 'white',
                                fontSize: '14px',
                                paddingLeft: '8px',
                                verticalAlign: 'center',
                            }}
                        />
                    </Panel>
                );
            })}
        </Panel>
    );
}