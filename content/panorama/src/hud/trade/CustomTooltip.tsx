// content/panorama/src/hud/trade/CustomTooltip.tsx
import React, { useRef,useState, useEffect, useCallback } from 'react';

/** Tooltip 内容 */
interface TooltipContent {
    defId: string;
    type: string;
    condition: number;
    price: number;
    locked: boolean;
}

export function CustomTooltip() {
    const [visible, setVisible] = useState(false);
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const [content, setContent] = useState<TooltipContent | null>(null);
    const mountedRef = useRef(true);

    const show = useCallback((x: number, y: number, c: TooltipContent) => {
        if (!mountedRef.current) return;
        setPos({ x, y });
        setContent(c);
        setVisible(true);
    }, []);

    const hide = useCallback(() => {
         if (!mountedRef.current) return;
        setVisible(false);
    }, []);

    // 注册到 GameUI.global，供其他组件调用
    useEffect(() => {
        GameUI.global.CustomTooltip = { show, hide };
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            delete GameUI.global.CustomTooltip;
        };
    }, [show, hide]);

    if (!visible || !content) return null;

    return (
        <Panel hittest={false} hittestchildren={false}
            style={{
            x: `${pos.x + 20}px`,
            y: `${pos.y + 20}px`,
            width: '220px',
            backgroundColor: '#000000ee',
            border: '1px solid #FFD700',
            padding: '6px',
            flowChildren: 'down',
            zIndex: 1000,
        }}>
            <Label text={content.defId} style={{ color: '#FFD700', fontSize: '14px' }} />
            <Label text={`类型：${content.type}`} style={{ color: '#FFFFFF', fontSize: '12px' }} />
            <Label text={`成色：${String(Math.round(content.condition * 100))}%`} style={{ color: '#FFFFFF', fontSize: '12px' }} />
            <Label text={`估值：${String(content.price)} 银`} style={{ color: '#4CAF50', fontSize: '12px' }} />
            {content.locked ? (
                <Label text="🔒 不可选" style={{ color: '#FF5722', fontSize: '12px' }} />
            ) : null}
        </Panel>
    );
}