import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity, BarChart3, Bot, LayoutDashboard, MessagesSquare, Settings as SettingsIcon,
  Smartphone, Users, Zap,
} from 'lucide-react';
import { AppShell } from '@astryxdesign/core/AppShell';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { NavIcon } from '@astryxdesign/core/NavIcon';
import { Icon } from '@astryxdesign/core/Icon';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { AppCtx } from './context.js';
import { useApi, initWS, onWs } from './api.js';
import { useToast } from './ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Accounts from './pages/Accounts.jsx';
import Devices from './pages/Devices.jsx';
import Tasks from './pages/Tasks.jsx';
import Records from './pages/Records.jsx';
import Analytics from './pages/Analytics.jsx';
import SettingsPage from './pages/Settings.jsx';

const NAV = [
  { key: 'dashboard', label: '运营总览', desc: '矩阵实时动态与今日表现', icon: LayoutDashboard },
  { key: 'accounts', label: '账号矩阵', desc: '统一管理多个 TikTok 账号与环境', icon: Users },
  { key: 'devices', label: '设备管理', desc: '安卓真机与 Appium 连接', icon: Smartphone },
  { key: 'tasks', label: '自动化任务', desc: '浏览、点赞、评论的自动化策略', icon: Bot },
  { key: 'records', label: '互动运营', desc: '互动流水与评论素材库', icon: MessagesSquare },
  { key: 'analytics', label: '数据分析', desc: '账号表现与互动趋势', icon: BarChart3 },
  { key: 'settings', label: '系统设置', desc: '运行模式、环境与合规', icon: SettingsIcon },
];

const PAGES = {
  dashboard: Dashboard,
  accounts: Accounts,
  devices: Devices,
  tasks: Tasks,
  records: Records,
  analytics: Analytics,
  settings: SettingsPage,
};

function readRoute() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0];
  return PAGES[raw] ? raw : 'dashboard';
}

export default function App() {
  const toast = useToast();
  const [route, setRoute] = useState(readRoute);
  const [live, setLive] = useState(false);
  const [bannerClosed, setBannerClosed] = useState(false);
  const settingsApi = useApi('/settings');
  const systemApi = useApi('/system');

  useEffect(() => {
    const onHash = () => setRoute(readRoute());
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) window.location.hash = '#/dashboard';
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    initWS();
    const off = onWs((msg) => {
      setLive(true);
      if (msg.type === 'toast') toast(msg.message, msg.level || 'info');
    });
    const ping = setInterval(() => setLive(true), 15000);
    return () => { off(); clearInterval(ping); };
  }, [toast]);

  const navigate = (key) => { window.location.hash = `#/${key}`; };
  const meta = NAV.find((n) => n.key === route) || NAV[0];
  const Page = PAGES[route];
  const settings = settingsApi.data;
  const system = systemApi.data;

  const ctx = useMemo(() => ({
    settings,
    system,
    live,
    navigate,
    reloadSettings: () => settingsApi.reload(true),
    reloadSystem: () => systemApi.reload(true),
  }), [settings, system, live]);

  const showBanner = system && system.browser_installed === false && !bannerClosed;

  return (
    <AppCtx.Provider value={ctx}>
      <AppShell
        height="fill"
        contentPadding={0}
        variant="surface"
        banner={showBanner ? (
          <Banner
            status="warning"
            title="尚未检测到 Chromium 浏览器"
            description="真实自动化前，请先在终端运行 npm run setup:browser 安装浏览器内核。"
            isDismissable
            onDismiss={() => setBannerClosed(true)}
            endContent={<Badge variant="warning" label="需要配置" />}
          />
        ) : undefined}
        sideNav={
          <SideNav
            collapsible
            header={
              <SideNavHeading
                heading="TokMatrix"
                headingHref="#/dashboard"
                icon={<NavIcon icon={<Icon icon={Zap} size="sm" />} />}
              />
            }
            footer={
              <VStack gap={2} padding={3}>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Text type="supporting" color="secondary">运行模式</Text>
                  <Badge
                    variant={settings?.dry_run ? 'warning' : 'success'}
                    label={settings ? (settings.dry_run ? '模拟模式' : '真实自动化') : '连接中'}
                  />
                </HStack>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Text type="supporting" color="secondary">v1.0.0</Text>
                  <Badge
                    variant={live ? 'success' : 'neutral'}
                    label={live ? 'LIVE' : 'OFFLINE'}
                    icon={<Icon icon={Activity} size="xsm" />}
                  />
                </HStack>
              </VStack>
            }
          >
            <SideNavSection title="工作台">
              {NAV.map((item) => (
                <SideNavItem
                  key={item.key}
                  label={item.label}
                  icon={item.icon}
                  isSelected={route === item.key}
                  onClick={() => navigate(item.key)}
                />
              ))}
            </SideNavSection>
          </SideNav>
        }
      >
        <div className="ax-page">
          <HStack gap={4} vAlign="start" hAlign="between" wrap="wrap" className="ax-page-head">
            <VStack gap={1}>
              <Heading level={1}>{meta.label}</Heading>
              <Text type="supporting" color="secondary">{meta.desc}</Text>
            </VStack>
            <HStack gap={2} vAlign="center">
              <Badge
                variant={settings?.dry_run ? 'warning' : 'success'}
                label={settings ? (settings.dry_run ? '模拟模式' : '真实自动化') : '加载中'}
              />
              <Text type="supporting" color="secondary">
                {new Date().toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })}
              </Text>
            </HStack>
          </HStack>

          <div key={route} className="ax-page-body">
            <Page />
          </div>
        </div>
      </AppShell>
    </AppCtx.Provider>
  );
}
