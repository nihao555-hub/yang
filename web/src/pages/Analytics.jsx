import React, { useState } from 'react';
import {
  BarChart3, Eye, Heart, MessageSquareText, Sparkles, TrendingUp,
} from 'lucide-react';
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Card } from '@astryxdesign/core/Card';
import { Badge } from '@astryxdesign/core/Badge';
import { Icon } from '@astryxdesign/core/Icon';
import { TabList, Tab } from '@astryxdesign/core/TabList';
import { Table, proportional, pixel } from '@astryxdesign/core/Table';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { useApi } from '../api.js';
import { EmptyState, SectionHeader } from '../ui.jsx';
import { cx, nf } from '../utils.js';

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="tt-label">{label}</div>
      {payload.map((p) => (
        <div className="tt-row" key={p.dataKey || p.name}>
          <i style={{ background: p.color || p.fill }} />
          <span>{p.name}</span>
          <b>{nf(p.value)}</b>
        </div>
      ))}
    </div>
  );
}

export default function Analytics() {
  const [days, setDays] = useState('7');
  const { data, loading } = useApi(`/stats/insights?days=${days}`, [days]);

  if (loading && !data) {
    return <Card padding={6}><Text type="supporting" color="secondary">正在汇总互动数据…</Text></Card>;
  }

  const daily = data?.daily || [];
  const accounts = data?.accounts || [];
  const types = data?.types || [];
  const hourly = data?.hourly || Array(24).fill(0);
  const top = data?.top_videos || [];
  const totalWatch = types.find((t) => t.key === 'watch')?.value || 0;
  const totalLike = types.find((t) => t.key === 'like')?.value || 0;
  const totalComment = types.find((t) => t.key === 'comment')?.value || 0;
  const engagement = totalLike + totalComment;
  const rate = totalWatch ? Math.round((engagement / totalWatch) * 1000) / 10 : 0;
  const activeAccounts = accounts.filter((a) => a.engagement > 0).length;
  const maxHour = Math.max(...hourly, 1);
  const donut = [
    { name: '点赞', value: totalLike, color: '#fe2c55' },
    { name: '评论', value: totalComment, color: '#9b8cff' },
  ];

  const kpis = [
    { label: '覆盖观看', value: totalWatch, suffix: '次', icon: Eye },
    { label: '点赞总量', value: totalLike, suffix: '次', icon: Heart },
    { label: '评论总量', value: totalComment, suffix: '次', icon: MessageSquareText },
    { label: '平均互动率', value: rate, suffix: '%', icon: TrendingUp },
  ];

  const accountColumns = [
    { key: 'name', header: '账号', width: proportional(1, { minWidth: 120 }) },
    {
      key: 'watch', header: '观看', width: pixel(80),
      renderCell: (a) => <Text type="body">{nf(a.watch)}</Text>,
    },
    {
      key: 'like', header: '点赞', width: pixel(80),
      renderCell: (a) => <Text type="body" style={{ color: 'var(--brand-pink)' }}>{nf(a.like)}</Text>,
    },
    {
      key: 'comment', header: '评论', width: pixel(80),
      renderCell: (a) => <Text type="body" style={{ color: 'var(--brand-purple)' }}>{nf(a.comment)}</Text>,
    },
    {
      key: 'comment_rate', header: '互动率', width: pixel(90),
      renderCell: (a) => <Text type="body">{a.comment_rate}%</Text>,
    },
  ];

  return (
    <>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="supporting" color="secondary">
          统计范围：最近 {days} 天 · {activeAccounts}/{accounts.length} 个账号产生互动
        </Text>
        <div style={{ flex: 1 }} />
        <TabList value={days} onChange={setDays}>
          <Tab value="7" label="7 天" />
          <Tab value="14" label="14 天" />
          <Tab value="30" label="30 天" />
        </TabList>
      </HStack>

      <div className="ax-grid-4">
        {kpis.map((k) => (
          <Card key={k.label} padding={4} className="ax-stat-card">
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between">
                <Text type="supporting" color="secondary">{k.label}</Text>
                <span className="ax-stat-icon"><Icon icon={k.icon} size="sm" /></span>
              </HStack>
              <div className="ax-stat-value">{nf(k.value)}<small>{k.suffix}</small></div>
              <Text type="supporting" color="secondary">近 {days} 天累计</Text>
            </VStack>
          </Card>
        ))}
      </div>

      {!engagement && !totalWatch ? (
        <Card padding={6}>
          <EmptyState icon={BarChart3} title="还没有足够的数据" desc="运行自动化任务后，这里会展示互动趋势、账号对比与活跃时段分析。" />
        </Card>
      ) : (
        <>
          <div className="ax-grid-main">
            <Card padding={4}>
              <VStack gap={3}>
                <SectionHeader
                  title="互动趋势"
                  desc="观看量（面积）与点赞 / 评论（柱状）的每日变化"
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
                    <ComposedChart data={daily} margin={{ top: 5, right: 5, bottom: 0, left: -18 }}>
                      <defs>
                        <linearGradient id="watchArea" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#9aa3b5" stopOpacity={0.28} />
                          <stop offset="100%" stopColor="#9aa3b5" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} dy={8} />
                      <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} width={44} />
                      <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} width={36} />
                      <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                      <Area yAxisId="left" type="monotone" dataKey="watch" name="观看" stroke="#9aa3b5" strokeWidth={1.6} fill="url(#watchArea)" />
                      <Bar yAxisId="right" dataKey="like" name="点赞" fill="#fe2c55" radius={[3, 3, 0, 0]} barSize={Number(days) > 14 ? 8 : 14} />
                      <Bar yAxisId="right" dataKey="comment" name="评论" fill="#9b8cff" radius={[3, 3, 0, 0]} barSize={Number(days) > 14 ? 8 : 14} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </VStack>
            </Card>

            <Card padding={4}>
              <VStack gap={3}>
                <SectionHeader title="互动构成" desc="点赞与评论的比例" />
                <div style={{ position: 'relative', height: 210 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={donut} dataKey="value" nameKey="name" innerRadius={62} outerRadius={86} paddingAngle={3} stroke="none">
                        {donut.map((d) => <Cell key={d.name} fill={d.color} />)}
                      </Pie>
                      <Tooltip content={<ChartTip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeContent: 'center', textAlign: 'center', pointerEvents: 'none' }}>
                    <span style={{ fontSize: 24, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{nf(engagement)}</span>
                    <span style={{ fontSize: 10.5, color: 'var(--color-text-secondary)' }}>总互动</span>
                  </div>
                </div>
                <div className="ax-chart-legend" style={{ justifyContent: 'center' }}>
                  <span><i style={{ background: '#fe2c55' }} />点赞 {nf(totalLike)}</span>
                  <span><i style={{ background: '#9b8cff' }} />评论 {nf(totalComment)}</span>
                </div>
              </VStack>
            </Card>
          </div>

          <div className="ax-grid-main">
            <Card padding={4}>
              <VStack gap={3}>
                <SectionHeader title="账号互动对比" desc="按点赞 + 评论总量排序" />
                {accounts.some((a) => a.engagement > 0) ? (
                  <div className="ax-chart-box small">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={[...accounts].filter((a) => a.engagement > 0).sort((a, b) => b.engagement - a.engagement)}
                        layout="vertical"
                        margin={{ top: 0, right: 16, bottom: 0, left: 8 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
                        <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#6b7280', fontSize: 10 }} />
                        <YAxis type="category" dataKey="name" axisLine={false} tickLine={false} width={110} tick={{ fill: '#b7bdc9', fontSize: 11 }} />
                        <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
                        <Bar dataKey="engagement" name="互动量" fill="#25f4ee" radius={[0, 4, 4, 0]} barSize={14} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <EmptyState icon={BarChart3} title="暂无账号互动" desc="运行任务后即可对比各账号表现。" />
                )}
              </VStack>
            </Card>

            <Card padding={4}>
              <VStack gap={3}>
                <SectionHeader title="活跃时段" desc="按小时统计的互动发生时间" />
                <div className="ax-heatmap">
                  {hourly.map((v, h) => {
                    const alpha = v ? 0.15 + (v / maxHour) * 0.75 : 0;
                    return (
                      <div key={h} className="ax-heat-cell"
                        data-label={`${String(h).padStart(2, '0')}:00 · ${v} 次`}
                        style={{ background: v ? `rgba(37, 244, 238, ${alpha})` : undefined }} />
                    );
                  })}
                </div>
                <div className="ax-heat-legend">
                  <span>00:00</span>
                  <div className="ax-heat-scale">
                    <span style={{ marginRight: 4 }}>少</span>
                    {[0.15, 0.3, 0.5, 0.7, 0.9].map((a) => (
                      <i key={a} style={{ background: `rgba(37, 244, 238, ${a})` }} />
                    ))}
                    <span style={{ marginLeft: 4 }}>多</span>
                  </div>
                  <span>23:00</span>
                </div>
                <HStack gap={1} vAlign="center">
                  <Icon icon={Sparkles} size="xsm" />
                  <Text type="supporting" color="secondary">建议将任务安排在账号受众活跃时段运行，互动更自然。</Text>
                </HStack>
              </VStack>
            </Card>
          </div>

          <div className="ax-grid-main">
            <Card padding={4}>
              <VStack gap={3}>
                <SectionHeader title="高互动视频" desc="被点赞 / 评论最多的内容" />
                {top.length ? (
                  <VStack gap={0}>
                    {top.map((v, i) => (
                      <div className="ax-list-row" key={`${v.url}-${i}`}>
                        <Badge variant={i < 3 ? 'teal' : 'neutral'} label={String(i + 1)} />
                        <VStack gap={0} style={{ flex: 1, minWidth: 0 }}>
                          <Text type="body" maxLines={1}>{v.title}</Text>
                          <Text type="supporting" color="secondary">{v.account_name}</Text>
                        </VStack>
                        <Text type="supporting" color="secondary"><strong style={{ color: 'var(--brand-pink)' }}>{v.likes}</strong> 赞 · {v.comments} 评</Text>
                      </div>
                    ))}
                  </VStack>
                ) : (
                  <EmptyState icon={BarChart3} title="暂无视频互动数据" />
                )}
              </VStack>
            </Card>

            <Card padding={3}>
              <VStack gap={2}>
                <SectionHeader title="账号表现明细" desc="观看、点赞、评论与互动率" />
                <Table data={accounts} columns={accountColumns} idKey="id" density="compact" hasHover />
              </VStack>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
