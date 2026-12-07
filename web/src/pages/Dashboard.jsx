import React, { useCallback, useEffect, useRef } from 'react';
import {
  Activity, ArrowRight, Bot, Eye, Heart, MessageSquareText, Plus, Sparkles, Users,
} from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useApi, onWs } from '../api.js';
import { useApp } from '../context.js';
import { EmptyState, ProgressBar, SectionHeader, Sparkline } from '../ui.jsx';
import { avatarGradient, initials, nf, pct, SOURCE_LABEL, timeAgo, TYPE_META as TM } from '../utils.js';

function Trend({ today, yest }) {
  if (yest === undefined) return null;
  if (!yest) return <Text type="supporting" color="secondary">较昨日 —</Text>;
  const diff = today - yest;
  const rate = Math.round((diff / yest) * 100);
  return (
    <Text type="supporting" style={{ color: diff >= 0 ? 'var(--brand-green)' : '#ff5d6c' }}>
      {diff >= 0 ? '↑' : '↓'} {Math.abs(rate)}% 较昨日
    </Text>
  );
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="tt-label">{label}</div>
      {payload.map((p) => (
        <div className="tt-row" key={p.dataKey}>
          <i style={{ background: p.color }} />
          <span>{p.name}</span>
          <b>{p.value}</b>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { navigate, settings } = useApp();
  const overviewApi = useApi('/stats/overview');
  const tasksApi = useApi('/tasks');
  const accountsApi = useApi('/accounts');
  const actionsApi = useApi('/actions?limit=8');
  const timer = useRef(null);

  const refresh = useCallback(() => {
    overviewApi.reload(true);
    tasksApi.reload(true);
    accountsApi.reload(true);
    actionsApi.reload(true);
  }, []);

  useEffect(() => onWs((msg) => {
    if (['task_progress', 'task_status', 'account', 'accounts_changed', 'tasks_changed'].includes(msg.type)) {
      clearTimeout(timer.current);
      timer.current = setTimeout(refresh, 700);
    }
  }), [refresh]);

  const o = overviewApi.data;
  const tasks = tasksApi.data || [];
  const accounts = accountsApi.data || [];
  const actions = actionsApi.data || [];

  if (overviewApi.loading && !o) {
    return <Card padding={6}><Text type="supporting" color="secondary"><Sparkles size={14} className="spin" /> 正在加载运营数据…</Text></Card>;
  }

  const days = o?.days || [];
  const today = o?.today || { watch: 0, like: 0, comment: 0 };
  const yest = days[days.length - 2] || { watch: 0, like: 0, comment: 0 };
  const totalPerDay = days.map((d) => d.watch + d.like + d.comment);
  const running = tasks.filter((t) => t.running || t.status === 'running');

  if (!accounts.length) {
    return (
      <Card padding={6}>
        <EmptyState
          icon={Sparkles}
          title="欢迎使用 TokMatrix"
          desc="先添加一个 TikTok 账号并完成登录，然后创建自动化任务。系统会按你的策略浏览指定类型的视频，并在安全阈值内自动点赞、评论。"
          action={<Button label="添加第一个账号" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={() => navigate('accounts')} />}
        />
      </Card>
    );
  }

  const stats = [
    {
      label: '账号矩阵', value: o?.accounts.total || 0, suffix: '个', icon: Users,
      sub: <Text type="supporting" color="secondary">{o?.accounts.logged_in || 0} 个已登录</Text>,
      spark: totalPerDay, sparkColor: 'var(--brand-cyan)',
    },
    {
      label: '今日观看', value: today.watch, suffix: '次', icon: Eye,
      sub: <Trend today={today.watch} yest={yest.watch} />,
      spark: days.map((d) => d.watch), sparkColor: '#8f97a6',
    },
    {
      label: '今日点赞', value: today.like, suffix: '次', icon: Heart,
      sub: <Trend today={today.like} yest={yest.like} />,
      spark: days.map((d) => d.like), sparkColor: 'var(--brand-pink)',
    },
    {
      label: '今日评论', value: today.comment, suffix: '次', icon: MessageSquareText,
      sub: <Trend today={today.comment} yest={yest.comment} />,
      spark: days.map((d) => d.comment), sparkColor: 'var(--brand-purple)',
    },
  ];

  return (
    <>
      <div className="ax-grid-4">
        {stats.map((s) => {
          const IconComp = s.icon;
          return (
            <Card key={s.label} className="ax-stat-card" padding={4}>
              <VStack gap={3}>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Text type="supporting" color="secondary">{s.label}</Text>
                  <span className="ax-stat-icon"><Icon icon={IconComp} size="sm" /></span>
                </HStack>
                <div className="ax-stat-value">{nf(s.value)}<small>{s.suffix}</small></div>
                <HStack gap={2} vAlign="end" hAlign="between">
                  {s.sub}
                  <Sparkline data={s.spark} color={s.sparkColor} />
                </HStack>
              </VStack>
            </Card>
          );
        })}
      </div>

      <div className="ax-grid-main">
        <Card padding={4}>
          <VStack gap={3}>
            <SectionHeader
              title="互动趋势"
              desc="近 7 天观看、点赞与评论的每日分布"
              extra={
                <div className="ax-chart-legend">
                  <span><i style={{ background: '#6b7280' }} />观看</span>
                  <span><i style={{ background: 'var(--brand-pink)' }} />点赞</span>
                  <span><i style={{ background: 'var(--brand-purple)' }} />评论</span>
                </div>
              }
            />
            <div className="ax-chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={days} margin={{ top: 6, right: 6, bottom: 0, left: -18 }}>
                  <defs>
                    <linearGradient id="gWatch" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9aa3b5" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#9aa3b5" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gLike" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#fe2c55" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#fe2c55" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gComment" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#9b8cff" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#9b8cff" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                  <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} dy={8} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} width={46} />
                  <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgba(255,255,255,0.12)' }} />
                  <Area type="monotone" dataKey="watch" name="观看" stroke="#9aa3b5" strokeWidth={1.6} fill="url(#gWatch)" />
                  <Area type="monotone" dataKey="like" name="点赞" stroke="#fe2c55" strokeWidth={1.8} fill="url(#gLike)" />
                  <Area type="monotone" dataKey="comment" name="评论" stroke="#9b8cff" strokeWidth={1.8} fill="url(#gComment)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </VStack>
        </Card>

        <Card padding={4}>
          <VStack gap={3}>
            <SectionHeader
              title="账号健康度"
              desc="今日互动量 / 建议上限"
              extra={<Button label="管理账号" variant="ghost" size="sm" icon={<Icon icon={ArrowRight} size="xsm" />} onClick={() => navigate('accounts')} />}
            />
            <VStack gap={3}>
              {(o?.per_account || []).slice(0, 5).map((a) => {
                const engagement = a.like + a.comment;
                const acc = accounts.find((x) => x.id === a.id);
                return (
                  <HStack key={a.id} gap={2} vAlign="center">
                    <div className="ax-avatar" style={{ background: avatarGradient(a.name) }}>{initials(a.name)}</div>
                    <VStack gap={1} style={{ flex: 1, minWidth: 0 }}>
                      <HStack gap={2} hAlign="between" vAlign="center">
                        <Text type="body" maxLines={1}>{a.name}</Text>
                        <Text type="supporting" color="secondary">
                          {acc?.browser_open ? '浏览器已打开' : a.logged_in ? '已登录' : '未登录'}
                        </Text>
                      </HStack>
                      <HStack gap={2} vAlign="center">
                        <div style={{ flex: 1 }}><ProgressBar value={engagement} max={60} /></div>
                        <Text type="supporting" color="secondary">{engagement}</Text>
                      </HStack>
                    </VStack>
                  </HStack>
                );
              })}
            </VStack>
            <Button label="进入账号矩阵" variant="secondary" width="100%" onClick={() => navigate('accounts')} />
          </VStack>
        </Card>
      </div>

      <div className="ax-grid-side">
        <Card padding={4}>
          <VStack gap={3}>
            <SectionHeader
              title="自动化任务"
              desc={running.length ? `${running.length} 个任务正在运行` : '当前没有运行中的任务'}
              extra={<Button label="全部任务" variant="ghost" size="sm" onClick={() => navigate('tasks')} />}
            />
            {tasks.length ? (
              <VStack gap={2}>
                {tasks.slice(0, 4).map((t) => {
                  const isRunning = t.running || t.status === 'running';
                  return (
                    <div className="ax-list-row" key={t.id}>
                      <span className="ax-stat-icon" style={isRunning ? undefined : { background: 'rgba(255,255,255,0.04)', color: 'var(--color-text-secondary)' }}>
                        <Icon icon={isRunning ? Activity : Bot} size="sm" />
                      </span>
                      <VStack gap={0.5} style={{ flex: 1, minWidth: 0 }}>
                        <HStack gap={2} vAlign="center">
                          <Text type="body" maxLines={1}>{t.name}</Text>
                          {isRunning && <Badge variant="teal" label="运行中" />}
                        </HStack>
                        <Text type="supporting" color="secondary" maxLines={1}>
                          {t.account_name} · {SOURCE_LABEL[t.source_type]}{t.source_value ? ` · ${t.source_value}` : ''}
                        </Text>
                      </VStack>
                      <Text type="supporting" color="secondary">{isRunning ? 'LIVE' : pct(t.like_rate)}</Text>
                    </div>
                  );
                })}
              </VStack>
            ) : (
              <EmptyState icon={Bot} title="还没有自动化任务" desc="创建任务后，系统会按设定策略自动浏览与互动。" />
            )}
            {settings?.dry_run && (
              <Text type="supporting" color="secondary">模拟模式已开启，运行任务不会真正操作 TikTok。</Text>
            )}
          </VStack>
        </Card>

        <Card padding={4}>
          <VStack gap={3}>
            <SectionHeader title="最近互动" desc="账号最新产生的观看、点赞与评论" />
            {actions.length ? (
              <VStack gap={0}>
                {actions.map((a) => {
                  const meta = TM[a.type] || TM.watch;
                  const IconComp = a.type === 'like' ? Heart : a.type === 'comment' ? MessageSquareText : Eye;
                  return (
                    <div className="ax-list-row" key={a.id}>
                      <span className="ax-stat-icon" style={{ background: `color-mix(in srgb, ${meta.color} 12%, transparent)`, color: meta.color }}>
                        <Icon icon={IconComp} size="sm" />
                      </span>
                      <VStack gap={0} style={{ flex: 1, minWidth: 0 }}>
                        <Text type="body" maxLines={1}><strong>{a.account_name}</strong> {meta.label} · {a.video_title || 'TikTok 视频'}</Text>
                        <Text type="supporting" color="secondary" maxLines={1}>
                          {a.comment_text ? `“${a.comment_text}”` : a.video_url?.includes('/video/') ? '视频互动记录' : '浏览记录'}
                        </Text>
                      </VStack>
                      <Text type="supporting" color="secondary">{timeAgo(a.created_at)}</Text>
                    </div>
                  );
                })}
              </VStack>
            ) : (
              <EmptyState icon={Activity} title="暂无互动记录" desc="运行自动化任务后，互动数据会实时出现在这里。" />
            )}
          </VStack>
        </Card>
      </div>
    </>
  );
}
