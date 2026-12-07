import React, { useEffect, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Copy, Database, KeyRound, ShieldAlert, ShieldCheck, Smartphone, Terminal,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { Icon } from '@astryxdesign/core/Icon';
import { Switch } from '@astryxdesign/core/Switch';
import { Slider } from '@astryxdesign/core/Slider';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { api } from '../api.js';
import { useApp } from '../context.js';
import { useToast } from '../ui.jsx';

const STEPS = [
  ['安装浏览器内核（仅首次）', '在项目目录运行 npm run setup:browser，安装 Playwright Chromium。'],
  ['登录 TikTok 账号', '在「账号矩阵」新增账号，点击「登录 TikTok」，在打开的浏览器中扫码登录。登录状态保存在本地环境目录。'],
  ['准备评论素材', '在「互动运营 → 评论素材库」添加自然、多样的评论，任务会随机选用。'],
  ['创建自动化任务', '选择账号与内容来源（推荐页 / 关键词 / 话题标签），设置观看时长、点赞与评论概率，以及每日上限。'],
  ['启动并观察', '建议先使用「保守养号」预设与模拟模式验证流程，再关闭模拟模式正式运行。'],
];

const RISKS = [
  'TikTok 服务条款可能限制自动化操作，账号存在被限流、验证或封禁的风险。',
  '请控制点赞、评论频率与每日总量，避免短时间高频互动。',
  '评论内容应真实、相关，禁止垃圾营销、骚扰或误导性内容。',
  '建议仅操作你本人拥有或获得授权的账号，并遵守所在地法律法规。',
  '本系统不绕过验证码或平台安全机制，遇到验证请手动处理。',
];

export default function SettingsPage() {
  const { settings, system, reloadSettings } = useApp();
  const toast = useToast();
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (settings) setForm({ ...settings });
  }, [settings]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText('npm run setup:browser');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast('复制失败，请手动选择复制', 'error');
    }
  };

  const save = async () => {
    if (!form) return;
    if (!form.dry_run && !form.risk_ack) {
      return toast('开启真实自动化前，请先阅读并勾选合规确认', 'error');
    }
    if (Number(form.delay_min) > Number(form.delay_max)) {
      return toast('最小操作间隔不能大于最大间隔', 'error');
    }
    setSaving(true);
    try {
      await api('/settings', { method: 'PUT', body: JSON.stringify(form) });
      toast('系统设置已保存', 'success');
      await reloadSettings();
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return <Card padding={6}><Text type="supporting" color="secondary">正在读取系统设置…</Text></Card>;
  }

  const browserInstalled = system?.browser_installed;

  return (
    <>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="supporting" color="secondary">所有配置保存在本地 SQLite，不会上传到云端。</Text>
        <div style={{ flex: 1 }} />
        <Button label="保存设置" variant="primary" isLoading={saving} onClick={save} />
      </HStack>

      <div className="ax-grid-main">
        <VStack gap={4}>
          <Card padding={4}>
            <VStack gap={3}>
              <VStack gap={0.5}>
                <Heading level={3}>运行模式</Heading>
                <Text type="supporting" color="secondary">控制任务是真实操作 TikTok，还是仅做流程演示</Text>
              </VStack>
              <Switch
                label="真实自动化"
                description="开启后将启动真实浏览器，按策略浏览 TikTok 并执行点赞、评论；关闭后仅生成演示数据，用于调试。"
                value={!form.dry_run}
                onChange={(v) => set({ dry_run: !v })}
              />
              <HStack gap={2} vAlign="center" hAlign="between">
                <VStack gap={0}>
                  <Text type="body" weight="medium">当前状态</Text>
                  <Text type="supporting" color="secondary">
                    {form.dry_run ? '模拟运行：任务只写入本地演示数据' : '真实运行：将打开浏览器并执行自动化互动'}
                  </Text>
                </VStack>
                <Badge variant={form.dry_run ? 'warning' : 'success'} label={form.dry_run ? '模拟模式' : '真实自动化'} />
              </HStack>
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={4}>
              <VStack gap={0.5}>
                <Heading level={3}>行为节奏</Heading>
                <Text type="supporting" color="secondary">视频之间的随机等待时间，避免机械式固定频率</Text>
              </VStack>
              <Slider label="最小操作间隔" description="毫秒" value={form.delay_min} min={200} max={4000} step={100}
                valueDisplay="text" formatValue={(v) => `${v}ms`} onChange={(v) => set({ delay_min: v })} />
              <Slider label="最大操作间隔" description="毫秒" value={form.delay_max} min={500} max={8000} step={100}
                valueDisplay="text" formatValue={(v) => `${v}ms`} onChange={(v) => set({ delay_max: v })} />
              <Text type="supporting" color="secondary">任务内还会叠加随机观看时长与概率判断，让行为更接近真人。</Text>
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center">
                <Icon icon={Smartphone} size="sm" />
                <Heading level={3}>安卓真机接入</Heading>
              </HStack>
              <Text type="supporting" color="secondary">
                适用于一机一号、独立 SIM 卡的真机矩阵。控制端电脑需安装 adb 与 Appium，手机通过 USB 或无线调试连接。
              </Text>
              <VStack gap={3}>
                {[
                  ['安装 Appium', 'npm i -g appium && appium driver install uiautomator2'],
                  ['连接手机', '开启开发者选项与 USB 调试，执行 adb devices 能看到设备'],
                  ['启动 Appium', 'appium --address 127.0.0.1 --port 4723'],
                  ['绑定设备', '到「设备管理」新增设备，填写 ADB 序列号并点击检测'],
                ].map(([title, cmd], i) => (
                  <HStack key={title} gap={2} vAlign="start">
                    <Badge variant="teal" label={String(i + 1)} />
                    <VStack gap={0.5}>
                      <Text type="body" weight="medium">{title}</Text>
                      <Text type="code">{cmd}</Text>
                    </VStack>
                  </HStack>
                ))}
              </VStack>
              <HStack gap={1} vAlign="start">
                <Icon icon={AlertTriangle} size="xsm" />
                <Text type="supporting" color="secondary">
                  20 台以上建议分批运行（同时 4-6 台），其余排队；保持一机一卡一号。真机上的 TikTok 页面结构可能随版本变化，首次接入需校准选择器。
                </Text>
              </HStack>
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center">
                <Icon icon={ShieldAlert} size="sm" />
                <Heading level={3}>合规与风险提示</Heading>
              </HStack>
              <VStack gap={2}>
                {RISKS.map((r) => (
                  <HStack key={r} gap={2} vAlign="start">
                    <Icon icon={AlertTriangle} size="xsm" />
                    <Text type="supporting" color="secondary">{r}</Text>
                  </HStack>
                ))}
              </VStack>
              <CheckboxInput
                label="我已阅读并理解上述风险，确认在遵守平台规则与法律的前提下使用本工具。"
                value={!!form.risk_ack}
                onChange={(v) => set({ risk_ack: v })}
              />
            </VStack>
          </Card>
        </VStack>

        <VStack gap={4}>
          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="start" hAlign="between">
                <VStack gap={0.5}>
                  <Heading level={3}>系统状态</Heading>
                  <Text type="supporting" color="secondary">本机运行环境与浏览器内核</Text>
                </VStack>
                <Badge
                  variant={browserInstalled ? 'success' : 'warning'}
                  label={browserInstalled ? '浏览器就绪' : '浏览器未安装'}
                  icon={<Icon icon={browserInstalled ? CheckCircle2 : AlertTriangle} size="xsm" />}
                />
              </HStack>

              <VStack gap={0}>
                {[
                  ['Playwright Chromium', browserInstalled ? '已安装' : '未安装'],
                  ['浏览器路径', system?.browser_path || '—'],
                  ['数据目录', system?.data_dir || '—'],
                  ['服务端口', system?.port || 8787],
                  ['Node 版本', system?.node || '—'],
                  ['运行平台', system?.platform || '—'],
                ].map(([k, v]) => (
                  <div className="ax-list-row" key={k} style={{ justifyContent: 'space-between' }}>
                    <Text type="supporting" color="secondary">{k}</Text>
                    <Text type="code" maxLines={1}>{String(v)}</Text>
                  </div>
                ))}
              </VStack>

              {!browserInstalled && (
                <VStack gap={2}>
                  <HStack gap={1} vAlign="center">
                    <Icon icon={Terminal} size="xsm" />
                    <Text type="supporting" color="secondary">在终端执行以下命令安装浏览器：</Text>
                  </HStack>
                  <HStack gap={2} vAlign="center">
                    <Text type="code" style={{ flex: 1 }}>npm run setup:browser</Text>
                    <Button label={copied ? '已复制' : '复制'} variant="secondary" size="sm"
                      icon={<Icon icon={copied ? CheckCircle2 : Copy} size="sm" />} onClick={copy} />
                  </HStack>
                </VStack>
              )}
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between">
                <VStack gap={0.5}>
                  <Heading level={3}>使用指引</Heading>
                  <Text type="supporting" color="secondary">从零开始运行一条自动化任务</Text>
                </VStack>
                <Icon icon={KeyRound} size="sm" />
              </HStack>
              <VStack gap={3}>
                {STEPS.map(([title, desc], i) => (
                  <HStack key={title} gap={2} vAlign="start">
                    <Badge variant="teal" label={String(i + 1)} />
                    <VStack gap={0}>
                      <Text type="body" weight="medium">{title}</Text>
                      <Text type="supporting" color="secondary">{desc}</Text>
                    </VStack>
                  </HStack>
                ))}
              </VStack>
            </VStack>
          </Card>

          <Card padding={4}>
            <VStack gap={3}>
              <HStack gap={2} vAlign="center" hAlign="between">
                <VStack gap={0.5}>
                  <Heading level={3}>本地数据</Heading>
                  <Text type="supporting" color="secondary">账号环境、互动记录与素材库</Text>
                </VStack>
                <Icon icon={Database} size="sm" />
              </HStack>
              <VStack gap={0}>
                {[
                  ['账号登录环境', 'data/profiles/<account-id>'],
                  ['数据库', 'data/tokmatrix.db'],
                  ['删除账号', '会同时移除本地登录环境'],
                ].map(([k, v]) => (
                  <div className="ax-list-row" key={k} style={{ justifyContent: 'space-between' }}>
                    <Text type="supporting" color="secondary">{k}</Text>
                    <Text type="code" maxLines={1}>{v}</Text>
                  </div>
                ))}
              </VStack>
              <HStack gap={1} vAlign="center">
                <Icon icon={ShieldCheck} size="xsm" />
                <Text type="supporting" color="secondary">账号密码不会经过本系统，登录仅在 TikTok 官方页面完成。</Text>
              </HStack>
            </VStack>
          </Card>
        </VStack>
      </div>
    </>
  );
}
