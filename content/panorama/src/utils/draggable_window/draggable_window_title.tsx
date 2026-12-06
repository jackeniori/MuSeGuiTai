//只拖拽标题
import { useRef, useEffect, type FC, type ReactNode } from 'react';
import classnames from 'classnames';

const windowPositions: Map<string, { x: number; y: number }> = new Map();

interface DraggableWindowProps {
    title: string;
    children: ReactNode;
    visible?: boolean;
    initialX?: number;
    initialY?: number;
    width?: number | string;
    height?: number | string;
    id?: string;
    className?: string;
    titleBarClassName?: string;
    contentClassName?: string;
    rememberPosition?: boolean;
    startOpacity?: string;
    EndOpacity?: string;
    onClose?: () => void;
}

export const DraggableWindowTitle: FC<DraggableWindowProps> = ({
    title,
    children,
    visible = true,
    initialX = 150,
    initialY = 150,
    width = 340,
    height = 460,
    id = 'draggable_window',
    className = '',
    titleBarClassName = '',
    contentClassName = '',
    rememberPosition = false,
    startOpacity = '0.5',
    EndOpacity = '1',
    onClose,
}) => {
    const positionRef = useRef({ x: initialX, y: initialY });
    const dragStartXRef = useRef(0);
    const dragStartYRef = useRef(0);
    const windowRef = useRef<Panel | null>(null); // 外层窗口面板
    const parentRef = useRef<Panel | null>(null);

    // 拖拽开始：事件绑在“标题栏”上，能触发就说明是按在标题栏里的
    const handleDragStart = (titleBar: Panel, dragPanel: any) => {
        const win = windowRef.current ?? titleBar.GetParent();
        if (!win) return false;

        win.style.opacity = startOpacity;
        parentRef.current = win.GetParent();

        const cursor = GameUI.GetCursorPosition();
        dragStartXRef.current = cursor[0];
        dragStartYRef.current = cursor[1];
        positionRef.current = win.GetPositionWithinWindow();

        // 关键：让引擎拖动“整个窗口”，而不是只拖动标题栏本身
        dragPanel.displayPanel = win;

        (GameUI.global as any).__dragging = true;
        (GameUI.global as any).CustomTooltip?.hide();
        return true;
    };

    // 拖拽结束：把最终位置写回窗口
    const handleDragEnd = (titleBar: Panel, dragPanel: Panel) => {
        const win = windowRef.current ?? titleBar.GetParent();
        if (!win) return;

        win.style.opacity = EndOpacity;

        const cursor = GameUI.GetCursorPosition();
        const deltaX = cursor[0] - dragStartXRef.current;
        const deltaY = cursor[1] - dragStartYRef.current;

        const newX = positionRef.current.x + deltaX;
        const newY = positionRef.current.y + deltaY;
        positionRef.current = { x: newX, y: newY };

        const ry = Game.GetScreenHeight() / 1080;

        if (parentRef.current) {
            win.SetParent(parentRef.current);
        }

        // 延迟一帧写位置，避开引擎在 DragEnd 时的位置重置
        $.Schedule(0, () => {
            win.style.x = `${newX / ry}px`;
            win.style.y = `${newY / ry}px`;
        });

        if (rememberPosition) {
            windowPositions.set(id, { x: newX / ry, y: newY / ry });
            $.Msg(`[窗口] ${id} 保存位置 ${newX / ry}, ${newY / ry}`);
        }

        //GameUI.global.__dragging = false;
    };

    // 初始化位置
    useEffect(() => {
        const ry = Game.GetScreenHeight() / 1080;
        const panel = $(`#${id}`) as Panel;
        if (!panel) return;

        windowRef.current = panel;

        const saved = rememberPosition ? windowPositions.get(id) : null;
        const px = saved ? saved.x : initialX / ry;
        const py = saved ? saved.y : initialY / ry;

        panel.style.x = `${px}px`;
        panel.style.y = `${py}px`;
        panel.style.opacity = EndOpacity;

        positionRef.current = { x: px * ry, y: py * ry };
    }, [initialX, initialY, id, rememberPosition]);

    if (!visible) return null;

    return (
        <Panel
            id={id}
            className={classnames('draggable_window', className)}
            style={{
                width: `${width}px`,
                height: `${height}px`,
                flowChildren: 'down',
                backgroundColor: '#1a1a1a',
                border: '2px solid #FFD700',
            }}
        >
            {/* 标题栏：只有这里标记 draggable */}
            <Panel
                className={classnames('window_title_bar', titleBarClassName)}
                draggable={true}
                on-ui-DragStart={handleDragStart}
                on-ui-DragEnd={handleDragEnd}
                style={{
                    width: '100%',
                    height: '32px',
                    backgroundColor: '#333333',
                    flowChildren: 'right',
                }}
            >
                <Label
                    className="window_title"
                    text={title}
                    hittest={false}
                    style={{ color: '#FFD700', fontSize: '16px', marginLeft: '8px' }}
                />
                {onClose ? (
                    <Button onactivate={onClose} style={{ marginLeft: 'auto' }}>
                        <Label text="X" />
                    </Button>
                ) : null}
            </Panel>

            {/* 内容区：不 draggable，所以点这里不会拖动 */}
            <Panel
                className={classnames('window_content', contentClassName)}
                style={{ flowChildren: 'down', padding: '8px' }}
            >
                {children}
            </Panel>
        </Panel>
    );
};

export default DraggableWindowTitle;