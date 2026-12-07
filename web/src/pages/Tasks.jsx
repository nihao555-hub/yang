import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot, Clock, Eye, Heart, MessageSquareText, Pencil, Play, Plus, Radio,
  Smartphone, Square, Terminal, Trash2,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Switch } from '@astryxdesign/core/Switch';
import { Slider } from '@astryxdesign/core/Slider';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { api, useApi, onWs } from '../api.js';
import { useApp } from '../context.js';
import {
  ConfirmDialog, EmptyState, Modal, ProgressBar, StatusPill, useToast,
} from '../ui.jsx';
import { cx, formatClock, pct, SOURCE_LABEL } from '../utils.js';

const PRESETS = {
  conservative: {
    label: '保守养号', desc: '低频率，适合新号',
    values: { watch_min: 15, watch_max: 35, like_rate: 35, comment_rate: 10, daily_watch_limit: 80, daily_like_limit: 40, daily_comment_limit: 8, max_minutes: 45 },
  },
  balanced: {
    label: '均衡互动', desc: '日常运营推荐',
    values: { watch_min: 10, watch_max: 25, like_rate: 60, comment_rate: 20, daily_watch_limit: 150, daily_like_limit: 80, daily_comment_limit: 15, max_minutes: 60 },
  },
  active: {
    label: '高活跃', desc: '注意账号风险',
    values: { watch_min: 6, watch_max: 15, like_rate: 80, comment_rate: 30, daily_watch_limit: 220, daily_like_limit: 120, daily_comment_limit: 25, max_minutes: 90 },
  },
};

const emptyForm = (accountId = '') => ({
  name: '', account_id: accountId, platform: 'web', device_id: '',
  source_type: 'foryou', source_value: '',
  watch_min: 10, watch_max: 25, like_rate: 60, comment_rate: 20, auto_comment: true,
  comment_pool: [], daily_watch_limit: 150, daily_like_limit: 80, daily_comment_limit: 15,
  max_minutes: 60, headless: false,
});

function Logs({ logs = [], running }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [logs.length]);
  return (
    <div className="ax-log" ref={ref}>
      {logs.length ? logs.map((l, i) => (
        <div className={`ax-log-line ${l.level || 'info'}`} key={`${l.ts}-${i}`}>
          <span className="ax-log-time">{formatClock(l.ts)}</span>
          <span className="ax-log-level">{(l.level || 'info').toUpperCase()}</span>
          <span className="ax-log-msg">{l.message}</span>
        </div>
      )) : (
        <div className="ax-log-empty">
          {running ? '正在等待任务输出…' : '启动任务后，实时运行日志会显示在这里'}
        </div>
      )}
    </div>
  );
}

export default function Tasks() {
  const { settings } = useApp();
  const toast = useToast();
  const tasksApi = useApi('/tasks');
  const accountsApi = useApi('/accounts');
  const devicesApi = useApi('/devices');
  const commentsApi = useApi('/comments');
  const [selectedId, setSelectedId] = useState(null);
  const [logs, setLogs] = useState({});
  const [progress, setProgress] = useState({});
  const [busy, setBusy] = useState({});
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const tasks = tasksApi.data || [];
  const accounts = accountsApi.data || [];
  const devices = devicesApi.data || [];
  const comments = commentsApi.data || [];

  useEffect(() => onWs((msg) => {
    if (msg.type === 'log') {
      const key = msg.taskId || '_system';
      setLogs((prev) => ({ ...prev, [key]: [...(prev[key] || []), msg].slice(-400) }));
    }
    if (msg.type === 'task_progress') setProgress((prev) => ({ ...prev, [msg.taskId]: msg }));
    if (['task_status', 'tasks_changed'].includes(msg.type)) tasksApi.reload(true);
    if (['devices_changed', 'device'].includes(msg.type)) devicesApi.reload(true);
    if (msg.type === 'account') accountsApi.reload(true);
    if (msg.type === 'comments_changed') commentsApi.reload(true);
  }), []);

  useEffect(() => {
    if (!selectedId && tasks.length) setSelectedId(tasks[0].id);
    if (selectedId && tasks.length && !tasks.find((t) => t.id === selectedId)) setSelectedId(tasks[0].id);
  }, [tasks, selectedId]);

  const selected = tasks.find((t) => t.id === selectedId) || null;
  const selectedRunning = selected ? (selected.running || selected.status === 'running') : false;
  const selectedLogs = selectedId ? logs[selectedId] || [] : [];
  const progressData = selectedId ? progress[selectedId] : null;

  const openCreate = () => setModal({ mode: 'create', form: emptyForm(accounts[0]?.id || '') });
  const openEdit = (t) => setModal({
    mode: 'edit', id: t.id,
    form: {
      name: t.name, account_id: t.account_id, platform: t.platform || 'web', device_id: t.device_id || '',
      source_type: t.source_type,
      source_value: t.source_value || '', watch_min: t.watch_min, watch_max: t.watch_max,
      like_rate: t.like_rate, comment_rate: t.comment_rate, auto_comment: t.auto_comment,
      comment_pool: t.comment_pool || [], daily_watch_limit: t.daily_watch_limit,
      daily_like_limit: t.daily_like_limit, daily_comment_limit: t.daily_comment_limit,
      max_minutes: t.max_minutes, headless: t.headless,
    },
  });

  const setForm = (patch) => setModal((m) => ({ ...m, form: { ...m.form, ...patch } }));
  const applyPreset = (key) => setForm(PRESETS[key].values);

  const poolOptions = useMemo(() => {
    const base = comments.map((c) => c.text);
    const extra = (modal?.form.comment_pool || []).filter((t) => !base.includes(t));
    return [...base, ...extra];
  }, [comments, modal]);

  const togglePool = (text) => {
    const pool = modal.form.comment_pool || [];
    setForm({ comment_pool: pool.includes(text) ? pool.filter((t) => t !== text) : [...pool, text] });
  };

  const save = async () => {
    const f = modal.form;
    if (!f.name.trim()) return toast('请填写任务名称', 'error');
    if (!f.account_id) return toast('请选择执行账号', 'error');
    if (f.platform === 'android' && !f.device_id) return toast('请选择执行任务的安卓设备', 'error');
    if (f.source_type !== 'foryou' && !String(f.source_value || '').trim()) {
      return toast(f.source_type === 'keyword' ? '请填写搜索关键词' : '请填写话题标签', 'error');
    }
    if (Number(f.watch_min) > Number(f.watch_max)) return toast('最短观看时长不能大于最长观看时长', 'error');
    const payload = {
      ...f,
      watch_min: Number(f.watch_min), watch_max: Number(f.watch_max),
      like_rate: Number(f.like_rate), comment_rate: Number(f.comment_rate),
      daily_watch_limit: Number(f.daily_watch_limit), daily_like_limit: Number(f.daily_like_limit),
      daily_comment_limit: Number(f.daily_comment_limit), max_minutes: Number(f.max_minutes),
    };
    setSaving(true);
    try {
      if (modal.mode === 'create') {
        const created = await api('/tasks', { method: 'POST', body: JSON.stringify(payload) });
        toast('任务已创建', 'success');
        setSelectedId(created.id);
      } else {
        await api(`/tasks/${modal.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
        toast('任务配置已更新', 'success');
      }
      setModal(null);
      tasksApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const start = async (t) => {
    setBusy((b) => ({ ...b, [t.id]: 'start' }));
    setLogs((prev) => ({ ...prev, [t.id]: [] }));
    try {
      await api(`/tasks/${t.id}/start`, { method: 'POST' });
      toast(
        settings?.dry_run
          ? '已启动模拟运行（不会真正操作 TikTok）'
          : t.platform === 'android'
            ? '任务已在安卓真机启动，请保持设备亮屏并连接稳定'
            : '任务已启动，浏览器将自动开始运行',
        'success'
      );
      tasksApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [t.id]: false }));
    }
  };

  const stop = async (t) => {
    setBusy((b) => ({ ...b, [t.id]: 'stop' }));
    try {
      await api(`/tasks/${t.id}/stop`, { method: 'POST' });
      toast('停止指令已发送', 'info');
      tasksApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [t.id]: false }));
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/tasks/${confirmDel.id}`, { method: 'DELETE' });
      toast('任务已删除', 'success');
      setConfirmDel(null);
      setSelectedId(null);
      tasksApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  const counts = progressData?.counts || { watch: 0, like: 0, comment: 0 };
  const elapsed = progressData?.elapsedSec || 0;
  const accountOptions = accounts.map((a) => ({ value: a.id, label: `${a.name}${a.logged_in ? '' : '（未登录）'}` }));
  const formDeviceOptions = devices
    .filter((d) => !modal?.form.account_id || !d.account_id || d.account_id === modal.form.account_id)
    .map((d) => ({
      value: d.id,
      label: `${d.name}${d.status === 'online' ? '（已连接）' : d.status === 'busy' ? '（任务中）' : ''}`,
    }));

  return (
    <>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="supporting" color="secondary">
          共 {tasks.length} 个任务 · {tasks.filter((t) => t.running || t.status === 'running').length} 个运行中
        </Text>
        <div style={{ flex: 1 }} />
        {settings?.dry_run && <Badge variant="warning" label="模拟模式已开启" />}
        <Button label="新建任务" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={openCreate} />
      </HStack>

      {tasks.length ? (
      <div className="ax-task-layout">
        <div className="ax-task-list">
          {tasks.map((t) => {
            const running = t.running || t.status === 'running';
            const c = progress[t.id]?.counts || { watch: 0 };
            return (
              <button key={t.id} className={cx('ax-task-item', selectedId === t.id && 'active')} onClick={() => setSelectedId(t.id)}>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Text type="body" weight="semibold" maxLines={1}>{t.name}</Text>
                  <Badge variant={running ? 'teal' : 'neutral'} label={running ? '运行中' : '待机'} />
                </HStack>
                <Text type="supporting" color="secondary" maxLines={1}>
                  {t.account_name} · {t.platform === 'android' ? (t.device_name || '安卓真机') : '网页'} · {SOURCE_LABEL[t.source_type]}{t.source_value ? ` · ${t.source_value}` : ''}
                </Text>
                <HStack gap={2} vAlign="center">
                  <div style={{ flex: 1 }}><ProgressBar value={running ? c.watch : 0} max={t.daily_watch_limit} /></div>
                  <Text type="supporting" color="secondary">{running ? `${c.watch}/${t.daily_watch_limit}` : '未运行'}</Text>
                </HStack>
              </button>
            );
          })}
        </div>

        {selected && (
          <VStack gap={4}>
            <Card padding={4}>
              <VStack gap={4}>
                <HStack gap={3} vAlign="start" hAlign="between" wrap="wrap">
                  <VStack gap={1}>
                    <Heading level={2}>{selected.name}</Heading>
                    <Text type="supporting" color="secondary">
                      {selected.account_name} · {selected.platform === 'android' ? `安卓真机（${selected.device_name || '未绑定设备'}）` : '网页浏览器'} · {SOURCE_LABEL[selected.source_type]}
                      {selected.source_value ? `「${selected.source_value}」` : ''}
                    </Text>
                  </VStack>
                  <HStack gap={2} vAlign="center">
                    {selectedRunning ? (
                      <Button label="停止任务" variant="destructive" icon={<Icon icon={Square} size="sm" />}
                        isLoading={busy[selected.id] === 'stop'} onClick={() => stop(selected)} />
                    ) : (
                      <Button label="启动任务" variant="primary" icon={<Icon icon={Play} size="sm" />}
                        isLoading={busy[selected.id] === 'start'} onClick={() => start(selected)} />
                    )}
                    <Button label="编辑" variant="secondary" icon={<Icon icon={Pencil} size="sm" />}
                      isDisabled={selectedRunning} onClick={() => openEdit(selected)} />
                    <IconButton label="删除任务" variant="ghost" size="sm" icon={<Icon icon={Trash2} size="sm" />} onClick={() => setConfirmDel(selected)} />
                  </HStack>
                </HStack>

                <div className="ax-metrics-grid">
                  {[
                    { label: '本次观看', value: counts.watch || 0, icon: Eye },
                    { label: '本次点赞', value: counts.like || 0, icon: Heart },
                    { label: '本次评论', value: counts.comment || 0, icon: MessageSquareText },
                    { label: '运行时长', value: elapsed ? `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}` : '—', icon: Clock },
                  ].map((m) => (
                    <div key={m.label} className={cx('ax-metric', selectedRunning && 'running')}>
                      <HStack gap={1} vAlign="center">
                        <Icon icon={m.icon} size="xsm" />
                        <Text type="supporting" color="secondary">{m.label}</Text>
                      </HStack>
                      <div className="ax-metric-value">{m.value}</div>
                    </div>
                  ))}
                </div>

                <div className="ax-config-grid">
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">观看时长</Text><b>{selected.watch_min}-{selected.watch_max}<em>秒</em></b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">点赞概率</Text><b>{pct(selected.like_rate)}</b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">评论概率</Text><b>{selected.auto_comment ? pct(selected.comment_rate) : '关闭'}</b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">每日上限</Text><b>{selected.daily_watch_limit}<em>观看</em></b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">点赞上限 / 日</Text><b>{selected.daily_like_limit}</b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">评论上限 / 日</Text><b>{selected.daily_comment_limit}</b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">单次时长</Text><b>{selected.max_minutes}<em>分钟</em></b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">评论素材</Text><b>{(selected.comment_pool || []).length}<em>条</em></b></div>
                  <div className="ax-config-cell"><Text type="supporting" color="secondary">运行端</Text><b>{selected.platform === 'android' ? '安卓真机' : '网页'}<em>{selected.platform === 'android' ? (selected.device_name || '') : ''}</em></b></div>
                </div>

                {selectedRunning && (
                  <HStack gap={1} vAlign="center">
                    <Icon icon={Radio} size="xsm" />
                    <Text type="supporting" color="secondary">
                      {selected.platform === 'android'
                        ? '任务正在安卓真机上执行，Appium 会操作手机浏览、点赞与评论，日志实时同步。'
                        : '任务正在执行，浏览器会自动浏览、点赞与评论，日志实时同步。'}
                    </Text>
                  </HStack>
                )}
              </VStack>
            </Card>

            <div className="ax-console">
              <div className="ax-console-head">
                <HStack gap={2} vAlign="center">
                  <Icon icon={Terminal} size="sm" />
                  <Text type="body">运行日志</Text>
                  {selectedRunning && <Badge variant="teal" label="LIVE" />}
                </HStack>
                <HStack gap={2} vAlign="center">
                  <Text type="supporting" color="secondary">{selectedLogs.length} 条</Text>
                  <IconButton label="清空日志" variant="ghost" size="sm" icon={<Icon icon={Trash2} size="sm" />}
                    onClick={() => setLogs((p) => ({ ...p, [selected.id]: [] }))} />
                </HStack>
              </div>
              <Logs logs={selectedLogs} running={selectedRunning} />
            </div>
          </VStack>
        )}
      </div>
      ) : (
        <Card padding={6}>
          <EmptyState
            icon={Bot}
            title="创建你的第一个自动化任务"
            desc="选择账号、运行端与内容来源，设置观看时长、点赞概率与评论策略。网页任务使用浏览器，安卓任务通过 Appium 操作真机。"
            action={<Button label="新建任务" variant="primary" icon={<Icon icon={Plus} size="sm" />} isDisabled={!accounts.length} onClick={openCreate} />}
          />
        </Card>
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? '新建自动化任务' : '编辑任务配置'}
        subtitle="按设定的节奏浏览目标内容，并在概率与每日上限内执行点赞、评论。"
        width={680}
        footer={
          <>
            <Button label="取消" variant="secondary" onClick={() => setModal(null)} />
            <Button label={modal?.mode === 'create' ? '创建任务' : '保存配置'} variant="primary" isLoading={saving} onClick={save} />
          </>
        }
      >
        {modal && (
          <VStack gap={4}>
            <div className="ax-form-grid">
              <TextInput label="任务名称" value={modal.form.name} placeholder="例如：美妆赛道日常养号"
                onChange={(v) => setForm({ name: v })} />
              <Selector label="执行账号" value={modal.form.account_id || null} options={accountOptions}
                onChange={(v) => setForm({ account_id: v, device_id: '' })} placeholder="请选择账号" />
            </div>

            <div className="ax-form-grid">
              <Selector
                label="运行端"
                value={modal.form.platform || 'web'}
                options={[
                  { value: 'web', label: '网页浏览器（Playwright）' },
                  { value: 'android', label: '安卓真机（Appium）' },
                ]}
                onChange={(v) => setForm({ platform: v, ...(v === 'web' ? { device_id: '' } : {}) })}
              />
              {modal.form.platform === 'android' && (
                <Selector
                  label="执行设备"
                  value={modal.form.device_id || null}
                  options={formDeviceOptions}
                  onChange={(v) => setForm({ device_id: v })}
                  placeholder={accounts.length ? '请选择已绑定设备' : '请先到设备管理添加设备'}
                />
              )}
            </div>

            {modal.form.platform === 'android' && (
              <HStack gap={1} vAlign="center">
                <Icon icon={Smartphone} size="xsm" />
                <Text type="supporting" color="secondary">
                  真机任务通过 Appium 操作手机上已登录的 TikTok 账号；建议一机一号、独立 SIM 卡流量，避免共用出口 IP。
                </Text>
              </HStack>
            )}

            <Selector
              label="内容来源"
              value={modal.form.source_type}
              options={[
                { value: 'foryou', label: '推荐页' },
                { value: 'keyword', label: '关键词搜索' },
                { value: 'hashtag', label: '话题标签' },
              ]}
              onChange={(v) => setForm({ source_type: v })}
            />

            {modal.form.source_type !== 'foryou' && (
              <TextInput
                label={modal.form.source_type === 'keyword' ? '搜索关键词' : '话题标签'}
                description={modal.form.source_type === 'keyword' ? '例如：skincare routine' : '不需要输入 #'}
                value={modal.form.source_value}
                placeholder={modal.form.source_type === 'keyword' ? '输入要浏览的固定内容类型' : '例如：beautytok'}
                onChange={(v) => setForm({ source_value: v })}
              />
            )}

            <div className="ax-form-grid">
              <Slider label="最短观看时长" value={modal.form.watch_min} min={3} max={60} valueDisplay="text"
                formatValue={(v) => `${v}s`} onChange={(v) => setForm({ watch_min: v })} />
              <Slider label="最长观看时长" value={modal.form.watch_max} min={5} max={90} valueDisplay="text"
                formatValue={(v) => `${v}s`} onChange={(v) => setForm({ watch_max: v })} />
              <Slider label="点赞概率" value={modal.form.like_rate} min={0} max={100} valueDisplay="text"
                formatValue={(v) => `${v}%`} onChange={(v) => setForm({ like_rate: v })} />
              <Slider label="评论概率" value={modal.form.comment_rate} min={0} max={100} valueDisplay="text"
                formatValue={(v) => `${v}%`} onChange={(v) => setForm({ comment_rate: v })} />
            </div>

            <HStack gap={1} wrap="wrap">
              {Object.entries(PRESETS).map(([key, p]) => (
                <Button key={key} label={`${p.label} · ${p.desc}`} variant="secondary" size="sm" onClick={() => applyPreset(key)} />
              ))}
            </HStack>

            <Switch
              label="启用自动评论"
              description="从评论素材中随机选取内容发布"
              value={!!modal.form.auto_comment}
              onChange={(v) => setForm({ auto_comment: v })}
            />

            {modal.form.auto_comment && (
              <VStack gap={2}>
                <HStack gap={2} vAlign="center" hAlign="between">
                  <Text type="supporting" color="secondary">评论素材（已选 {(modal.form.comment_pool || []).length} 条）</Text>
                  <HStack gap={1}>
                    <Button label="全选" variant="ghost" size="sm" onClick={() => setForm({ comment_pool: [...poolOptions] })} />
                    <Button label="清空" variant="ghost" size="sm" onClick={() => setForm({ comment_pool: [] })} />
                  </HStack>
                </HStack>
                {poolOptions.length ? (
                  <div className="ax-scroll-box">
                    <VStack gap={1}>
                      {poolOptions.map((text, i) => (
                        <CheckboxInput key={`${text}-${i}`} label={text}
                          value={(modal.form.comment_pool || []).includes(text)}
                          onChange={() => togglePool(text)} />
                      ))}
                    </VStack>
                  </div>
                ) : (
                  <Text type="supporting" color="secondary">评论库为空，请先到「互动运营 → 评论素材库」添加。</Text>
                )}
                {!(modal.form.comment_pool || []).length && (
                  <Text type="supporting" style={{ color: 'var(--brand-amber)' }}>未选择素材时，自动评论会被跳过。</Text>
                )}
              </VStack>
            )}

            <div className="ax-form-grid">
              <NumberInput label="每日观看上限" value={modal.form.daily_watch_limit} min={10} step={10}
                onChange={(v) => setForm({ daily_watch_limit: v })} />
              <NumberInput label="每日点赞上限" value={modal.form.daily_like_limit} min={0} step={10}
                onChange={(v) => setForm({ daily_like_limit: v })} />
              <NumberInput label="每日评论上限" value={modal.form.daily_comment_limit} min={0}
                onChange={(v) => setForm({ daily_comment_limit: v })} />
              <NumberInput label="单次最长运行（分钟）" value={modal.form.max_minutes} min={5} step={5}
                onChange={(v) => setForm({ max_minutes: v })} />
            </div>

            <Switch
              label="无头模式运行"
              description="关闭可视化浏览器窗口，降低资源占用（调试时建议关闭）"
              value={!!modal.form.headless}
              onChange={(v) => setForm({ headless: v })}
            />
          </VStack>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        title="删除任务"
        message={`确定删除任务「${confirmDel?.name || ''}」吗？相关的互动记录也会被删除。`}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        busy={deleting}
      />
    </>
  );
}
