import React, { useRef, useState, useMemo, type FC, type ReactNode } from 'react';
import classnames from 'classnames';
import { createPortal } from 'react-panorama-x';

// 定义属性
interface DraggableSlotProps {
    /** 原格子的内容（正常显示在界面上） */
    children: ReactNode;
    /** 拖拽时携带的完整数据（如 InventoryItem） */
    itemData?: any;
    /** 是否禁用拖拽 */
    disabled?: boolean;
    /** 原格子的样式 */
    style?: Partial<VCSSStyleDeclaration>;
    className?: string;
    Tooltip?:any;
    id?:string;
    onSwap?: (PlayerID:PlayerID,sourceData: string, targetData: string) => void;
    /** 
     * 【核心】自定义拖拽预览的渲染函数
     * 你想让鼠标上跟着什么，就 return 什么 
     */
    renderPreview?: (data: any) => ReactNode;
}

export const DraggableSlot: FC<DraggableSlotProps> = ({
    children,
    itemData,
    disabled = false,
    style,
    className = '',
    Tooltip,
    id,
    onSwap,
    renderPreview,
}) => {
    const slotRef = useRef<Panel>(null);
    const ghostRef = useRef<Panel>(null);

    // 用于控制幽灵节点里渲染什么数据
    const [dragData, setDragData] = useState<any>(null);
    let OID = id;
    // 获取一个最顶层的容器（防止幽灵节点被父级裁切）
    // 注意：这里用 $.GetContextPanel() 可能是当前组件的根，最好能获取到 hud 的根节点
    const ghostHost = useMemo(() => $.GetContextPanel(), []);

    // 拖拽开始
    const handleDragStart = (panel: Panel, draggedPanel: any): boolean => {
        if (disabled || !itemData) return false;

        // 1. 隐藏 tooltip
        Tooltip?.hide?.();
        
        // 2. 触发 React 状态更新，让幽灵节点渲染出内容
        setDragData(itemData);
       // $.Msg('setDragData',itemData)
        // 3. 将幽灵节点赋给引擎作为预览图
        const ghost = ghostRef.current;
        if (ghost) {
            ghost.style.opacity = '1';         // 显示幽灵节点
            draggedPanel.displayPanel = ghost; // 引擎接管幽灵节点
            draggedPanel.offsetX = 24;         // 让鼠标居中
            draggedPanel.offsetY = 24;
        }

        return true;
    };
    const handleDragDrop = (panel: Panel, draggedPanel: Panel) => {
        let ghost = ghostRef.current;
        if(id && draggedPanel.id){onSwap?.(Game.GetLocalPlayerID(),id, draggedPanel.id)}
    }
    // 拖拽结束
    const handleDragEnd = (panel: Panel, draggedPanel: Panel) => {
        // 1. 隐藏幽灵节点
        let ghost = ghostRef.current;
        if (ghost) {
            ghost.style.opacity = '0';
        }
        // 2. 清空渲染数据
        
        setDragData(null);
        // 3. 清空全局数据
    };
    return (
        <>
            {/* ==================== 1. 真实显示的格子 ==================== */}
            <Panel
                ref={slotRef}
                className={classnames('draggable_slot', className)}
                style={style}
                draggable={!disabled && !!itemData}
                on-ui-DragStart={handleDragStart}
                on-ui-DragDrop={handleDragDrop}
                on-ui-DragEnd={handleDragEnd}
            >
                {children}
            </Panel>

            {/* ==================== 2. 拖拽时的幽灵节点 ==================== */}
            {createPortal(
                <Panel
                    ref={ghostRef}
                    hittest={false}
                    hittestchildren={true}
                    style={{opacity:'0'}}
                    id={id}
                >
                    {children}
                </Panel>,
                ghostHost
            )}

        </>
    );
};



export default DraggableSlot;