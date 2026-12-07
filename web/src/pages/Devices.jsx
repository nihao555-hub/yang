import React, { useEffect, useMemo, useState } from 'react';
import {
  Link2, Pencil, Plus, Radar, RefreshCw, Smartphone, Trash2, X,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { Button } from '@astryxdesign/core/Button';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Icon } from '@astryxdesign/core/Icon';
import { Badge } from '@astryxdesign/core/Badge';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { Selector } from '@astryxdesign/core/Selector';
import { HStack, VStack } from '@astryxdesign/core/Stack';
import { Heading, Text } from '@astryxdesign/core/Text';
import { api, useApi, onWs } from '../api.js';
import {
  ConfirmDialog, EmptyState, Modal, StatusPill, useToast,
} from '../ui.jsx';
import { timeAgo } from '../utils.js';

const DEVICE_STATUS = {
  online: { label: '已连接', tone: 'green' },
  busy: { label: '任务中', tone: 'cyan' },
  offline: { label: '未连接', tone: 'muted' },
  error: { label: '异常', tone: 'red' },
};

const EMPTY_FORM = {
  name: '',
  adb_serial: '',
  appium_url: 'http://127.0.0.1:4723',
  tiktok_package: 'com.zhiliaoapp.musically',
  account_id: '',
  notes: '',
};

export default function Devices() {
  const toast = useToast();
  const devicesApi = useApi('/devices');
  const accountsApi = useApi('/accounts');
  const [modal, setModal] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState({});
  const [scanning, setScanning] = useState(false);
  const [scanList, setScanList] = useState([]);
  const [confirmDel, setConfirmDel] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const devices = devicesApi.data || [];
  const accounts = accountsApi.data || [];

  const accountMap = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const accountOptions = useMemo(
    () => [{ value: '', label: '暂不绑定账号' }, ...accounts.map((a) => ({ value: a.id, label: a.name }))],
    [accounts]
  );

  useEffect(() => onWs((msg) => {
    if (['devices_changed', 'device'].includes(msg.type)) devicesApi.reload(true);
    if (msg.type === 'account' || msg.type === 'accounts_changed') accountsApi.reload(true);
  }), []);

  const setForm = (patch) => setModal((m) => ({ ...m, form: { ...m.form, ...patch } }));

  const openCreate = (preset = {}) => setModal({
    mode: 'create',
    form: { ...EMPTY_FORM, ...preset },
  });

  const openEdit = (d) => setModal({
    mode: 'edit',
    id: d.id,
    form: {
      name: d.name,
      adb_serial: d.adb_serial || '',
      appium_url: d.appium_url || EMPTY_FORM.appium_url,
      tiktok_package: d.tiktok_package || EMPTY_FORM.tiktok_package,
      account_id: d.account_id || '',
      notes: d.notes || '',
    },
  });

  const save = async () => {
    const f = modal.form;
    if (!f.name.trim()) return toast('请填写设备名称', 'error');
    setSaving(true);
    try {
      if (modal.mode === 'create') {
        await api('/devices', { method: 'POST', body: JSON.stringify(f) });
        toast('设备已添加，请点击「检测」验证连接', 'success');
      } else {
        await api(`/devices/${modal.id}`, { method: 'PATCH', body: JSON.stringify(f) });
        toast('设备信息已更新', 'success');
      }
      setModal(null);
      devicesApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const probe = async (d) => {
    setBusy((b) => ({ ...b, [d.id]: 'probe' }));
    try {
      const r = await api(`/devices/${d.id}/probe`, { method: 'POST' });
      const ok = r.adb.ok && r.appium.ok;
      if (ok) {
        const extra = r.package_installed === false ? '，但未检测到 TikTok 包名' : '';
        toast(`「${d.name}」检测通过：${r.adb.model || '安卓设备'} / Android ${r.adb.android_version || '?'}${extra}`, 'success');
      } else {
        const parts = [];
        parts.push(r.adb.ok ? `ADB 正常（${r.adb.model || '安卓'} / Android ${r.adb.android_version || '?'}）` : `ADB：${r.adb.error}`);
        parts.push(r.appium.ok ? 'Appium 正常' : `Appium：${r.appium.error}`);
        toast(parts.join('；'), 'error');
      }
      devicesApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy((b) => ({ ...b, [d.id]: false }));
    }
  };

  const markLogin = async (d) => {
    if (!d.account_id) return;
    try {
      await api(`/accounts/${d.account_id}`, { method: 'PATCH', body: JSON.stringify({ logged_in: true }) });
      toast('已标记该账号为已登录', 'success');
      accountsApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const scan = async () => {
    setScanning(true);
    try {
      const res = await api('/devices/scan', { method: 'POST' });
      setScanList(res.devices || []);
      toast(
        res.devices?.length ? `发现 ${res.devices.length} 台已连接设备` : '未发现设备，请检查 USB 调试或 adb 连接',
        res.devices?.length ? 'success' : 'info'
      );
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setScanning(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api(`/devices/${confirmDel.id}`, { method: 'DELETE' });
      toast('设备已删除', 'success');
      setConfirmDel(null);
      devicesApi.reload(true);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <HStack gap={2} wrap="wrap" vAlign="center">
        <Text type="supporting" color="secondary">
          共 {devices.length} 台设备 · {devices.filter((d) => d.status === 'online').length} 台已连接
        </Text>
        <div style={{ flex: 1 }} />
        <Button label="扫描 ADB 设备" variant="secondary" icon={<Icon icon={Radar} size="sm" />}
          isLoading={scanning} onClick={scan} />
        <Button label="新增设备" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={() => openCreate()} />
      </HStack>

      {scanList.length > 0 && (
        <Card padding={3}>
          <VStack gap={2}>
            <HStack gap={2} vAlign="center" hAlign="between">
              <Text type="body" weight="medium">本机 ADB 已连接设备</Text>
              <IconButton label="关闭扫描结果" variant="ghost" size="sm" icon={<Icon icon={X} size="sm" />}
                onClick={() => setScanList([])} />
            </HStack>
            {scanList.map((s) => (
              <HStack key={s.serial} gap={2} vAlign="center" hAlign="between" wrap="wrap">
                <HStack gap={2} vAlign="center" wrap="wrap">
                  <Badge variant={s.state === 'device' ? 'success' : 'warning'} label={s.state} />
                  <Text type="code">{s.serial}</Text>
                  <Text type="supporting" color="secondary">{s.model || s.device || '未知型号'}</Text>
                </HStack>
                <Button label="用此设备新建" variant="secondary" size="sm"
                  onClick={() => openCreate({ adb_serial: s.serial, name: s.model || s.serial })} />
              </HStack>
            ))}
          </VStack>
        </Card>
      )}

      {devices.length ? (
        <div className="ax-grid-3">
          {devices.map((d) => {
            const meta = DEVICE_STATUS[d.status] || DEVICE_STATUS.offline;
            const account = accountMap.get(d.account_id);
            const working = busy[d.id];
            return (
              <Card key={d.id} padding={4}>
                <VStack gap={3}>
                  <HStack gap={3} vAlign="start">
                    <div className="ax-stat-icon"><Icon icon={Smartphone} size="sm" /></div>
                    <VStack gap={1} style={{ flex: 1, minWidth: 0 }}>
                      <HStack gap={2} vAlign="center" hAlign="between">
                        <Heading level={3} maxLines={1}>{d.name}</Heading>
                        <StatusPill tone={d.running_tasks ? 'cyan' : meta.tone}>
                          {d.running_tasks ? '任务中' : meta.label}
                        </StatusPill>
                      </HStack>
                      <Text type="supporting" color="secondary" maxLines={1}>
                        {d.model || '未识别型号'}{d.android_version ? ` · Android ${d.android_version}` : ''}
                      </Text>
                      <HStack gap={1} wrap="wrap">
                        <Badge variant="neutral" label={d.tiktok_package || 'com.zhiliaoapp.musically'} />
                        {account && <Badge variant="blue" label={account.name} />}
                        {account && !account.logged_in && <Badge variant="warning" label="账号未标记登录" />}
                      </HStack>
                    </VStack>
                  </HStack>

                  <VStack gap={0}>
                    <div className="ax-list-row" style={{ justifyContent: 'space-between' }}>
                      <Text type="supporting" color="secondary">ADB 序列号</Text>
                      <Text type="code" maxLines={1}>{d.adb_serial || '未填写'}</Text>
                    </div>
                    <div className="ax-list-row" style={{ justifyContent: 'space-between' }}>
                      <Text type="supporting" color="secondary">Appium</Text>
                      <Text type="code" maxLines={1}>{d.appium_url}</Text>
                    </div>
                    <div className="ax-list-row" style={{ justifyContent: 'space-between' }}>
                      <Text type="supporting" color="secondary">最近检测</Text>
                      <Text type="supporting" color="secondary">{d.last_seen ? timeAgo(d.last_seen) : '尚未检测'}</Text>
                    </div>
                  </VStack>

                  <HStack gap={1} wrap="wrap">
                    <Button label="检测" variant="secondary" size="sm" icon={<Icon icon={RefreshCw} size="sm" />}
                      isLoading={working === 'probe'} onClick={() => probe(d)} />
                    {account && !account.logged_in && (
                      <Button label="标记登录" variant="ghost" size="sm" icon={<Icon icon={Link2} size="sm" />}
                        onClick={() => markLogin(d)} />
                    )}
                    <div style={{ flex: 1 }} />
                    <IconButton label="编辑设备" variant="ghost" size="sm" icon={<Icon icon={Pencil} size="sm" />}
                      onClick={() => openEdit(d)} />
                    <IconButton label="删除设备" variant="ghost" size="sm" icon={<Icon icon={Trash2} size="sm" />}
                      onClick={() => setConfirmDel(d)} />
                  </HStack>
                </VStack>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card padding={6}>
          <EmptyState
            icon={Smartphone}
            title="还没有接入安卓真机"
            desc="在控制端电脑安装 adb 与 Appium，手机开启 USB 调试后，把设备添加到此处。建议一机一号、使用独立 SIM 卡流量。"
            action={<Button label="新增设备" variant="primary" icon={<Icon icon={Plus} size="sm" />} onClick={() => openCreate()} />}
          />
        </Card>
      )}

      <Modal
        open={!!modal}
        onClose={() => setModal(null)}
        title={modal?.mode === 'create' ? '新增安卓设备' : '编辑安卓设备'}
        subtitle="设备信息仅保存在本地，通过 ADB 与 Appium 控制手机上的 TikTok。"
        width={620}
        footer={
          <>
            <Button label="取消" variant="secondary" onClick={() => setModal(null)} />
            <Button label="保存设备" variant="primary" isLoading={saving} onClick={save} />
          </>
        }
      >
        {modal && (
          <VStack gap={3}>
            <div className="ax-form-grid">
              <TextInput label="设备名称" isRequired value={modal.form.name} placeholder="例如：安卓-01 美妆号"
                onChange={(v) => setForm({ name: v })} />
              <TextInput label="ADB 序列号" value={modal.form.adb_serial} placeholder="adb devices 中的序列号或 IP:5555"
                onChange={(v) => setForm({ adb_serial: v })} />
              <TextInput label="Appium 地址" value={modal.form.appium_url} placeholder="http://127.0.0.1:4723"
                onChange={(v) => setForm({ appium_url: v })} />
              <TextInput label="TikTok 包名" value={modal.form.tiktok_package} placeholder="com.zhiliaoapp.musically"
                onChange={(v) => setForm({ tiktok_package: v })} />
            </div>
            <Selector label="绑定账号" value={modal.form.account_id || ''} options={accountOptions}
              onChange={(v) => setForm({ account_id: v })} />
            <TextArea label="备注" value={modal.form.notes} rows={3}
              placeholder="SIM 卡、地区、用途等说明"
              onChange={(v) => setForm({ notes: v })} />
            <HStack gap={1} vAlign="center">
              <Icon icon={Link2} size="xsm" />
              <Text type="supporting" color="secondary">
                保存后点击「检测」，确认 ADB、Appium 与 TikTok 包名均正常。首次接入可能需要校准页面选择器。
              </Text>
            </HStack>
          </VStack>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        title="删除设备"
        message={`确定删除「${confirmDel?.name || ''}」吗？关联任务会自动解除设备绑定。`}
        onClose={() => setConfirmDel(null)}
        onConfirm={remove}
        busy={deleting}
      />
    </>
  );
}
