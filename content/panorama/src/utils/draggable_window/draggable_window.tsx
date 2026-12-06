import React, { useState, useRef, useEffect, type FC, type ReactNode } from 'react';
import classnames from 'classnames';
const windowPositions: Map<string, { x: number; y: number }> = new Map();
interface DraggableWindowProps {
    /** 窗口标题 */
    title: string;
    /** 窗口内容 */
    children: ReactNode;
    /** 是否可见 */
    visible?: boolean;
    /** 窗口初始位置X坐标 */
    initialX?: number;
    /** 窗口初始位置Y坐标 */
    initialY?: number;
    /** 窗口宽度 */
    width?: number | string;
    /** 窗口高度 */
    height?: number | string;
    /** 窗口图标 */
    icon?: string;
    /** 窗口ID */
    id?: string;
    /** 窗口关闭回调 */
    // onClose?: (visible) => void;
    /** 窗口样式类名 */
    className?: string;
    /** 窗口标题栏样式类名 */
    titleBarClassName?: string;
    /** 窗口内容区样式类名 */
    contentClassName?: string;
    /** 所属面板ID */
    panel_id?: string;
    /** 记住位置 */
    rememberPosition?: boolean; 
    startOpacity?: string;
    EndOpacity?: string;
}

/**
 * 通用可拖拽窗口组件
 */
export const DraggableWindow: FC<DraggableWindowProps> = ({
    title,
    children,
    visible = true,
    initialX = 150,
    initialY = 150,
    id = 'draggable_window',
    className = '',
    titleBarClassName = '',
    contentClassName = '',
    rememberPosition = false,
    startOpacity= '0.5',
    EndOpacity= '1',
}) => {
    const positionRef = useRef({ x: initialX, y: initialY });
    const dragStartXRef = useRef(0);
    const dragStartYRef = useRef(0);
    const parentRef = useRef<Panel | null>(null);
    const pos = windowPositions.get(id);
    if(pos){
        initialX = pos.x ;
        initialY = pos.y ;
    }
    // 拖拽开始处理函数
    const handleDragStart = (panel: Panel, dragPanel: any) => {
        const parent = panel as Panel;
        parent.style.opacity = startOpacity;
        const cursorPosition = GameUI.GetCursorPosition();
        parentRef.current = panel.GetParent();
        // 记录鼠标初始位置
        dragStartXRef.current = cursorPosition[0];
        dragStartYRef.current = cursorPosition[1];
        positionRef.current = panel.GetPositionWithinWindow();
        //@ts-ignore
        dragPanel.displayPanel = parent;
    };

    // 拖拽结束处理函数
    const handleDragEnd = (panel: Panel, dragPanel: Panel) => {
        const parent = panel as Panel;
        const cursorPosition = GameUI.GetCursorPosition();
        parent.style.opacity = EndOpacity;
        // 结束时的鼠标位置
        const offsetX = cursorPosition[0];
        const offsetY = cursorPosition[1];

        // 计算鼠标移动的距离
        const deltaX = offsetX - dragStartXRef.current;
        const deltaY = offsetY - dragStartYRef.current;

        const newX = positionRef.current.x + deltaX;
        const newY = positionRef.current.y + deltaY;

        positionRef.current = { x: newX, y: newY };
        // 设置面板位置
        const ry = Game.GetScreenHeight() / 1080;

        //重新设置父面板
        if (parentRef.current) {
            parent.SetParent(parentRef.current);
        }
        parent.style.x = `${newX / ry}px`;
        parent.style.y = `${newY / ry}px`;
        if (rememberPosition) {
            windowPositions.set(id, { x: newX, y: newY });
        }
    };

    // 设置初始位置
    useEffect(() => {
        const ry = Game.GetScreenHeight() / 1080;
        const panel = $(`#${id}`) as Panel;
        if (panel) {
            let px: number= initialX / ry;
            let py: number = initialY / ry;
        if (rememberPosition) {
            positionRef.current = { x: px * ry, y: py * ry };
        }
            panel.style.x = `${px}px`;
            panel.style.y = `${py}px`;
            
        }
    }, [initialX, initialY, id]);

    if (!visible) {
        return null;
    }

    return (
        <Panel
            id={id}
            className={classnames('draggable_window', className)}
            draggable={true}
            on-ui-DragStart={handleDragStart}
            on-ui-DragEnd={handleDragEnd}
        >
            <Panel className={classnames('window_title_bar', titleBarClassName)} hittest={false}>
                <Label className="window_title" text={title}  />
            </Panel>
            <Panel className={classnames('window_content', contentClassName)} hittest={false}  >{children}</Panel>
        </Panel>
    );
};

export default DraggableWindow;
