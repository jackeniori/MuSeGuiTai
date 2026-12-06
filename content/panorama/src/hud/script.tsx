// content/panorama/src/hud/script.tsx
import 'panorama-polyfill-x/lib/console';
import 'panorama-polyfill-x/lib/timers';
import { MainPanel } from './main';
import { TwilightCounterMainPanel } from '../hud/trade/components/twilight_counter_main';
import { CustomTooltip } from './trade/CustomTooltip';
import { TradePanel } from './trade/TradePanel';
import { StatusBar } from './trade/StatusBar';
import { HeroRelationPanel } from './trade/HeroRelationPanel';
import { InventoryPanel } from './trade/InventoryPanel';
import { CustomerArrivedData } from './trade/types';
import { render } from 'react-panorama-x';
import React, { useState, useEffect, useCallback } from "react";

declare global {
    interface CDOTA_PanoramaScript_GameUI {
        global?: any;
    }
}

class ErrorBoundary extends React.Component<{ children: any; name: string }, { hasError: boolean, error: any }> {
    constructor(props: any) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error: any) {
        return { hasError: true, error };
    }
    componentDidCatch(error: any) {
        $.Msg(`[错误边界] 组件 "${this.props.name}" 崩溃:`, error);
    }
    render() {
        if (this.state.hasError) {
            return <Label text={`${this.props.name} 渲染失败`} style={{ color: 'red' }} />;
        }
        return this.props.children;
    }
}

function GameState() {
    $.Msg('kaishiyunxing     ', Game.GetState());
    GameUI.global = {};
    if (Game.GetState() == DOTA_GameState.DOTA_GAMERULES_STATE_GAME_IN_PROGRESS) {
        render(<Root />, $('#main'));
        return;
    }
    $.Schedule(1, GameState);
}
GameState();

function Root(): React.ReactElement {
    const playerID = Game.GetLocalPlayerID();
    
    // --- 状态定义 ---
    const [playerData, setPlayerData] = useState<any>(null);
    const [currentCustomer, setCurrentCustomer] = useState<CustomerArrivedData | null>(null);
    const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryItem | null>(null);
    
    // 面板显隐控制
    const [tradePanelVisible, setTradePanelVisible] = useState<boolean>(false);
    const [inventoryVisible, setInventoryVisible] = useState<boolean>(false);
    const [heroRelationVisible, setHeroRelationVisible] = useState<boolean>(false);
    const [mainPanelVisible, setMainPanelVisible] = useState<boolean>(false); // 对应之前的 visible

    // --- 监听 NetTable 更新数据 ---
    useEffect(() => {
        const readData = (value: any) => {
            setPlayerData(value);
            $.Msg('[NetTable 调试] 原始数据:', value);
            // 尝试解析当前顾客
            if (value && value.currentCustomer) {
                try {
                    const customer = JSON.parse(value.currentCustomer);
                    setCurrentCustomer(customer);
                } catch (e) {
                    setCurrentCustomer(null);
                }
            } else {
                setCurrentCustomer(null);
            }
        };

        const initial = CustomNetTables.GetTableValue('tc_player', `player_${playerID}`);
        if (initial) readData(initial);

        const listenerId = CustomNetTables.SubscribeNetTableListener('tc_player', (_t, key, value) => {
            if (key === `player_${playerID}`) readData(value);
        });

        return () => CustomNetTables.UnsubscribeNetTableListener(listenerId);
    }, [playerID]);

    // --- 根据顾客状态自动开关交易面板 ---
    useEffect(() => {
        if (currentCustomer) {
            setTradePanelVisible(true);
            setSelectedInventoryItem(null); // 新顾客来了，清空选中物品
        } else {
            setTradePanelVisible(false);
        }
    }, [currentCustomer]);

    // --- 暴露全局函数（供快捷键或外部调用） ---
    const controlMainPanel = useCallback((force?: boolean) => {
        setMainPanelVisible(prev => force !== undefined ? force : !prev);
    }, []);

    useEffect(() => {
        GameUI.global.twilight_counter_main = controlMainPanel;
        return () => { delete GameUI.global.twilight_counter_main; };
    }, [controlMainPanel]);

    // --- 选中库存物品回调 ---
    const handleSelectInventory = (item: InventoryItem | null) => {
        setSelectedInventoryItem(item);
    };

    return (
        <Panel style={{ width: '100%', height: '100%' }}>
            {/* 状态栏 */}
            <StatusBar
                onShowHeroRelations={() => setHeroRelationVisible(prev => !prev)}
                onToggleTradePanel={() => setTradePanelVisible(prev => !prev)}
                onShowInventory={() => setInventoryVisible(prev => !prev)}
            />
            
            <MainPanel />
            <CustomTooltip />

            {/* 交易面板 */}
            <ErrorBoundary name="TradePanel">
                <TradePanel
                    visible={tradePanelVisible}
                    customer={currentCustomer}
                    selectedInventoryItem={playerData?.selectedSellItem || []}
                                    onClose={() => {
                    // 关闭时顺便让服务端清空状态
                    GameEvents.SendCustomGameEventToServer('tc_clear_sell_item', { PlayerID: Game.GetLocalPlayerID() });
                    setTradePanelVisible(false);
                }}
                />
            </ErrorBoundary>

            {/* 库存面板 */}
            <ErrorBoundary name="InventoryPanel">
                <InventoryPanel
                    visible={inventoryVisible}
                    onClose={() => setInventoryVisible(false)}
                    customer={currentCustomer}
                    onSelect={handleSelectInventory}
                    selectedUid={selectedInventoryItem?.uid || ''}
                />
            </ErrorBoundary>

            {/* 英雄关系面板 */}
            <ErrorBoundary name="HeroRelationPanel">
                <HeroRelationPanel 
                    visible={heroRelationVisible}
                    onClose={() => setHeroRelationVisible(false)} 
                />
            </ErrorBoundary>

            {/* 主界面 */}
            {mainPanelVisible ? <TwilightCounterMainPanel /> : null}
        </Panel>
    );
}